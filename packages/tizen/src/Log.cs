using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

static class Log
{
    const int KEEP = 3;
    const int KINDS = 64;
    static readonly TimeSpan WINDOW = TimeSpan.FromMinutes(1);
    /// Lines differing only in numbers are of a kind.
    static readonly Regex DIGITS = new Regex(@"\d+");

    class Kind
    {
        public DateTime Since;
        public string Last;
        public int Seen;
    }

    static string Folder;
    static readonly Dictionary<string, Kind> kinds = new Dictionary<string, Kind>();

    public static void Start(string folder)
    {
        Folder = folder;
        foreach (string name in new[] { "host", "renderer" })
        {
            string log = Path.Combine(folder, name + ".log"), last = Path.Combine(folder, name + ".last.log");
            if (!File.Exists(log)) continue;
            File.Delete(last);
            File.Move(log, last);
        }
    }

    public static void Write(string line)
    {
        lock (kinds)
        {
            DateTime now = DateTime.UtcNow;
            string shape = DIGITS.Replace(line, "#");
            if (kinds.TryGetValue(shape, out Kind kind) && now - kind.Since < WINDOW)
            {
                kind.Seen++;
                kind.Last = line;
                if (kind.Seen <= KEEP) Append(line);
                return;
            }
            if (kind != null) Held(kind);
            if (kinds.Count >= KINDS)
            {
                foreach (Kind old in kinds.Values) Held(old);
                kinds.Clear();
            }
            kinds[shape] = new Kind { Since = now, Last = line, Seen = 1 };
            Append(line);
        }
    }

    static void Held(Kind kind)
    {
        if (kind.Seen > KEEP) Append($"{kind.Seen - KEEP} more like: {kind.Last}");
    }

    static void Append(string line)
    {
        try { File.AppendAllText(Path.Combine(Folder, "host.log"), DateTime.Now.ToString("HH:mm:ss.fff ") + line + "\n"); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    public static string Tail(string name, int lines)
    {
        string path = Path.Combine(Folder, name);
        return File.Exists(path) ? string.Join("\n", File.ReadAllLines(path).Reverse().Take(lines).Reverse()) : "";
    }
}
