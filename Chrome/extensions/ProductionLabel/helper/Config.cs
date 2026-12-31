using System.Text.Json.Nodes;

namespace BigFrogPrint;

/// <summary>
/// Settings in config.json next to the exe (the installer writes it). Every path can be left
/// out; the defaults find SumatraPDF next to the exe and Chrome or Edge in their usual places.
/// </summary>
sealed class Config
{
    /// <summary>Folder that holds the exe, config.json, label\, SumatraPDF.exe and the log.</summary>
    public static string Home =>
        Environment.GetEnvironmentVariable("BFPRINT_HOME") is { Length: > 0 } h ? h : AppContext.BaseDirectory;

    public string LabelPrinter { get; init; } = "";
    public string DocumentPrinter { get; init; } = "";
    /// <summary>SumatraPDF -print-settings for each. The label PDF is exactly 4 x 6 in, so no scaling.</summary>
    public string LabelPrintSettings { get; init; } = "noscale";
    public string DocumentPrintSettings { get; init; } = "fit";
    public string SumatraPath { get; init; } = "";
    public string BrowserPath { get; init; } = "";
    public string LabelPage { get; init; } = "";
    /// <summary>Keep a copy of the last job's PDFs in last\ (handy for a reprint or to check a problem).</summary>
    public bool KeepLast { get; init; } = true;

    public static Config Load()
    {
        var path = Path.Combine(Home, "config.json");
        JsonObject o = new();
        if (File.Exists(path))
        {
            try { o = JsonNode.Parse(File.ReadAllText(path)) as JsonObject ?? new(); }
            catch (Exception e) { throw new UserError($"config.json in {Home} isn't valid JSON ({e.Message}). Re-run the installer."); }
        }
        string S(string k) => (string?)o[k] ?? "";
        return new Config
        {
            LabelPrinter = S("labelPrinter"),
            DocumentPrinter = S("documentPrinter"),
            LabelPrintSettings = (string?)o["labelPrintSettings"] ?? "noscale",
            DocumentPrintSettings = (string?)o["documentPrintSettings"] ?? "fit",
            SumatraPath = S("sumatraPath"),
            BrowserPath = S("browserPath"),
            LabelPage = S("labelPage"),
            KeepLast = (bool?)o["keepLast"] ?? true,
        };
    }

    public string Sumatra => FirstExisting(
        SumatraPath,
        Path.Combine(Home, "SumatraPDF.exe"),
        Env("LOCALAPPDATA", @"SumatraPDF\SumatraPDF.exe"),
        Env("ProgramFiles", @"SumatraPDF\SumatraPDF.exe"),
        Env("ProgramFiles(x86)", @"SumatraPDF\SumatraPDF.exe"));

    public string Browser => FirstExisting(
        BrowserPath,
        Env("ProgramFiles", @"Google\Chrome\Application\chrome.exe"),
        Env("ProgramFiles(x86)", @"Google\Chrome\Application\chrome.exe"),
        Env("LOCALAPPDATA", @"Google\Chrome\Application\chrome.exe"),
        Env("ProgramFiles(x86)", @"Microsoft\Edge\Application\msedge.exe"),
        Env("ProgramFiles", @"Microsoft\Edge\Application\msedge.exe"));

    public string LabelHtml => FirstExisting(LabelPage, Path.Combine(Home, "label", "label.html"));

    static string Env(string var, string rel) =>
        Environment.GetEnvironmentVariable(var) is { Length: > 0 } b ? Path.Combine(b, rel) : "";

    static string FirstExisting(params string[] paths) =>
        paths.FirstOrDefault(p => !string.IsNullOrWhiteSpace(p) && File.Exists(p)) ?? "";
}
