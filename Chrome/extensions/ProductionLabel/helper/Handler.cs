using System.Diagnostics;
using System.Text.Json.Nodes;

namespace BigFrogPrint;

static class Handler
{
    const int MaxPdfBytes = 40 * 1024 * 1024;

    public static JsonObject Ping(Config cfg) => new()
    {
        ["ok"] = true,
        ["version"] = typeof(Handler).Assembly.GetName().Version?.ToString(3) ?? "",
        ["home"] = Config.Home,
        ["labelPrinter"] = cfg.LabelPrinter,
        ["documentPrinter"] = cfg.DocumentPrinter,
        ["sumatra"] = cfg.Sumatra,
        ["browser"] = cfg.Browser,
        ["labelPage"] = cfg.LabelHtml,
    };

    public static JsonObject Print(Config cfg, JsonObject msg)
    {
        var label = msg["label"] as JsonObject ?? throw new UserError("No label data was sent.");
        bool labelOnly = (bool?)msg["labelOnly"] ?? false;
        var docNode = msg["document"] as JsonObject;
        string docKind = Clean((string?)docNode?["kind"], 20) is { Length: > 0 } k ? k : "document";

        if (string.IsNullOrWhiteSpace(cfg.LabelPrinter)) throw new UserError("No label printer is set. Re-run the print helper installer.");
        if (!labelOnly && string.IsNullOrWhiteSpace(cfg.DocumentPrinter)) throw new UserError("No invoice printer is set. Re-run the print helper installer.");
        if (cfg.Sumatra == "") throw new UserError("SumatraPDF wasn't found. Re-run the print helper installer.");

        byte[]? docPdf = null;
        if (!labelOnly)
        {
            var b64 = (string?)docNode?["pdf"] ?? throw new UserError($"No {docKind} PDF was sent.");
            try { docPdf = Convert.FromBase64String(b64); }
            catch { throw new UserError($"The {docKind} PDF was damaged on the way."); }
            if (docPdf.Length > MaxPdfBytes) throw new UserError($"The {docKind} PDF is too large ({docPdf.Length / 1024 / 1024} MB).");
            if (docPdf.Length < 100 || docPdf[0] != '%' || docPdf[1] != 'P' || docPdf[2] != 'D' || docPdf[3] != 'F')
                throw new UserError($"What CoreBridge sent for the {docKind} isn't a PDF.");
        }

        string number = Clean((string?)label["number"], 20);
        var work = Directory.CreateTempSubdirectory("bfprint-");
        try
        {
            // 1) The label, made from the same label page the extension shows.
            var labelPdf = LabelRenderer.Render(cfg, label, work.FullName);
            string? docPath = null;
            if (docPdf is not null)
            {
                docPath = Path.Combine(work.FullName, "document.pdf");
                File.WriteAllBytes(docPath, docPdf);
            }
            if (cfg.KeepLast) KeepCopies(labelPdf, docPath, docKind);

            // 2) Print: label first, then the document.
            Sumatra(cfg, cfg.LabelPrinter, cfg.LabelPrintSettings, labelPdf, "label");
            if (docPath is not null) Sumatra(cfg, cfg.DocumentPrinter, cfg.DocumentPrintSettings, docPath, docKind);

            Log.Write($"printed {number}: label -> {cfg.LabelPrinter}" + (docPath is null ? "" : $"; {docKind} -> {cfg.DocumentPrinter}"));
            var reply = new JsonObject { ["ok"] = true, ["label"] = new JsonObject { ["printer"] = cfg.LabelPrinter } };
            if (docPath is not null) reply["document"] = new JsonObject { ["printer"] = cfg.DocumentPrinter, ["kind"] = docKind };
            return reply;
        }
        finally
        {
            Program.Try(() => work.Delete(true));
        }
    }

    static void KeepCopies(string labelPdf, string? docPath, string docKind)
    {
        Program.Try(() =>
        {
            var last = Directory.CreateDirectory(Path.Combine(Config.Home, "last"));
            foreach (var f in last.GetFiles("*.pdf")) f.Delete();
            File.Copy(labelPdf, Path.Combine(last.FullName, "label.pdf"), true);
            if (docPath is not null) File.Copy(docPath, Path.Combine(last.FullName, docKind + ".pdf"), true);
        });
    }

    static void Sumatra(Config cfg, string printer, string settings, string pdf, string what)
    {
        var psi = new ProcessStartInfo(cfg.Sumatra) { UseShellExecute = false, CreateNoWindow = true };
        psi.ArgumentList.Add("-print-to");
        psi.ArgumentList.Add(printer);
        if (!string.IsNullOrWhiteSpace(settings))
        {
            psi.ArgumentList.Add("-print-settings");
            psi.ArgumentList.Add(settings);
        }
        psi.ArgumentList.Add("-silent");
        psi.ArgumentList.Add(pdf);
        using var p = Process.Start(psi) ?? throw new UserError("SumatraPDF didn't start.");
        if (!p.WaitForExit(90_000))
        {
            Program.Try(() => p.Kill(true));
            throw new UserError($"Printing the {what} to \"{printer}\" took over 90 seconds and was stopped.");
        }
        if (p.ExitCode != 0)
            throw new UserError($"Printing the {what} to \"{printer}\" failed (SumatraPDF exit code {p.ExitCode}). Is the printer name right and the printer on?"
                                + (what == "label" ? "" : " The label already printed."));
    }

    internal static string Clean(string? s, int max)
    {
        s = (s ?? "").Trim();
        return s.Length > max ? s[..max] : s;
    }
}
