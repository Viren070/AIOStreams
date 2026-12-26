using System;
using System.Collections.Generic;
using System.Text;
using System.Linq;
using System.Text.RegularExpressions;
using ElmSharp;
using Tizen.Applications;
using Tizen.Applications.Messages;

// Local, ordinary Tizen ports: OS-reported peer ID checked on every message.
// No token, server URL or persistent history is exposed.
sealed class AeroSharing : IDisposable
{
    const string Launcher = "DclHome001.Home";
    const string LauncherPort = "aio.aero.resume.v1";
    const string AppPort = "aio.app.resume.v1";
    static readonly Regex Nonce = new Regex("^[a-f0-9]{32}$");
    static readonly Regex ItemId = new Regex("^[a-zA-Z0-9._:-]{1,128}$");
    readonly Action<object> sendPage;
    readonly MessagePort port;
    string pending;
    bool inFront;
    Dictionary<string, object> pendingOpen;
    DateTime pendingOpenUntil;

    public AeroSharing(Action<object> send)
    {
        sendPage = send;
        port = new MessagePort(AppPort, false);
        port.MessageReceived += Receive;
        port.Listen();
    }

    void Receive(object sender, MessageReceivedEventArgs e)
    {
        try
        {
            if (e.Remote == null || e.Remote.AppId != Launcher || e.Remote.PortName != LauncherPort) return;
            if (e.Message == null || !e.Message.Contains("type") || !e.Message.Contains("nonce")) return;
            string type = e.Message.GetItem("type") as string;
            string nonce = e.Message.GetItem("nonce") as string;
            if (nonce == null || !Nonce.IsMatch(nonce)) return;
            if (type == "read")
            {
                EcoreMainloop.PostAndWakeUp(() => {
                    pending = nonce;
                    sendPage(new Dictionary<string, object> { ["type"] = "aero-read", ["nonce"] = nonce });
                });
            }

        }
        catch (Exception) { /* Integration failure must not stop playback. */ }
    }

    // Explicit AppControl launch; only the real launcher may request a detail page.
    public void Open(ReceivedAppControl control)
    {
        try
        {
            if (control == null || control.CallerApplicationId != Launcher ||
                control.Operation != "http://tizen.org/appcontrol/operation/view")
            {
                Log.Write("AeroCW: app-control ignored (caller or operation)");
                return;
            }
            Log.Write("AeroCW: launch request accepted");
            string nonce = ReadSingle(control, "aio.cw.nonce");
            string id = ReadSingle(control, "aio.cw.id");
            if (nonce == null || !Nonce.IsMatch(nonce) || id == null || !ItemId.IsMatch(id))
            {
                Log.Write("AeroCW: launch parameters missing or invalid");
                return;
            }
            pendingOpen = new Dictionary<string, object> {
                ["type"] = "aero-open", ["nonce"] = nonce, ["id"] = id
            };
            pendingOpenUntil = DateTime.UtcNow.AddSeconds(15);
            FlushOpen();
        }
        catch (Exception e) { Log.Write("AeroCW: launch handler failed " + e.GetType().Name); }
    }

    static string ReadSingle(ReceivedAppControl control, string key)
    {
        // A web AppControlData value is a string array; some firmware exposes a
        // single value as a scalar. Accept exactly one value in either shape.
        try
        {
            if (control.ExtraData.TryGet(key, out IEnumerable<string> values) && values != null)
            {
                var list = values.Take(2).ToArray();
                if (list.Length == 1) return list[0];
                if (list.Length > 1) return null;
            }
        }
        catch (Exception) { }
        try
        {
            if (control.ExtraData.TryGet(key, out string value)) return value;
        }
        catch (Exception) { }
        return null;
    }

    public void SetForeground(bool shown)
    {
        inFront = shown;
        if (shown) FlushOpen();
    }

    void FlushOpen()
    {
        if (!inFront || pendingOpen == null) return;
        var message = pendingOpen;
        pendingOpen = null;
        if (DateTime.UtcNow <= pendingOpenUntil)
        {
            Log.Write("AeroCW: forwarding launch to webpage");
            sendPage(message);
        }
        else Log.Write("AeroCW: foreground launch expired");
    }

    public void Result(Dictionary<string, object> message)
    {
        string nonce = message.Text("nonce");
        if (pending == null || pending != nonce) return;
        pending = null;
        if (!message.TryGetValue("records", out object value) || !(value is List<object> records)) return;
        if (records.Count > 3) return;
        string data = Json.Write(records);
        // Keep the entire snapshot atomic and comfortably below 4 KB.
        while (Encoding.UTF8.GetByteCount(data) > 3200 && records.Count > 0)
        {
            records.RemoveAt(records.Count - 1);
            data = Json.Write(records);
        }
        try
        {
            using (var bundle = new Bundle())
            {
                bundle.AddItem("type", "result");
                bundle.AddItem("nonce", nonce);
                bundle.AddItem("records", data);
                port.Send(bundle, Launcher, LauncherPort, false);
            }
        }
        catch (Exception) { }
    }

    public void Dispose()
    {
        pending = null;
        pendingOpen = null;
        port.MessageReceived -= Receive;
        port.Dispose();
    }
}
