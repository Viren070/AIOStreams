using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using ElmSharp;
using Tizen.Applications;
using Tizen.Multimedia;

sealed class TvPlayer
{
    const double REPORT_SECONDS = 0.5;
    const double START_SECONDS = 30;
    static readonly Lazy<HttpClient> resolver = new Lazy<HttpClient>(() =>
        new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }));
    CancellationTokenSource resolving;

    readonly Window window;
    readonly Action<Dictionary<string, object>> send;
    readonly Action<bool> showVideo;
    Player player;
    // The page can replace a load while notifications are still in flight.
    // Keep its ID through an internal Stop so the final error reaches its owner.
    double loadId;
    int loads;
    bool paused, buffering, seeking, loaded;
    Stopwatch starting;
    int? previousPosition;
    bool pageSubtitles;
    int? nextSeek;
    float speed = 1;
    VideoStreamProperties? video;
    Tizen.Multimedia.Rectangle? frame;
    string fit = "fit";
    IntPtr reporter;

    public TvPlayer(Window window, Action<object> send, Action<bool> showVideo)
    {
        this.window = window;
        this.send = message =>
        {
            message["loadId"] = loadId;
            send(message);
        };
        this.showVideo = showVideo;
    }

    public void Take(Dictionary<string, object> m)
    {
        string type = m.Text("type");
        if (type == "player-load" || type == "player-stop") loadId = m.Number("loadId") ?? 0;
        switch (type)
        {
            case "player-load": _ = Load(m); break;
            case "player-set": Set(m); break;
            case "player-seek": _ = Seek((int)(m.Number("positionMs") ?? 0)); break;
            case "player-stop": Stop(); break;
            case "player-sync": Report(); break;
            case "player-style": Fit(m.Text("fit")); break;
        }
    }

    /// In the window's pixels.
    public void Place(Tizen.Multimedia.Rectangle? next)
    {
        frame = next;
        if (player != null) Show(player);
    }

    /// The page sends its style again for every change to the subtitles.
    void Fit(string next)
    {
        if (next == null || next == fit) return;
        fit = next;
        if (player != null) Show(player);
    }

    void Show(Player on)
    {
        try
        {
            if (frame is Tizen.Multimedia.Rectangle box)
            {
                on.DisplaySettings.Mode = PlayerDisplayMode.Roi;
                on.DisplaySettings.SetRoi(box);
            }
            else
                on.DisplaySettings.Mode = fit == "crop" ? PlayerDisplayMode.CroppedFull
                    : fit == "stretch" ? PlayerDisplayMode.FullScreen
                    : PlayerDisplayMode.LetterBox;
        }
        catch (Exception error) { Log.Write("player: frame: " + error.Message); }
    }

    async Task Load(Dictionary<string, object> m, Stopwatch resumeRetry = null, string resolvedUrl = null)
    {
        Close();
        int load = ++loads;
        string url = resolvedUrl ?? Loopback.Playable(m.Text("url"));
        int startMs = (int)(m.Number("startMs") ?? 0);
        // Its address can hold a key.
        Log.Write("player: loading from " + (Uri.TryCreate(url, UriKind.Absolute, out Uri from) ? from.Host : "?"));
        try
        {
            var next = new Player();
            player = next;
            next.Display = new Display(window);
            Show(next);
            // The player takes these two headers alone.
            if (m.TryGetValue("headers", out object h) && h is Dictionary<string, object> headers)
            {
                foreach (var pair in headers)
                {
                    if (pair.Key.Equals("User-Agent", StringComparison.OrdinalIgnoreCase)) next.UserAgent = pair.Value as string;
                    else if (pair.Key.Equals("Cookie", StringComparison.OrdinalIgnoreCase)) next.Cookie = pair.Value as string;
                }
            }
            next.BufferingProgressChanged += (s, e) => OnMain(load, () => { buffering = e.Percent < 100; Report(); });
            next.PlaybackCompleted += (s, e) => OnMain(load, () => Ended("eof", null));
            next.ErrorOccurred += (s, e) => OnMain(load, () => Ended("error", e.Error.ToString()));
            next.PlaybackInterrupted += (s, e) => OnMain(load, () => Ended("error", "interrupted: " + e.Reason));
            next.SubtitleUpdated += (s, e) => OnMain(load, () => send(new Dictionary<string, object>
            {
                ["type"] = "player-subtitle-text",
                ["text"] = e.Text,
                ["durationMs"] = (double)e.Duration,
            }));
            showVideo(true);
            buffering = true;
            // Live streams may have no clock. The page handles their recovery.
            if (m.Flag("live") != true)
            {
                previousPosition = startMs > 0 ? null : 0;
                starting = resumeRetry ?? new Stopwatch();
                if (!paused) starting.Start();
            }
            reporter = EcoreMainloop.AddTimer(REPORT_SECONDS, Tick);
            Report();
            if (resolvedUrl == null && starting != null && from != null && from.UserInfo.Length == 0 &&
                (from.Scheme == "http" || from.Scheme == "https") &&
                from.AbsolutePath.Contains("/api/v1/debrid/playback/") &&
                !(h is Dictionary<string, object> supplied && supplied.Count > 0))
            {
                using (var pending = new CancellationTokenSource())
                {
                    resolving = pending;
                    try { url = await Resolve(from, pending.Token); }
                    finally { if (resolving == pending) resolving = null; }
                }
                if (load != loads) return;
            }
            next.SetSource(new MediaUriSource(url));
            // A file of its own keeps it from the video's: reading a heavy ASS track stalls every call to it for seconds.
            if (pageSubtitles)
            {
                try { next.SetSubtitle(Path.Combine(Application.Current.DirectoryInfo.Resource, "blank.srt")); }
                catch (Exception error) { Log.Write("player: blank subtitles: " + error.Message); }
            }
            await next.PrepareAsync();
            if (load != loads) return;
            if (startMs > 0)
            {
                try { await next.SetPlayPositionAsync(startMs, false); }
                catch (InvalidOperationException) when (load == loads && resumeRetry == null &&
                    starting != null && starting.Elapsed.TotalSeconds < START_SECONDS)
                {
                    // A failed resume can leave even State unreadable. Retry the
                    // same position once on a fresh player within the original budget.
                    Log.Write("player: retrying resume on a fresh player");
                    await Load(m, starting, url);
                    return;
                }
            }
            if (load != loads) return;
            if (speed != 1) next.SetPlaybackRate(speed);
            if (!paused) next.Start();
            buffering = false;
            try { video = next.StreamInfo.GetVideoProperties(); }
            catch (Exception error) { Log.Write("player: video: " + error.Message); }
            string tracks = SendTracks();
            Log.Write($"player: loaded {video?.Size.Width}x{video?.Size.Height} at {video?.Fps} fps, {tracks}");
            loaded = true;
            Event("loaded");
            if (starting == null) Event("restart");
            Report();
        }
        catch (Exception error)
        {
            if (load == loads) Ended("error", error.Message);
        }
    }

    // Tizen can stall following the debrid redirect and repeats it for each range.
    // This route rejects HEAD. Read only the response headers and keep signed URLs out of logs.
    static async Task<string> Resolve(Uri source, CancellationToken token)
    {
        try
        {
            using (var response = await resolver.Value.GetAsync(source, HttpCompletionOption.ResponseHeadersRead, token))
            {
                if ((int)response.StatusCode != 307) return source.OriginalString;
                Uri location = response.Headers.Location;
                if (location != null && Uri.TryCreate(source, location, out Uri target) &&
                    target.UserInfo.Length == 0 &&
                    (target.Scheme == "https" || (source.Scheme == "http" && target.Scheme == "http")))
                    return target.AbsoluteUri;
            }
        }
        catch (HttpRequestException) { }
        throw new InvalidOperationException("Could not resolve the playback link");
    }

    void Set(Dictionary<string, object> m)
    {
        if (m.Flag("paused") is bool pause)
        {
            paused = pause;
            if (pause) starting?.Stop();
            else starting?.Start();
            var state = State;
            // Until then Load plays it as `paused` says: started during Load's seek, it never ends the seek.
            try
            {
                if (loaded && state == PlayerState.Playing && pause) player.Pause();
                else if (loaded && (state == PlayerState.Paused || state == PlayerState.Ready) && !pause) player.Start();
            }
            catch (InvalidOperationException error)
            {
                paused = !pause;
                Log.Write("player: " + error.Message);
            }
        }
        if (m.Number("speed") is double rate)
        {
            speed = (float)rate;
            if (State is PlayerState state && state != PlayerState.Idle) player.SetPlaybackRate(speed);
        }
        if (player != null && int.TryParse(m.Text("audio"), out int audio))
            player.AudioTrackInfo.Selected = audio - 1;
        if (m.Flag("pageSubtitles") is bool page) pageSubtitles = page;
        // It has no way to show none, and the page takes none of its lines then.
        if (player != null && int.TryParse(m.Text("subtitle"), out int subtitle))
        {
            try { player.SubtitleTrackInfo.Selected = subtitle - 1; }
            catch (Exception error) { Log.Write("player: subtitle track: " + error.Message); }
        }
        Report();
    }

    /// The player takes one seek at a time.
    async Task Seek(int positionMs)
    {
        if (State is not PlayerState state || state == PlayerState.Idle) return;
        nextSeek = positionMs;
        if (seeking) return;
        int load = loads;
        seeking = true;
        Report();
        while (nextSeek is int target && load == loads)
        {
            nextSeek = null;
            try { await player.SetPlayPositionAsync(target, false); }
            catch (Exception error) { Log.Write("player: seek failed: " + error.Message); }
        }
        if (load != loads) return;
        seeking = false;
        previousPosition = null;
        if (loaded && starting == null) Event("restart");
        Report();
    }

    void Stop()
    {
        // Closing holds up the page's next messages, the one that fills the video's hole among them.
        showVideo(false);
        Close();
    }

    void Close()
    {
        loads++;
        starting = null;
        var pending = resolving;
        resolving = null;
        pending?.Cancel();
        (seeking, nextSeek, video, loaded, buffering) = (false, null, null, false, false);
        if (reporter != IntPtr.Zero) EcoreMainloop.RemoveTimer(reporter);
        reporter = IntPtr.Zero;
        if (player == null) return;
        var last = player;
        player = null;
        try
        {
            if (last.State == PlayerState.Playing || last.State == PlayerState.Paused) last.Stop();
            // One still preparing can only be let go of.
            if (last.State == PlayerState.Ready || last.State == PlayerState.Paused) last.Unprepare();
        }
        catch (Exception error) { Log.Write("player: closing: " + error.Message); }
        try { last.Dispose(); }
        catch (InvalidOperationException error) { Log.Write("player: disposing: " + error.Message); }
    }

    void Ended(string reason, string error)
    {
        if (reason == "error" || !loaded || starting != null) Stop();
        if (error != null) Log.Write("player: " + error);
        send(new Dictionary<string, object> { ["type"] = "player-ended", ["reason"] = reason, ["error"] = error });
    }

    /// `restart` is the first frame after opening or seeking.
    void Event(string name) => send(new Dictionary<string, object> { ["type"] = "player-event", ["name"] = name });

    bool Tick()
    {
        if (loaded) Report();
        if (starting == null || paused || starting.Elapsed.TotalSeconds < START_SECONDS) return true;
        reporter = IntPtr.Zero;
        Ended("error", $"Playback did not start within {START_SECONDS} seconds");
        return false;
    }

    // Start() can return while the first buffer is still filling. A nonzero
    // resume or seek target alone isn't progress either.
    void CheckStart(PlayerState state, int position)
    {
        if (starting == null || !loaded || paused || seeking || state != PlayerState.Playing || position <= 0) return;
        if (position > previousPosition)
        {
            Log.Write($"player: playback started after {starting.ElapsedMilliseconds} ms");
            starting = null;
            Event("restart");
        }
        previousPosition = position;
    }

    void Report()
    {
        var state = new Dictionary<string, object>
        {
            ["type"] = "player-state",
            ["paused"] = paused,
            ["seeking"] = seeking,
            ["speed"] = (double)speed,
            ["idle"] = player == null,
        };
        if (State is PlayerState now && now != PlayerState.Idle && now != PlayerState.Preparing)
        {
            // The player can change state between the check and these.
            try
            {
                int position = player.GetPlayPosition();
                state["positionMs"] = position;
                CheckStart(now, position);
                state["durationMs"] = player.StreamInfo.GetDuration();
                state["audio"] = Selected(Count(player.AudioTrackInfo.GetCount), () => player.AudioTrackInfo.Selected);
                state["subtitle"] = Selected(Count(player.SubtitleTrackInfo.GetCount), () => player.SubtitleTrackInfo.Selected);
                if (video is VideoStreamProperties shown && shown.Size.Width > 0)
                {
                    state["videoWidth"] = (double)shown.Size.Width;
                    state["videoHeight"] = (double)shown.Size.Height;
                    if (shown.Fps > 0) state["frameRate"] = (double)shown.Fps;
                }
            }
            catch (InvalidOperationException) { }
        }
        state["buffering"] = buffering || (starting != null && !paused);
        send(state);
    }

    /// Null without a player or while it can't tell.
    PlayerState? State
    {
        get
        {
            try { return player?.State; }
            catch (InvalidOperationException) { return null; }
        }
    }

    static string Selected(int count, Func<int> selected) => count > 0 && selected() >= 0 ? (selected() + 1).ToString() : null;

    static int Count(Func<int> count)
    {
        try { return count(); }
        catch (InvalidOperationException) { return 0; }
    }

    /// Returns the tracks' languages for the log.
    string SendTracks()
    {
        var tracks = new List<object>();
        var summary = new List<string>();
        void Add(string type, int count, Func<int, string> language)
        {
            var codes = new List<string>();
            for (int i = 0; i < count; i++)
            {
                string code = language(i);
                codes.Add(string.IsNullOrEmpty(code) ? "?" : code);
                tracks.Add(new Dictionary<string, object>
                {
                    ["id"] = (i + 1).ToString(),
                    ["type"] = type,
                    ["language"] = code,
                    ["default"] = type == "audio" && i == 0,
                    ["forced"] = false,
                    ["hearingImpaired"] = false,
                    ["visualImpaired"] = false,
                    ["external"] = false,
                });
            }
            summary.Add($"{type} [{string.Join(", ", codes)}]");
        }
        Add("audio", Count(player.AudioTrackInfo.GetCount), player.AudioTrackInfo.GetLanguageCode);
        Add("subtitle", Count(player.SubtitleTrackInfo.GetCount), player.SubtitleTrackInfo.GetLanguageCode);
        send(new Dictionary<string, object> { ["type"] = "player-tracks", ["tracks"] = tracks });
        return string.Join(", ", summary);
    }

    void OnMain(int load, Action action) => EcoreMainloop.PostAndWakeUp(() =>
    {
        if (load == loads) action();
    });
}
