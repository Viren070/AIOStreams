using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;

static class ServerFinder
{
    const int PORT = 7359;
    const int LISTEN_MS = 2000;
    static readonly byte[] Question = Encoding.UTF8.GetBytes("who is JellyfinServer?");

    public static Dictionary<string, object> Answer()
    {
        var servers = new List<object>();
        try
        {
            servers.AddRange(Find());
        }
        catch (Exception error)
        {
            Log.Write("finding servers: " + error.Message);
        }
        return new Dictionary<string, object> { ["type"] = "servers-found", ["servers"] = servers };
    }

    static IEnumerable<Dictionary<string, object>> Find()
    {
        var found = new Dictionary<string, Dictionary<string, object>>();
        using (var socket = new UdpClient(new IPEndPoint(IPAddress.Any, 0)) { EnableBroadcast = true })
        {
            foreach (var target in Targets())
            {
                try
                {
                    socket.Send(Question, Question.Length, new IPEndPoint(target, PORT));
                }
                catch (SocketException)
                {
                }
            }
            var deadline = DateTime.UtcNow.AddMilliseconds(LISTEN_MS);
            while (true)
            {
                int left = (int)(deadline - DateTime.UtcNow).TotalMilliseconds;
                if (left <= 0) break;
                socket.Client.ReceiveTimeout = left;
                IPEndPoint from = null;
                byte[] data;
                try
                {
                    data = socket.Receive(ref from);
                }
                catch (SocketException)
                {
                    break;
                }
                if (!(Json.Parse(Encoding.UTF8.GetString(data)) is Dictionary<string, object> server)) continue;
                string address = server.Text("Address"), name = server.Text("Name");
                if (string.IsNullOrEmpty(address) || string.IsNullOrEmpty(name)) continue;
                string id = server.Text("Id") ?? address;
                if (!found.ContainsKey(id))
                    found[id] = new Dictionary<string, object> { ["id"] = id, ["name"] = name, ["address"] = address };
            }
        }
        return found.Values;
    }

    static IEnumerable<IPAddress> Targets()
    {
        // 255.255.255.255 leaves by only one network on some systems.
        var targets = new HashSet<IPAddress> { IPAddress.Broadcast };
        try
        {
            var addresses = NetworkInterface.GetAllNetworkInterfaces()
                .Where(net => net.OperationalStatus == OperationalStatus.Up && net.NetworkInterfaceType != NetworkInterfaceType.Loopback)
                .SelectMany(net => net.GetIPProperties().UnicastAddresses)
                .Where(own => own.Address.AddressFamily == AddressFamily.InterNetwork && own.IPv4Mask != null);
            foreach (var own in addresses)
            {
                byte[] ip = own.Address.GetAddressBytes(), mask = own.IPv4Mask.GetAddressBytes();
                targets.Add(new IPAddress(ip.Select((part, i) => (byte)(part | ~mask[i])).ToArray()));
            }
        }
        catch (NetworkInformationException)
        {
        }
        return targets;
    }
}
