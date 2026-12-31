using System.Diagnostics;
using System.Text.Json.Nodes;

namespace BigFrogPrint;

/// <summary>
/// Makes the 4 x 6 in label PDF by opening the bundled label page (a copy of the extension's
/// label\ folder) in a headless Chrome or Edge and printing it to PDF. The page fits the text
/// exactly as the extension's label page does, so what prints matches the preview.
/// </summary>
static class LabelRenderer
{
    // Only these fields go to the page; all of it is shown as plain text.
    static readonly string[] Keys = ["number", "first", "last", "contactName", "due", "dueISO", "description"];
    static readonly string[] FieldKeys = ["name", "due", "project", "number"];

    public static string Render(Config cfg, JsonObject label, string workDir)
    {
        var page = cfg.LabelHtml;
        if (page == "") throw new UserError("The label page wasn't found next to the print helper. Re-run the installer.");
        var browser = cfg.Browser;
        if (browser == "") throw new UserError("Neither Chrome nor Edge was found to draw the label.");

        var data = new JsonObject { ["headless"] = true };
        foreach (var k in Keys)
            if (label[k] is JsonValue v && v.TryGetValue<string>(out var s)) data[k] = Handler.Clean(s, 400);
        if (label["fields"] is JsonObject f)
        {
            var fields = new JsonObject();
            foreach (var k in FieldKeys)
                if (f[k] is JsonValue v && v.TryGetValue<string>(out var s)) fields[k] = Handler.Clean(s, 400);
            data["fields"] = fields;
        }

        var outPdf = Path.Combine(workDir, "label.pdf");
        var url = new Uri(page).AbsoluteUri + "#" + Uri.EscapeDataString(data.ToJsonString());

        var psi = new ProcessStartInfo(browser) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true, RedirectStandardOutput = true };
        foreach (var a in new[]
        {
            "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
            "--allow-file-access-from-files", "--no-pdf-header-footer", "--hide-scrollbars",
            "--user-data-dir=" + Path.Combine(workDir, "profile"),
            "--virtual-time-budget=8000",
            "--print-to-pdf=" + outPdf,
        }) psi.ArgumentList.Add(a);
        if (!OperatingSystem.IsWindows()) psi.ArgumentList.Add("--no-sandbox");
        psi.ArgumentList.Add(url);

        using var p = Process.Start(psi) ?? throw new UserError("The browser didn't start to draw the label.");
        p.StandardOutput.ReadToEndAsync();
        var err = p.StandardError.ReadToEndAsync();
        if (!p.WaitForExit(45_000))
        {
            Program.Try(() => p.Kill(true));
            throw new UserError("Drawing the label took over 45 seconds and was stopped.");
        }
        if (!File.Exists(outPdf) || new FileInfo(outPdf).Length < 500)
        {
            var tail = (err.IsCompleted ? err.Result : "").Trim();
            if (tail.Length > 300) tail = tail[^300..];
            throw new UserError("The label PDF wasn't made." + (tail == "" ? "" : " Browser said: " + tail));
        }
        return outPdf;
    }
}
