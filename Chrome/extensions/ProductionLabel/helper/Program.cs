// Big Frog Print helper: Chrome Native Messaging host for the "Big Frog Production Label" extension.
//
// Chrome starts this exe once per message (chrome.runtime.sendNativeMessage), writes one
// length-prefixed JSON request to stdin and reads one length-prefixed JSON reply from stdout.
//
// What it does, and nothing else:
//   ping  - reports its settings and whether SumatraPDF, a browser and the label page are found.
//   print - makes the label PDF from the bundled label page with a headless Chrome/Edge, then
//           prints it to the label printer and the invoice/estimate PDF (sent by the extension)
//           to the document printer, with SumatraPDF. No dialogs.
// It reads no CoreBridge data itself and sends nothing anywhere.
//
// Command line (for testing):
//   BigFrogPrintHelper --ping              shows the settings and what was found
//   BigFrogPrintHelper --test-label        prints a sample label to the label printer
//   BigFrogPrintHelper --make-label out.pdf "{json}"   writes a label PDF without printing
using System.Text.Json.Nodes;

namespace BigFrogPrint;

static class Program
{
    static int Main(string[] args)
    {
        if (args.Length >= 2 && args[0] == "--cli")
        {
            Console.WriteLine(Run(args[1]).ToJsonString(Json.Pretty));
            return 0;
        }
        if (args.Length >= 1 && args[0] == "--ping")
        {
            Console.WriteLine(Run("{\"cmd\":\"ping\"}").ToJsonString(Json.Pretty));
            return 0;
        }
        if (args.Length >= 1 && args[0] == "--test-label")
        {
            var sample = new JsonObject
            {
                ["cmd"] = "print",
                ["labelOnly"] = true,
                ["label"] = new JsonObject
                {
                    ["number"] = "ORD-0000", ["first"] = "Test", ["last"] = "Label", ["contactName"] = "Test Label",
                    ["due"] = DateTime.Today.ToString("MM/dd/yyyy"), ["description"] = "Print helper test",
                },
            };
            Console.WriteLine(Run(sample.ToJsonString()).ToJsonString(Json.Pretty));
            return 0;
        }
        if (args.Length >= 3 && args[0] == "--make-label")
        {
            try
            {
                var cfg = Config.Load();
                var label = JsonNode.Parse(args[2]) as JsonObject ?? new JsonObject();
                var work = Directory.CreateTempSubdirectory("bfprint-");
                try { File.Copy(LabelRenderer.Render(cfg, label, work.FullName), args[1], true); }
                finally { Try(() => work.Delete(true)); }
                Console.WriteLine("Wrote " + args[1]);
                return 0;
            }
            catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        }

        // Chrome passes the calling extension's origin as the first argument; the manifest's
        // allowed_origins already limits who can start us.
        var stdin = Console.OpenStandardInput();
        var stdout = Console.OpenStandardOutput();
        var request = NativeIo.Read(stdin);
        if (request is null) return 0;
        NativeIo.Write(stdout, Run(request));
        return 0;
    }

    static JsonObject Run(string request)
    {
        try
        {
            var msg = JsonNode.Parse(request) as JsonObject ?? throw new UserError("The request wasn't a JSON object.");
            var cfg = Config.Load();
            return (string?)msg["cmd"] switch
            {
                "ping" => Handler.Ping(cfg),
                "print" => Handler.Print(cfg, msg),
                var c => throw new UserError($"Unknown command '{c}'."),
            };
        }
        catch (UserError e)
        {
            Log.Write("error: " + e.Message);
            return new JsonObject { ["ok"] = false, ["error"] = e.Message };
        }
        catch (Exception e)
        {
            Log.Write($"error: {e.GetType().Name}: {e.Message}");
            return new JsonObject { ["ok"] = false, ["error"] = $"The print helper failed: {e.GetType().Name}: {e.Message}" };
        }
    }

    internal static void Try(Action a) { try { a(); } catch { } }
}

/// <summary>An error whose message is meant for the person pressing the button.</summary>
sealed class UserError(string message) : Exception(message);

static class Json
{
    public static readonly System.Text.Json.JsonSerializerOptions Pretty = new() { WriteIndented = true };
}

static class NativeIo
{
    const int MaxRequest = 64 * 1024 * 1024; // the document PDF comes in the request

    public static string? Read(Stream s)
    {
        var len = new byte[4];
        if (!ReadExactly(s, len)) return null;
        int n = BitConverter.ToInt32(len, 0);
        if (n <= 0 || n > MaxRequest) return null;
        var buf = new byte[n];
        return ReadExactly(s, buf) ? System.Text.Encoding.UTF8.GetString(buf) : null;
    }

    public static void Write(Stream s, JsonObject reply)
    {
        var bytes = System.Text.Encoding.UTF8.GetBytes(reply.ToJsonString());
        s.Write(BitConverter.GetBytes(bytes.Length));
        s.Write(bytes);
        s.Flush();
    }

    static bool ReadExactly(Stream s, byte[] buf)
    {
        int off = 0;
        while (off < buf.Length)
        {
            int r = s.Read(buf, off, buf.Length - off);
            if (r <= 0) return false;
            off += r;
        }
        return true;
    }
}

static class Log
{
    public static void Write(string line)
    {
        try
        {
            var path = Path.Combine(Config.Home, "helper.log");
            if (File.Exists(path) && new FileInfo(path).Length > 512 * 1024)
                File.Move(path, path + ".old", true);
            File.AppendAllText(path, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {line}{Environment.NewLine}");
        }
        catch { }
    }
}
