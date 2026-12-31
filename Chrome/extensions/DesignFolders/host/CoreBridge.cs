using System.Diagnostics;
using System.Text.Json.Nodes;

namespace DesignFolders;

/// <summary>
/// Read-only CoreBridge lookups for the extension (production label, design-folder names).
///
/// The helper never holds CoreBridge keys. It runs cb_job.py from the Claude tools install
/// (%USERPROFILE%\claude-tools, set up by Install.cmd), which reads the KeePass vault the same
/// way cb-fetch and the credential proxy do and makes GET requests only.
///
/// config.json keys (optional):
///   "python": "%USERPROFILE%\\claude-tools\\.venv\\Scripts\\python.exe"
///   "cbJob":  "%USERPROFILE%\\claude-tools\\cb_job.py"
/// </summary>
static class CoreBridge
{
    static readonly string[] Kinds = ["order", "estimate", "invoice"];
    const int TimeoutMs = 60_000;

    /// <summary>job {kind, id} or job {number}: summary of an order/estimate for the label.</summary>
    public static JsonObject Job(JsonObject msg, Config cfg)
    {
        var args = new List<string>();
        var kind = msg["kind"]?.GetValue<string>()?.ToLowerInvariant();
        var idNode = msg["id"];
        var number = msg["number"]?.GetValue<string>();
        if (kind is not null)
        {
            if (!Kinds.Contains(kind)) throw new UserError($"Unknown record type \"{kind}\".");
            var id = idNode switch
            {
                JsonValue v when v.TryGetValue<int>(out var i) => i,
                JsonValue v when v.TryGetValue<string>(out var s) && int.TryParse(s, out var j) => j,
                _ => -1,
            };
            if (id <= 0) throw new UserError("Missing or invalid record id.");
            args.Add(kind);
            args.Add(id.ToString());
        }
        else if (number is not null)
        {
            var m = System.Text.RegularExpressions.Regex.Match(number.Trim(), @"^(ORD|EST|INV)-?(\d{1,9})$",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            if (!m.Success) throw new UserError($"\"{number}\" isn't an ORD-, EST- or INV- number.");
            args.Add($"{m.Groups[1].Value.ToUpperInvariant()}-{m.Groups[2].Value}");
        }
        else throw new UserError("Say which order or estimate to look up.");

        if (!File.Exists(cfg.Python))
            throw new UserError($"The Claude tools aren't installed on this PC (no {cfg.Python}). Run Install.cmd from the Claude tools folder.");
        if (!File.Exists(cfg.CbJob))
            throw new UserError($"{cfg.CbJob} is missing. Run Install.cmd from the Claude tools folder again.");

        var psi = new ProcessStartInfo(cfg.Python)
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        psi.ArgumentList.Add("-I");
        psi.ArgumentList.Add(cfg.CbJob);
        foreach (var a in args) psi.ArgumentList.Add(a);

        using var p = Process.Start(psi) ?? throw new UserError("Could not start Python.");
        var stdout = p.StandardOutput.ReadToEndAsync();
        var stderr = p.StandardError.ReadToEndAsync();
        if (!p.WaitForExit(TimeoutMs))
        {
            try { p.Kill(entireProcessTree: true); } catch { }
            throw new UserError("CoreBridge didn't answer within a minute.");
        }
        var text = stdout.Result.Trim();
        JsonObject? res = null;
        try { res = JsonNode.Parse(text) as JsonObject; } catch { }
        if (res is null || res["ok"] is null)
        {
            // stderr can carry a Python traceback; keep only the last line (never contains secrets,
            // cb_job.py prints no header values).
            var last = stderr.Result.Trim().Split('\n').LastOrDefault()?.Trim();
            throw new UserError("CoreBridge lookup failed" + (string.IsNullOrEmpty(last) ? "." : ": " + last));
        }
        return res;
    }
}
