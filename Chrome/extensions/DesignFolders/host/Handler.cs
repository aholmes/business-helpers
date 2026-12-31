using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DesignFolders;

/// <summary>
/// Requests (all JSON objects with "cmd"):
///   ping                                          → where the stage folders are on this PC
///   find   {number, names[], date?}               → linked folder(s), else likely candidates + recent folders
///   open   {path}                                 → open a job folder in Explorer
///   link   {number, path, label?, open?}          → write the marker into an existing job folder, then open it
///   unlink {number, path}                         → remove that job's marker from the folder
///   create {number, name, date?, label?, open?}   → make &lt;newJobStage&gt;\&lt;name&gt; &lt;date&gt; with subfolders + marker, then open it
///   job    {kind, id} | {number}                  → read-only CoreBridge summary (customer, due date, description) via cb_job.py
/// Replies always carry "ok"; failures carry "error" (a message fit to show the user).
/// </summary>
static class Handler
{
    public const string Version = "2.0.0";
    public static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true };

    public static JsonObject Handle(JsonObject msg, Config cfg)
    {
        var cmd = Str(msg, "cmd");
        return cmd switch
        {
            "ping" => Ping(cfg),
            "find" => Find(msg, cfg),
            "open" => Open(msg, cfg),
            "link" => Link(msg, cfg),
            "unlink" => Unlink(msg, cfg),
            "create" => Create(msg, cfg),
            "job" => CoreBridge.Job(msg, cfg),
            _ => throw new UserError($"Unknown command \"{cmd}\"."),
        };
    }

    static JsonObject Ping(Config cfg)
    {
        var stages = new JsonObject();
        foreach (var (k, v) in cfg.Stages) stages[k] = v;
        return new JsonObject
        {
            ["ok"] = cfg.Stages.Count > 0,
            ["version"] = Version,
            ["machine"] = Environment.MachineName,
            ["stages"] = stages,
            ["newJobStage"] = cfg.NewJobStage,
            ["subfolders"] = new JsonArray(cfg.Subfolders.Select(s => (JsonNode)JsonValue.Create(s)!).ToArray()),
            ["config"] = cfg.ConfigPath,
            ["notes"] = new JsonArray(cfg.Notes.Select(s => (JsonNode)JsonValue.Create(s)!).ToArray()),
            ["error"] = cfg.Stages.Count > 0 ? null : "No Pending, Production or Archive folder found on this computer. Set them in " + cfg.ConfigPath,
        };
    }

    static JsonObject Find(JsonObject msg, Config cfg)
    {
        RequireStages(cfg);
        var number = Jobs.CheckNumber(Str(msg, "number"));
        var names = (msg["names"] as JsonArray)?.Select(n => n?.GetValue<string>() ?? "").Where(n => n.Trim().Length > 0).ToList() ?? [];
        var date = ParseDate(Str(msg, "date"));

        var linked = Jobs.FindLinked(cfg, number);
        var reply = new JsonObject { ["ok"] = true, ["number"] = number };
        reply["linked"] = new JsonArray(linked.Select(l => (JsonNode)Describe(l.Job, l.Path)).ToArray());
        // "relink": the user wants to pick a different folder, so list candidates even when linked.
        if (linked.Count > 0 && msg["relink"]?.GetValue<bool>() != true) return reply;

        var all = Jobs.All(cfg).ToList();
        var scored = all
            .Select(j => (Job: j, Score: names.Count == 0 ? 0 : names.Max(n => Jobs.NameScore(n, j.NamePart))))
            .Where(x => x.Score >= 0.5)
            .Select(x => (x.Job, Score: x.Score + DateBonus(date, x.Job.Date)))
            .OrderByDescending(x => x.Score)
            .ThenByDescending(x => x.Job.Date ?? DateOnly.MinValue)
            .Take(8).ToList();

        reply["candidates"] = new JsonArray(scored.Select(x =>
        {
            var o = Describe(x.Job, x.Job.Path);
            o["score"] = Math.Round(x.Score, 2);
            return (JsonNode)o;
        }).ToArray());

        var shown = scored.Select(x => x.Job.Path).ToHashSet(StringComparer.OrdinalIgnoreCase);
        reply["recent"] = new JsonArray(all
            .Where(j => !j.Stage.Equals("Archive", StringComparison.OrdinalIgnoreCase) && !shown.Contains(j.Path))
            .OrderByDescending(j => SafeWriteTime(j.Path))
            .Take(12)
            .Select(j => (JsonNode)Describe(j, j.Path)).ToArray());
        reply["newFolderName"] = names.Count > 0 ? NewFolderName(names[0], date) : null;
        return reply;
    }

    static JsonObject Open(JsonObject msg, Config cfg)
    {
        RequireStages(cfg);
        var (_, path) = Jobs.Resolve(cfg, Str(msg, "path"));
        return new JsonObject { ["ok"] = true, ["path"] = path, ["opened"] = Explorer(path) };
    }

    static JsonObject Link(JsonObject msg, Config cfg)
    {
        RequireStages(cfg);
        var number = Jobs.CheckNumber(Str(msg, "number"));
        var (job, path) = Jobs.Resolve(cfg, Str(msg, "path"));
        Jobs.WriteMarker(path, number, Label(msg, number));
        var reply = Describe(job, path);
        reply["ok"] = true;
        reply["opened"] = msg["open"]?.GetValue<bool>() == false ? false : Explorer(path);
        return reply;
    }

    static JsonObject Unlink(JsonObject msg, Config cfg)
    {
        RequireStages(cfg);
        var number = Jobs.CheckNumber(Str(msg, "number"));
        var (_, path) = Jobs.Resolve(cfg, Str(msg, "path"));
        return new JsonObject { ["ok"] = true, ["removed"] = Jobs.RemoveMarker(path, number), ["path"] = path };
    }

    static JsonObject Create(JsonObject msg, Config cfg)
    {
        RequireStages(cfg);
        var number = Jobs.CheckNumber(Str(msg, "number"));
        if (!cfg.Stages.TryGetValue(cfg.NewJobStage, out var stageRoot))
            throw new UserError($"No {cfg.NewJobStage} folder on this computer to create the job folder in.");

        var already = Jobs.FindLinked(cfg, number);
        if (already.Count > 0)
            throw new UserError($"Job {number} is already linked to:\n{already[0].Path}");

        var baseName = NewFolderName(Str(msg, "name") ?? "", ParseDate(Str(msg, "date")));
        // Same convention the store already uses for duplicates: "Oak Park 2026-10-31-1".
        var taken = Jobs.All(cfg).Select(j => j.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var name = baseName;
        for (int i = 1; taken.Contains(name) || Directory.Exists(Path.Combine(stageRoot, name)); i++)
            name = $"{baseName}-{i}";

        var path = Path.Combine(stageRoot, name);
        Directory.CreateDirectory(path);
        foreach (var sub in cfg.Subfolders)
            Directory.CreateDirectory(Path.Combine(path, Jobs.SafeFolderName(sub)));
        Jobs.WriteMarker(path, number, Label(msg, number));

        var (pn, d) = Jobs.ParseName(name);
        var reply = Describe(new JobFolder(cfg.NewJobStage, path, name, pn, d), path);
        reply["ok"] = true;
        reply["created"] = true;
        reply["opened"] = msg["open"]?.GetValue<bool>() == false ? false : Explorer(path);
        return reply;
    }

    // ---------- helpers ----------

    static string NewFolderName(string name, DateOnly? date)
    {
        var safe = Jobs.SafeFolderName(name);
        return $"{safe} {(date ?? DateOnly.FromDateTime(DateTime.Now)):yyyy-MM-dd}";
    }

    static double DateBonus(DateOnly? want, DateOnly? have)
    {
        if (want is null || have is null) return 0;
        var days = Math.Abs(want.Value.DayNumber - have.Value.DayNumber);
        return days <= 3 ? 0.3 : days <= 14 ? 0.15 : days <= 60 ? 0.05 : 0;
    }

    static JsonObject Describe(JobFolder job, string path) => new()
    {
        ["path"] = path,
        ["folder"] = job.Name,
        ["sub"] = string.Equals(path, job.Path, StringComparison.OrdinalIgnoreCase) ? null : Path.GetFileName(path),
        ["stage"] = job.Stage,
        ["date"] = job.Date?.ToString("yyyy-MM-dd"),
        ["linkedJobs"] = new JsonArray(Jobs.LinkedNumbers(path).Select(n => (JsonNode)JsonValue.Create(n)!).ToArray()),
    };

    static bool Explorer(string path)
    {
        if (!OperatingSystem.IsWindows() || Environment.GetEnvironmentVariable("DESIGNFOLDERS_NOOPEN") == "1") return false;
        Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"))
        {
            ArgumentList = { path },
            UseShellExecute = false,
        });
        return true;
    }

    static DateTime SafeWriteTime(string p) { try { return Directory.GetLastWriteTime(p); } catch { return DateTime.MinValue; } }

    static DateOnly? ParseDate(string? s) =>
        DateOnly.TryParseExact((s ?? "").Trim(), "yyyy-MM-dd", out var d) ? d : null;

    static string Label(JsonObject msg, string number) => Str(msg, "label") is { Length: > 0 } l ? l : number;

    static string? Str(JsonObject o, string key) =>
        o[key] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    static void RequireStages(Config cfg)
    {
        if (cfg.Stages.Count == 0)
            throw new UserError("No Pending, Production or Archive folder found on this computer. Set them in " + cfg.ConfigPath);
    }
}
