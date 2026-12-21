using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;

/// The player opens only what it can fetch, so a `data:` address the page hands it is served here, the last alone.
static class Loopback
{
    static readonly object held = new object();
    static TcpListener listener;
    static (string path, string type, byte[] body) served;
    static int count;

    public static string Playable(string url)
    {
        int comma = url.IndexOf(',');
        if (!url.StartsWith("data:", StringComparison.Ordinal) || comma < 0) return url;
        string[] head = url.Substring(5, comma - 5).Split(';');
        string payload = url.Substring(comma + 1);
        byte[] body = Array.IndexOf(head, "base64") > 0
            ? Convert.FromBase64String(payload)
            : Encoding.UTF8.GetBytes(Uri.UnescapeDataString(payload));
        string type = head[0].Length > 0 ? head[0] : "text/plain";
        string path = "/" + ++count + (type == "application/vnd.apple.mpegurl" ? ".m3u8" : "");
        lock (held)
        {
            served = (path, type, body);
            if (listener == null)
            {
                listener = new TcpListener(IPAddress.Loopback, 0);
                listener.Start();
                Task.Run(Serve);
            }
        }
        return "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port + path;
    }

    static void Serve()
    {
        while (true)
        {
            try
            {
                using (var client = listener.AcceptTcpClient())
                {
                    var stream = client.GetStream();
                    var reader = new StreamReader(stream, Encoding.ASCII);
                    string[] asked = (reader.ReadLine() ?? "").Split(' ');
                    // Closing with some of the request unread resets the connection, answer and all.
                    while (!string.IsNullOrEmpty(reader.ReadLine())) { }
                    (string path, string type, byte[] body) = served;
                    bool found = asked.Length > 1 && asked[1] == path;
                    bool withBody = found && asked[0] != "HEAD";
                    string answer = found
                        ? $"HTTP/1.1 200 OK\r\nContent-Type: {type}\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n"
                        : "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                    byte[] bytes = Encoding.ASCII.GetBytes(answer);
                    stream.Write(bytes, 0, bytes.Length);
                    if (withBody) stream.Write(body, 0, body.Length);
                }
            }
            catch (Exception error)
            {
                Log.Write("loopback: " + error.Message);
            }
        }
    }
}
