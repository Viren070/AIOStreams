using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

static class Crashes
{
    const int LOG_LINES = 80;
    const int FRAMES = 6;
    /// Before each line of the app's log.
    const string TIME = "HH:mm:ss.fff ";

    static string folder;

    static string InUse => Path.Combine(folder, "in-use");
    static string Kept => Path.Combine(folder, "crash.json");

    public static void Start(string data, string about)
    {
        folder = data;
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Log.Write("crashed: " + e.ExceptionObject);
        if (!File.Exists(InUse)) return;
        File.WriteAllText(Kept, Json.Write(Report(about)));
        File.Delete(InUse);
    }

    public static void InFront(bool inFront)
    {
        try
        {
            if (inFront) File.WriteAllText(InUse, "");
            else File.Delete(InUse);
        }
        catch (IOException e) { Log.Write("crash marker: " + e.GetType().Name); }
        catch (UnauthorizedAccessException e) { Log.Write("crash marker: " + e.GetType().Name); }
    }

    public static Dictionary<string, object> Answer()
    {
        var answer = Read() ?? new Dictionary<string, object>();
        answer["type"] = "crash-report";
        return answer;
    }

    public static void Seen(double at)
    {
        if (Read()?.Number("at") == at) File.Delete(Kept);
    }

    static Dictionary<string, object> Read() =>
        File.Exists(Kept) ? Json.Parse(File.ReadAllText(Kept)) as Dictionary<string, object> : null;

    static Dictionary<string, object> Report(string about)
    {
        string[] logs = { "host.last.log", "renderer.last.log" };
        string host = Log.Tail(logs[0], LOG_LINES), renderer = Log.Tail(logs[1], LOG_LINES);
        string summary = about + "\n" + (Thrown(host) ?? Signal(renderer) ?? Panic(renderer) ?? "The app stopped while it was in use.");
        DateTime last = logs.Select(name => Path.Combine(folder, name)).Where(File.Exists)
            .Select(File.GetLastWriteTimeUtc).DefaultIfEmpty(File.GetLastWriteTimeUtc(InUse)).Max();
        return new Dictionary<string, object>
        {
            ["at"] = (double)new DateTimeOffset(last).ToUnixTimeMilliseconds(),
            ["summary"] = summary,
            ["details"] = summary + "\n\nApp log:\n" + host + "\n\nRenderer log:\n" + renderer,
        };
    }

    static string Thrown(string log)
    {
        string[] lines = log.Split('\n');
        int at = Array.FindLastIndex(lines, line => line.Length > TIME.Length && line.Substring(TIME.Length).StartsWith("crashed: "));
        if (at < 0) return null;
        var frames = lines.Skip(at + 1).TakeWhile(line => line.StartsWith("   at ")).Take(FRAMES);
        return string.Join("\n", new[] { lines[at].Substring(TIME.Length) }.Concat(frames));
    }

    static string Signal(string log) =>
        log.Split('\n').LastOrDefault(line => line.StartsWith("ERROR crashed: "))?.Substring("ERROR ".Length);

    /// A panic's message is on the line after its location.
    static string Panic(string log)
    {
        string[] lines = log.Split('\n');
        int at = Array.FindLastIndex(lines, line => line.StartsWith("ERROR panicked at "));
        return at < 0 ? null : string.Join("\n", lines.Skip(at).Take(2)).Substring("ERROR ".Length);
    }
}
