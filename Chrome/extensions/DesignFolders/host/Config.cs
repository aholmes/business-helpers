using System.Text.Json.Nodes;

namespace DesignFolders;

/// <summary>
/// Where the job folders live on this computer.
///
/// config.json sits next to the exe (or at %DESIGNFOLDERS_CONFIG%). Every key is optional:
/// {
///   "stages": { "Pending": "C:\\...\\Pending", "Production": "...", "Archive": "..." },
///   "newJobStage": "Pending",
///   "subfolders": ["Customer Artwork", "Artwork", "Mockups", "Print Ready"]
/// }
/// Stages that aren't configured are found automatically: the host looks inside this user's
/// OneDrive folder(s) for folders named Pending, Production and Archive. That covers both
/// Aaron's own OneDrive (Documents\Pending ...) and folders shared to another user and added
/// with "Add shortcut to My files" (they show up inside that user's OneDrive folder).
/// </summary>
sealed class Config
{
    public static readonly string[] StageNames = ["Pending", "Production", "Archive"];
    public static readonly string[] DefaultSubfolders = ["Customer Artwork", "Artwork", "Mockups", "Print Ready"];

    /// <summary>Stage name → absolute folder path. Only stages that exist are listed.</summary>
    public Dictionary<string, string> Stages { get; } = new(StringComparer.OrdinalIgnoreCase);
    public string NewJobStage { get; private set; } = "Pending";
    public string[] Subfolders { get; private set; } = DefaultSubfolders;
    public string ConfigPath { get; private set; } = "";
    /// <summary>Python and cb_job.py from the Claude tools install (see CoreBridge.cs).</summary>
    public string Python { get; private set; } = Expand(@"%USERPROFILE%\claude-tools\.venv\Scripts\python.exe");
    public string CbJob { get; private set; } = Expand(@"%USERPROFILE%\claude-tools\cb_job.py");

    static string Expand(string p) => Environment.ExpandEnvironmentVariables(p);
    public List<string> Notes { get; } = [];

    public static Config Load()
    {
        var c = new Config();
        c.ConfigPath = Environment.GetEnvironmentVariable("DESIGNFOLDERS_CONFIG")
                       ?? Path.Combine(AppContext.BaseDirectory, "config.json");
        if (File.Exists(c.ConfigPath))
        {
            var root = JsonNode.Parse(File.ReadAllText(c.ConfigPath)) as JsonObject
                       ?? throw new UserError($"{c.ConfigPath} isn't a JSON object.");
            if (root["stages"] is JsonObject stages)
                foreach (var (name, val) in stages)
                {
                    var p = val?.GetValue<string>();
                    if (string.IsNullOrWhiteSpace(p)) continue;
                    p = Path.GetFullPath(Environment.ExpandEnvironmentVariables(p));
                    if (Directory.Exists(p)) c.Stages[name] = p;
                    else c.Notes.Add($"Configured {name} folder not found: {p}");
                }
            if (root["python"]?.GetValue<string>() is { Length: > 0 } py) c.Python = Expand(py);
            if (root["cbJob"]?.GetValue<string>() is { Length: > 0 } cj) c.CbJob = Expand(cj);
            if (root["newJobStage"]?.GetValue<string>() is { Length: > 0 } nj) c.NewJobStage = nj;
            if (root["subfolders"] is JsonArray subs)
                c.Subfolders = subs.Select(x => x?.GetValue<string>() ?? "")
                                   .Where(x => x.Length > 0).ToArray();
        }

        foreach (var stage in StageNames.Where(s => !c.Stages.ContainsKey(s)))
            if (AutoDetect(stage) is { } found) c.Stages[stage] = found;

        if (!c.Stages.ContainsKey(c.NewJobStage))
            c.Notes.Add($"No {c.NewJobStage} folder found, so new job folders can't be created.");
        return c;
    }

    /// <summary>Search the user's OneDrive folders (3 levels deep) for a folder with this stage name.
    /// A parent that holds all three stages wins over a lone match.</summary>
    static string? AutoDetect(string stage)
    {
        var hits = new List<string>();
        foreach (var bas in OneDriveRoots())
            Walk(bas, 0);
        return hits.OrderByDescending(h => StageNames.Count(s => Directory.Exists(Path.Combine(Path.GetDirectoryName(h)!, s))))
                   .ThenBy(h => h.Length)
                   .FirstOrDefault();

        void Walk(string dir, int depth)
        {
            IEnumerable<string> kids;
            try { kids = Directory.EnumerateDirectories(dir).ToList(); } catch { return; }
            foreach (var k in kids)
            {
                if (string.Equals(Path.GetFileName(k), stage, StringComparison.OrdinalIgnoreCase)) hits.Add(k);
                else if (depth < 2 && !IsHiddenOrSystem(k)) Walk(k, depth + 1);
            }
        }
    }

    static IEnumerable<string> OneDriveRoots()
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var v in new[] { "OneDriveCommercial", "OneDrive" })
            if (Environment.GetEnvironmentVariable(v) is { Length: > 0 } p && Directory.Exists(p) && seen.Add(p))
                yield return p;
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        IEnumerable<string> dirs;
        try { dirs = Directory.EnumerateDirectories(home, "OneDrive*").ToList(); } catch { yield break; }
        foreach (var d in dirs)
            if (seen.Add(d)) yield return d;
    }

    internal static bool IsHiddenOrSystem(string path)
    {
        try { return (File.GetAttributes(path) & (FileAttributes.Hidden | FileAttributes.System)) != 0 || Path.GetFileName(path).StartsWith('.'); }
        catch { return true; }
    }
}
