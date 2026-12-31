using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace DesignFolders;

/// <summary>A job folder: a direct child of a stage folder, e.g. Pending\Hoenig, Delaney 2026-10-30.</summary>
sealed record JobFolder(string Stage, string Path, string Name, string NamePart, DateOnly? Date);

static partial class Jobs
{
    public const string MarkerPrefix = ".bfjob-";

    // ---------- enumeration ----------

    public static IEnumerable<JobFolder> All(Config cfg)
    {
        foreach (var (stage, root) in cfg.Stages)
        {
            List<string> dirs;
            try { dirs = Directory.EnumerateDirectories(root).ToList(); } catch { continue; }
            foreach (var d in dirs)
            {
                if (Config.IsHiddenOrSystem(d)) continue;
                var name = System.IO.Path.GetFileName(d);
                var (part, date) = ParseName(name);
                yield return new JobFolder(stage, d, name, part, date);
            }
        }
    }

    // ---------- markers ----------

    public static string CheckNumber(string? number)
    {
        number = (number ?? "").Trim();
        // Accept "1315", "ORD-1315", "EST-1315", "INV-1315": the number is shared across all three.
        var m = NumberRx().Match(number);
        if (!m.Success) throw new UserError($"Not a CoreBridge job number: \"{number}\"");
        return m.Groups[1].Value.TrimStart('0') is { Length: > 0 } n ? n : "0";
    }

    /// <summary>Job folders (and their direct subfolders) that carry this job's marker.</summary>
    public static List<(JobFolder Job, string Path)> FindLinked(Config cfg, string number)
    {
        var marker = MarkerPrefix + number;
        var found = new List<(JobFolder, string)>();
        foreach (var job in All(cfg))
        {
            if (File.Exists(System.IO.Path.Combine(job.Path, marker))) found.Add((job, job.Path));
            List<string> subs;
            try { subs = Directory.EnumerateDirectories(job.Path).ToList(); } catch { continue; }
            foreach (var s in subs)
                if (File.Exists(System.IO.Path.Combine(s, marker))) found.Add((job, s));
        }
        return found;
    }

    /// <summary>Job numbers already linked to this folder (".bfjob-1254", ".bfjob-1284" → 1254, 1284).</summary>
    public static List<string> LinkedNumbers(string folder)
    {
        try
        {
            return Directory.EnumerateFiles(folder, MarkerPrefix + "*")
                .Select(f => System.IO.Path.GetFileName(f)[MarkerPrefix.Length..])
                .Where(n => n.All(char.IsAsciiDigit))
                .OrderBy(n => n.Length).ThenBy(n => n, StringComparer.Ordinal)
                .ToList();
        }
        catch { return []; }
    }

    public static void WriteMarker(string folder, string number, string label)
    {
        var path = System.IO.Path.Combine(folder, MarkerPrefix + number);
        if (File.Exists(path)) File.SetAttributes(path, FileAttributes.Normal);
        var text = $"Big Frog Design Folders link\r\nJob: {label}\r\nLinked: {DateTime.Now:yyyy-MM-dd HH:mm} on {Environment.MachineName}\r\n" +
                   "This file ties the folder to the CoreBridge job. Delete it to unlink.\r\n";
        File.WriteAllText(path, text, Encoding.UTF8);
        if (OperatingSystem.IsWindows()) File.SetAttributes(path, FileAttributes.Hidden);
    }

    public static bool RemoveMarker(string folder, string number)
    {
        var path = System.IO.Path.Combine(folder, MarkerPrefix + number);
        if (!File.Exists(path)) return false;
        File.SetAttributes(path, FileAttributes.Normal);
        File.Delete(path);
        return true;
    }

    // ---------- safety ----------

    /// <summary>The job folder or job subfolder containing this path, or a UserError. Stops the
    /// extension from pointing the host at anything outside the stage folders.</summary>
    public static (JobFolder Job, string Path) Resolve(Config cfg, string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) throw new UserError("No folder was given.");
        var full = System.IO.Path.GetFullPath(path).TrimEnd(System.IO.Path.DirectorySeparatorChar);
        foreach (var job in All(cfg))
        {
            if (Same(full, job.Path)) return (job, job.Path);
            var parent = System.IO.Path.GetDirectoryName(full);
            if (parent != null && Same(parent, job.Path) && Directory.Exists(full)) return (job, full);
        }
        throw new UserError($"That folder isn't a job folder under Pending, Production or Archive:\n{full}");
    }

    static bool Same(string a, string b) =>
        string.Equals(a.TrimEnd(System.IO.Path.DirectorySeparatorChar), b.TrimEnd(System.IO.Path.DirectorySeparatorChar),
                      OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal);

    // ---------- names and dates ----------

    /// <summary>"Hoenig, Delaney 2026-10-30" → ("Hoenig, Delaney", 2026-10-30). Handles the
    /// formats seen in the store's folders: 2026-10-30, 2026-10-5, 10-16-2026, "Name, 2026-10-12",
    /// "Oak Park 2026-10-31-1", and names with no date.</summary>
    public static (string NamePart, DateOnly? Date) ParseName(string name)
    {
        var m = IsoDateRx().Match(name);
        if (m.Success && TryDate(m.Groups["y"].Value, m.Groups["m"].Value, m.Groups["d"].Value, out var d))
            return (Clean(name[..m.Index]), d);
        m = UsDateRx().Match(name);
        if (m.Success && TryDate(m.Groups["y"].Value, m.Groups["m"].Value, m.Groups["d"].Value, out d))
            return (Clean(name[..m.Index]), d);
        return (Clean(name), null);

        static string Clean(string s) => s.Trim().TrimEnd(',').Trim();
    }

    static bool TryDate(string y, string m, string d, out DateOnly date)
    {
        date = default;
        if (!int.TryParse(y, out var yy) || !int.TryParse(m, out var mm) || !int.TryParse(d, out var dd)) return false;
        if (mm is < 1 or > 12 || dd < 1 || dd > DateTime.DaysInMonth(yy, mm)) return false;
        date = new DateOnly(yy, mm, dd);
        return true;
    }

    /// <summary>Make a CoreBridge customer name safe as a Windows folder name.</summary>
    public static string SafeFolderName(string name)
    {
        var bad = new HashSet<char>("<>:\"/\\|?*");
        var sb = new StringBuilder();
        foreach (var ch in name.Normalize(NormalizationForm.FormC))
            sb.Append(bad.Contains(ch) || char.IsControl(ch) ? ' ' : ch);
        var s = SpacesRx().Replace(sb.ToString(), " ").Trim().TrimEnd('.', ' ');
        if (s.Length > 80) s = s[..80].TrimEnd('.', ' ', ',');
        if (s.Length == 0) throw new UserError("The job has no customer name to name the folder with.");
        return s;
    }

    // ---------- fuzzy matching ----------

    static readonly HashSet<string> StopWords =
        ["the", "of", "and", "llc", "inc", "co", "corp", "ltd", "a", "an", "for"];

    public static List<string> Tokens(string s)
    {
        var decomposed = s.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        foreach (var ch in decomposed)
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (cat == UnicodeCategory.NonSpacingMark || ch == '\'') continue; // é → e, O'Neil → oneil
            sb.Append(char.IsLetterOrDigit(ch) ? ch : ' ');
        }
        return sb.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries)
                 .Where(t => t.Length > 1 && !StopWords.Contains(t) && !t.All(char.IsAsciiDigit))
                 .Distinct().ToList();
    }

    /// <summary>Share of the query's words found in the folder name (0..1). A word matches
    /// exactly, or by a shared prefix of 4+ letters (Chris / Christopher, Napoli / Napolis).</summary>
    public static double NameScore(string query, string folderNamePart)
    {
        var q = Tokens(query);
        if (q.Count == 0) return 0;
        var f = Tokens(folderNamePart);
        int hit = q.Count(t => f.Any(x => x == t || (Math.Min(x.Length, t.Length) >= 4 && (x.StartsWith(t) || t.StartsWith(x)))));
        return (double)hit / q.Count;
    }

    [GeneratedRegex(@"(?:^|\D)(\d{1,7})\s*$")] private static partial Regex NumberRx();
    [GeneratedRegex(@"[\s,]+(?<y>\d{4})-(?<m>\d{1,2})-(?<d>\d{1,2})(?:-\d+)?\s*$")] private static partial Regex IsoDateRx();
    [GeneratedRegex(@"[\s,]+(?<m>\d{1,2})-(?<d>\d{1,2})-(?<y>\d{4})(?:-\d+)?\s*$")] private static partial Regex UsDateRx();
    [GeneratedRegex(@"\s+")] private static partial Regex SpacesRx();
}
