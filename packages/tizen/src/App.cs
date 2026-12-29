using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Threading.Tasks;
using ElmSharp;
using Renderer.Tizen;
using Tizen.Applications;

class App : CoreUIApplication
{
    /// `.invalid` never resolves, so nothing leaves for the page's own address.
    const string ADDRESS = "https://tizen.aiostreams.invalid/index.html";
    const int STARTED_MS = 15000;

    Renderer.Tizen.Renderer renderer;
    TvPlayer player;
    Keyboard keyboard;
    AeroSharing aero;
    bool wasPaused;

    static string Version => typeof(App).Assembly.GetName().Version.ToString(3);
    static string SystemVersion => Info("http://tizen.org/feature/platform.version");
    static string Model => Info("http://tizen.org/system/model_name");
    static string About => "AIOStreams " + Version + " on Tizen " + SystemVersion + ", " + Model;

    protected override void OnCreate()
    {
        base.OnCreate();
        Elementary.Initialize();
        Elementary.ThemeOverlay();
        Log.Start(DirectoryInfo.Data);
        Crashes.Start(DirectoryInfo.Data, About);
        Log.Write("starting " + About);
#if INSPECTABLE
        Inspection.Start(Exit);
#endif
        string step = Path.Combine(DirectoryInfo.Data, "step.txt");
        if (File.Exists(step))
        {
            string last = File.ReadAllText(step);
            File.Delete(step);
            ShowError("the last start stopped while " + last + ".\n\n" + Log.Tail("renderer.last.log", 12) + "\nOpen the app again to try again.");
            return;
        }
        try
        {
            // Show the video window first, below the renderer. Keep it opaque so Home can't show through the bars.
            var video = new Window("video") { Alpha = false };
            video.Show();
            renderer = Renderer.Tizen.Renderer.Open(Path.Combine(Path.GetDirectoryName(DirectoryInfo.Resource.TrimEnd('/')), "lib"), new Page
            {
                Folder = Path.Combine(DirectoryInfo.Resource, "web"),
                Address = ADDRESS,
                StartScript = StartScript(),
                Port = "aiostreamsHost",
                UserAgent = "Mozilla/5.0 (SMART-TV; Linux; Tizen " + SystemVersion + ") AIOStreams/" + Version,
                Language = CultureInfo.CurrentUICulture.Name,
                Cache = DirectoryInfo.Cache,
                Data = DirectoryInfo.Data,
                Log = Path.Combine(DirectoryInfo.Data, "renderer.log"),
            }, doing =>
            {
                Log.Write(doing);
                File.WriteAllText(step, doing);
            });
            Log.Write("loaded by " + renderer.LoadedBy);
            Task.Delay(STARTED_MS).ContinueWith(_ => File.Delete(step));
            player = new TvPlayer(video, Send, ShowVideo);
            keyboard = new Keyboard(text => renderer?.Type(text), () => renderer?.Focus());
            renderer.Failed += reason => EcoreMainloop.PostAndWakeUp(() =>
            {
                Log.Write("failed: " + reason);
                ShowError(reason);
            });
            renderer.Message += message => EcoreMainloop.PostAndWakeUp(() => OnMessage(message));
            try { aero = new AeroSharing(Send); }
            catch (Exception e) { Log.Write("AeroTizen IPC unavailable: " + e.GetType().Name); }
            renderer.Field += (text, kind, showsKeyboard) => EcoreMainloop.PostAndWakeUp(() =>
            {
                if (text != null && showsKeyboard) keyboard.Show(text, kind);
                else keyboard.Close();
            });
        }
        catch (Exception e)
        {
            Log.Write("could not start: " + e);
            File.Delete(step);
            ShowError(e.Message);
        }
    }

    protected override void OnResume()
    {
        base.OnResume();
        Log.Write("Lifecycle: OnResume");
        Crashes.InFront(true);
        try { player?.SetForeground(true); }
        catch (Exception e) { Log.Write("Lifecycle: foreground failed " + e.GetType().Name); }
        if (wasPaused)
        {
            wasPaused = false;
            // Do not steal focus while the separate native keyboard is visible.
            if (keyboard?.IsOpen != true)
            {
                try
                {
                    Log.Write("Lifecycle: requesting renderer focus");
                    renderer?.Focus();
                    Log.Write("Lifecycle: renderer focus requested");
                }
                catch (Exception e) { Log.Write("Lifecycle: focus failed " + e.GetType().Name); }
            }
        }
        aero?.SetForeground(true);
    }

    protected override void OnPause()
    {
        try
        {
            Log.Write("Lifecycle: OnPause");
            wasPaused = true;
            aero?.SetForeground(false);
            try { player?.SetForeground(false); }
            catch (Exception e) { Log.Write("Lifecycle: background failed " + e.GetType().Name); }
            // Diagnostic bookkeeping must never gate the player pause.
            Crashes.InFront(false);
        }
        finally { base.OnPause(); }
    }

    protected override void OnAppControlReceived(AppControlReceivedEventArgs e)
    {
        base.OnAppControlReceived(e);
        Log.Write("AeroCW: app-control callback");
        aero?.Open(e.ReceivedAppControl);
    }

    protected override void OnTerminate()
    {
        Log.Write("Lifecycle: OnTerminate");
        Crashes.InFront(false);
        aero?.Dispose();
        renderer?.Dispose();
        base.OnTerminate();
    }

    string StartScript()
    {
        var app = new Dictionary<string, object>
        {
            ["version"] = Version,
            ["systemVersion"] = SystemVersion,
            ["device"] = "Samsung " + Model,
            ["deviceId"] = Info("http://tizen.org/system/tizenid"),
            ["aeroSharing"] = true,
        };
        string bridge = File.ReadAllText(Path.Combine(DirectoryInfo.Resource, "web", "bridge.js"));
        string own = File.ReadAllText(Path.Combine(DirectoryInfo.Resource, "start.js")).Replace("__APP__", Json.Write(app));
        return $"(() => {{\n{bridge}\n{own}\n}})();";
    }

    void Send(object message) => renderer?.Post(Json.Write(message));

    void OnMessage(string text)
    {
        if (!(Json.Parse(text) is Dictionary<string, object> message)) return;
        string type = message.Text("type") ?? "";
#if INSPECTABLE
        if (type != "log") Log.Write("page: " + type);
#endif
        if (type == "player-frame")
        {
            Frame(message);
            return;
        }
        if (type.StartsWith("player-"))
        {
            player.Take(message);
            return;
        }
        switch (type)
        {
            case "aero-result":
                aero?.Result(message);
                break;
            case "exit":
                Exit();
                break;
            case "log":
                Log.Write("page " + message.Text("level") + ": " + message.Text("message"));
                break;
            case "app-info":
                Send(new Dictionary<string, object>
                {
                    ["type"] = "app-info",
                    ["app"] = Version,
                    ["platform"] = "tizen",
                    ["mpv"] = null,
                    ["ffmpeg"] = null,
                    ["player"] = "Tizen " + SystemVersion,
                    ["renderer"] = true,
                });
                break;
            case "update-check":
                Send(new Dictionary<string, object>
                {
                    ["type"] = "update-state",
                    ["state"] = "off",
                    ["channel"] = null,
                    ["version"] = null,
                    ["error"] = null,
                });
                break;
            case "diagnostics":
                Send(new Dictionary<string, object>
                {
                    ["type"] = "diagnostics",
                    ["text"] = About + "\n\n"
                        + Log.Tail("host.log", 80) + "\n\n" + Log.Tail("renderer.log", 80),
                });
                break;
            case "crash-report":
                Send(Crashes.Answer());
                break;
            case "licenses":
                Send(Licenses());
                break;
            case "find-servers":
                Task.Run(() =>
                {
                    var answer = ServerFinder.Answer();
                    EcoreMainloop.PostAndWakeUp(() => Send(answer));
                });
                break;
            case "crash-seen":
                if (message.Number("at") is double at) Crashes.Seen(at);
                break;
        }
    }

    Dictionary<string, object> Licenses()
    {
        string path = Path.Combine(DirectoryInfo.Resource, "web", "renderer-licenses.json");
        var list = File.Exists(path) ? Json.Parse(File.ReadAllText(path)) as Dictionary<string, object> : null;
        list ??= new Dictionary<string, object> { ["texts"] = new List<object>(), ["libraries"] = new List<object>() };
        list["type"] = "licenses";
        return list;
    }

    void ShowVideo(bool shown)
    {
        if (!shown) renderer?.Cut(0, 0, 0, 0, 0, 0);
        renderer?.SeeThrough(shown);
    }

    void Frame(Dictionary<string, object> message)
    {
        var frame = message.TryGetValue("frame", out object value) ? value as Dictionary<string, object> : null;
        float Px(string key) => (float)(frame.Number(key) ?? 0) * renderer.Scale;
        if (frame == null)
        {
            player.Place(null);
            renderer.Cut(0, 0, 0, 0, 0, 0);
            return;
        }
        float x = Px("x"), y = Px("y"), width = Px("width"), height = Px("height");
        player.Place(new Tizen.Multimedia.Rectangle((int)Math.Round(x), (int)Math.Round(y), (int)Math.Round(width), (int)Math.Round(height)));
        if (frame.Flag("hidden") == true) renderer.Cut(0, 0, 0, 0, 0, 0);
        else renderer.Cut(x, y, width, height, Px("radius"), Px("bottomRadius"));
    }

    static string Info(string key) => Tizen.System.Information.TryGetValue(key, out string value) ? value : "";

    void ShowError(string reason)
    {
        var window = new Window("error");
        var background = new Rectangle(window) { Color = new Color(10, 15, 26, 255) };
        background.Resize(1920, 1080);
        background.Show();
        var label = new Label(window) { Text = "<font_size=34 color=#FFFFFF>AIOStreams could not start:<br>" + Markup.Escape(reason) + "</font_size>", LineWrapType = WrapType.Word };
        label.Resize(1720, 900);
        label.Move(100, 100);
        label.Show();
        window.Show();
    }

    static void Main(string[] args) => new App().Run(args);
}
