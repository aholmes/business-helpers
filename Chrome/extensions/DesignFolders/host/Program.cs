// Native Messaging host for the "Big Frog Design Folders" Chrome extension.
//
// Chrome starts this exe once per message (chrome.runtime.sendNativeMessage), writes one
// length-prefixed JSON request to stdin and reads one length-prefixed JSON reply from stdout.
// The host only ever touches folders under the configured stage folders (Pending, Production,
// Archive): it reads folder names, writes/removes its own ".bfjob-<number>" marker files,
// creates new job folders, and opens folders in Explorer. It never runs or deletes anything else.
//
// Test/CLI use:  DesignFoldersHost --cli "{\"cmd\":\"ping\"}"
using System.Text.Json.Nodes;

namespace DesignFolders;

static class Program
{
    static int Main(string[] args)
    {
        if (args.Length >= 2 && args[0] == "--cli")
        {
            Console.WriteLine(Run(args[1]).ToJsonString(Handler.Pretty));
            return 0;
        }

        // Chrome passes the calling extension's origin as the first argument; nothing to do with it.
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
            var msg = JsonNode.Parse(request) as JsonObject
                      ?? throw new UserError("The request wasn't a JSON object.");
            return Handler.Handle(msg, Config.Load());
        }
        catch (UserError e)
        {
            return new JsonObject { ["ok"] = false, ["error"] = e.Message };
        }
        catch (Exception e)
        {
            return new JsonObject { ["ok"] = false, ["error"] = $"{e.GetType().Name}: {e.Message}" };
        }
    }
}

/// <summary>An error whose message is meant for the person clicking the button.</summary>
sealed class UserError(string message) : Exception(message);

static class NativeIo
{
    const int MaxRequest = 1024 * 1024; // Chrome caps host->browser at 1 MB; requests are tiny.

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
