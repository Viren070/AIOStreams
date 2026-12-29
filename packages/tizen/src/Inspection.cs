#if INSPECTABLE
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;
using ElmSharp;
using Tizen.Applications;

static class Inspection
{
    const int PORT = 8124;
    const int MEMORY_MS = 10000;

    public static void Start(Action exit)
    {
        Log.Write("storage: " + Space("/opt/usr"));
        Task.Run(() => Serve(exit));
        Task.Run(WatchMemory);
    }

    static void Serve(Action exit)
    {
        try
        {
            var listener = new TcpListener(IPAddress.Loopback, PORT);
            listener.Start();
            while (true)
            {
                using (var client = listener.AcceptTcpClient())
                {
                    client.ReceiveTimeout = 300;
                    string command = null;
                    try { command = new StreamReader(client.GetStream()).ReadLine(); }
                    catch (IOException) { }
                    byte[] answer = Answer(command, exit);
                    client.GetStream().Write(answer, 0, answer.Length);
                }
            }
        }
        catch (Exception e)
        {
            Log.Write("inspection stopped: " + e.Message);
        }
    }

    static byte[] Answer(string command, Action exit)
    {
        var folders = Application.Current.DirectoryInfo;
        string cache = folders.Cache;
        var text = new StringBuilder();
        string[] words = (command ?? "").Split(new[] { ' ' }, 2);
        string argument = words.Length > 1 && !words[1].Contains("..") ? words[1].Trim() : null;
        switch (words[0])
        {
            case "list":
                foreach (string file in Directory.EnumerateFiles(cache, "*", SearchOption.AllDirectories))
                    text.Append(new FileInfo(file).Length).Append(' ').Append(file.Substring(cache.Length)).Append('\n');
                return Encoding.UTF8.GetBytes(text.ToString());
            case "get" when argument != null:
                return File.ReadAllBytes(Path.Combine(cache, argument.TrimStart('/')));
            case "du" when argument != null:
                return Encoding.UTF8.GetBytes(Sizes(argument));
            case "clear-cache":
                // The renderer writes into its folders without making them again.
                foreach (string file in Directory.EnumerateFiles(cache, "*", SearchOption.AllDirectories).ToList())
                    File.Delete(file);
                text.Append("cache cleared, ").Append(Space(folders.Data)).Append('\n');
                break;
            case "exit":
                EcoreMainloop.PostAndWakeUp(exit);
                break;
        }
        foreach (string name in new[] { "host.last.log", "renderer.last.log", "host.log", "renderer.log" })
            text.Append("--- ").Append(name).Append('\n').Append(Log.Tail(name, 300)).Append('\n');
        return Encoding.UTF8.GetBytes(text.ToString());
    }

    static string Sizes(string folder)
    {
        var sizes = new List<(long, string)>();
        try
        {
            foreach (string entry in Directory.EnumerateFileSystemEntries(folder))
                sizes.Add((SizeOf(entry), entry));
        }
        catch (Exception error) { return folder + ": " + error.Message + "\n"; }
        return string.Concat(sizes.OrderByDescending(s => s.Item1)
            .Select(s => (s.Item1 < 0 ? "?" : (s.Item1 / 1048576.0).ToString("F1")) + " MiB " + s.Item2 + "\n"));
    }

    static long SizeOf(string path)
    {
        try
        {
            if (File.Exists(path)) return new FileInfo(path).Length;
            long total = 0;
            bool any = false;
            foreach (string entry in Directory.EnumerateFileSystemEntries(path))
            {
                long size = SizeOf(entry);
                if (size >= 0) (total, any) = (total + size, true);
            }
            return any || !Directory.EnumerateFileSystemEntries(path).Any() ? total : -1;
        }
        catch (Exception) { return -1; }
    }

    static string Space(string path)
    {
        var drive = new DriveInfo(path);
        return $"{drive.TotalSize / 1048576} MiB, {drive.AvailableFreeSpace / 1048576} MiB free";
    }

    static async Task WatchMemory()
    {
        string Field(string file, string name) => File.ReadLines(file).FirstOrDefault(l => l.StartsWith(name))?.Substring(name.Length).Trim() ?? "?";
        var before = ThreadTicks();
        while (true)
        {
            Log.Write("memory: rss " + Field("/proc/self/status", "VmRSS:") + ", swap " + Field("/proc/self/status", "VmSwap:") + ", available " + Field("/proc/meminfo", "MemAvailable:"));
            await Task.Delay(MEMORY_MS);
            var after = ThreadTicks();
            var busiest = after
                .Select(t => (name: t.Key, ticks: t.Value - (before.TryGetValue(t.Key, out long was) ? was : 0)))
                .Where(t => t.ticks > 0)
                .OrderByDescending(t => t.ticks)
                .Take(6);
            // Ticks are 10 ms.
            Log.Write("cpu: " + string.Join(", ", busiest.Select(t => $"{t.name} {t.ticks * 1000 / MEMORY_MS}%")));
            before = after;
        }
    }

    /// Threads of one name together.
    static Dictionary<string, long> ThreadTicks()
    {
        var ticks = new Dictionary<string, long>();
        foreach (string task in Directory.EnumerateDirectories("/proc/self/task"))
        {
            try
            {
                string stat = File.ReadAllText(Path.Combine(task, "stat"));
                int open = stat.IndexOf('('), close = stat.LastIndexOf(')');
                string name = stat.Substring(open + 1, close - open - 1);
                string[] fields = stat.Substring(close + 2).Split(' ');
                ticks.TryGetValue(name, out long sum);
                ticks[name] = sum + long.Parse(fields[11]) + long.Parse(fields[12]);
            }
            catch (IOException) { }
        }
        return ticks;
    }
}
#endif
