using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using ElmSharp;
using Tizen.Applications;
using Tizen.Multimedia;

sealed class TvPlayer
{
    const double REPORT_SECONDS = 0.5;
    const double PAUSE_RETRY_SECONDS = 1.0;

    readonly Window window;
    readonly Action<object> send;
    readonly Action<bool> showVideo;
    Player player;
    int loads;
    bool paused, buffering, seeking, loaded;
    bool inBackground, backgroundPausePending, firstStartPending;
    // Unlike the observed paused state, this intent survives an asynchronous seek.
    bool lifecyclePauseRequested, playAfterSeek;
    bool pageSubtitles;
    int? nextSeek;
    float speed = 1;
    VideoStreamProperties? video;
    Tizen.Multimedia.Rectangle? frame;
    string fit = "fit";
    IntPtr reporter, pauseRetry;

    public TvPlayer(Window window, Action<object> send, Action<bool> showVideo)
    {
        this.window = window;
        this.send = send;
        this.showVideo = showVideo;
    }

    public void Take(Dictionary<string, object> m)
    {
        switch (m.Text("type"))
        {
            case "player-load": _ = Load(m); break;
            case "player-set": Set(m); break;
            case "player-seek": _ = Seek((int)(m.Number("positionMs") ?? 0)); break;
            case "player-stop": Stop(); break;
            case "player-sync": Report(); break;
            case "player-style": Fit(m.Text("fit")); break;
        }
    }

    // A native lifecycle transition must prevent playback from running under
    // Home, even if a page's queued unpause or PrepareAsync arrives later.
    // On foreground return stay paused until the normal player UI resumes it.
    public void SetForeground(bool visible)
    {
        inBackground = !visible;
        Log.Write("Lifecycle: player foreground=" + visible);
        if (visible)
        {
            // A refused pause is not a successful pause. Reconcile it before
            // resuming regular reports, without starting playback ourselves.
            if (lifecyclePauseRequested || backgroundPausePending) PauseForBackground();
            if (loaded && reporter == IntPtr.Zero)
                reporter = EcoreMainloop.AddTimer(REPORT_SECONDS, () => { Report(); return true; });
            if (loaded)
            {
                Report();
                // The renderer may have been suspended when preparation finished.
                NotifyPreparedPause();
            }
            return;
        }
        // A foreground Play queued behind a seek must not start under HOME.
        playAfterSeek = false;
        // Avoid decoder position/track polling while the display is suspended.
        if (reporter != IntPtr.Zero) EcoreMainloop.RemoveTimer(reporter);
        reporter = IntPtr.Zero;
        if (player == null) return;
        PauseForBackground();
    }

    void PauseForBackground()
    {
        lifecyclePauseRequested = true;
        TryPauseForBackground();
        if (!backgroundPausePending || player == null)
        {
            StopPauseRetry();
            return;
        }
        if (pauseRetry != IntPtr.Zero) return;

        int load = loads;
        // Retry an unconfirmed lifecycle pause even after returning to the app.
        // Only query native state; never poll position or tracks here. Ecore
        // owns and removes a finished timer.
        pauseRetry = EcoreMainloop.AddTimer(PAUSE_RETRY_SECONDS, () =>
        {
            if (load != loads) return false;
            if (backgroundPausePending && player != null)
            {
                TryPauseForBackground();
                if (backgroundPausePending) return true;
                NotifyPreparedPause();
            }
            pauseRetry = IntPtr.Zero;
            return false;
        });
    }

    void StopPauseRetry()
    {
        if (pauseRetry != IntPtr.Zero) EcoreMainloop.RemoveTimer(pauseRetry);
        pauseRetry = IntPtr.Zero;
    }

    void TryPauseForBackground()
    {
        // Preparation is gated by Load; it cannot start while backgrounded.
        if (!loaded)
        {
            paused = true;
            if (player != null) firstStartPending = true;
            backgroundPausePending = false;
            return;
        }
        try
        {
            if (State == PlayerState.Playing)
                player.Pause();
        }
        catch (Exception e) { Log.Write("Lifecycle: native pause failed " + e.GetType().Name); }

        PlayerState? state = null;
        try { state = State; }
        catch (Exception e) { Log.Write("Lifecycle: native state unavailable " + e.GetType().Name); }
        backgroundPausePending = state != PlayerState.Paused && state != PlayerState.Ready;
        if (backgroundPausePending)
        {
            Log.Write("Lifecycle: native pause not confirmed");
            if (state == PlayerState.Playing) paused = false;
            return;
        }
        paused = true;
        // A queued Play is intentionally still waiting for the seek. Do not
        // replace its cancellable UI intent with a confirmed decoder pause.
        if (!playAfterSeek)
            send(new Dictionary<string, object> { ["type"] = "player-state", ["paused"] = true });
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

    async Task Load(Dictionary<string, object> m)
    {
        Close();
        int load = ++loads;
        string url = Loopback.Playable(m.Text("url"));
        int startMs = (int)(m.Number("startMs") ?? 0);
        // Its address can hold a key.
        Log.Write("player: loading from " + (Uri.TryCreate(url, UriKind.Absolute, out Uri from) ? from.Host : "?"));
        var next = new Player();
        player = next;
        firstStartPending = lifecyclePauseRequested = inBackground;
        try
        {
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
            next.SetSource(new MediaUriSource(url));
            // A file of its own keeps it from the video's: reading a heavy ASS track stalls every call to it for seconds.
            if (pageSubtitles)
            {
                try { next.SetSubtitle(Path.Combine(Application.Current.DirectoryInfo.Resource, "blank.srt")); }
                catch (Exception error) { Log.Write("player: blank subtitles: " + error.Message); }
            }
            showVideo(true);
            buffering = true;
            Report();
            await next.PrepareAsync();
            if (load != loads) return;
            if (startMs > 0) await next.SetPlayPositionAsync(startMs, false);
            if (load != loads) return;
            if (speed != 1) next.SetPlaybackRate(speed);
            if (inBackground) paused = true;
            if (inBackground) firstStartPending = true;
            if (!paused && !inBackground)
            {
                next.Start();
                firstStartPending = false;
            }
            loaded = true;
            buffering = false;
            if (lifecyclePauseRequested) PauseForBackground();
            try { video = next.StreamInfo.GetVideoProperties(); }
            catch (Exception error) { Log.Write("player: video: " + error.Message); }
            string tracks = SendTracks();
            Log.Write($"player: loaded {video?.Size.Width}x{video?.Size.Height} at {video?.Fps} fps, {tracks}");
            Event("loaded");
            if (firstStartPending)
            {
                Report();
                NotifyPreparedPause();
            }
            else
            {
                Event("restart");
                Report();
            }
            if (!inBackground)
                reporter = EcoreMainloop.AddTimer(REPORT_SECONDS, () => { Report(); return true; });
        }
        catch (Exception error)
        {
            if (load == loads) Ended("error", error.Message);
        }
    }

    void SetPaused(bool pause)
    {
        if (playAfterSeek && (pause || inBackground))
        {
            playAfterSeek = false;
            lifecyclePauseRequested = true;
        }
        if (inBackground || (pause && lifecyclePauseRequested))
        {
            PauseForBackground();
            return;
        }
        // A prepared item must not Start while its asynchronous seek is pending.
        // Keep the decoder paused until the last seek, but expose the requested
        // Play separately in Report so a remote Pause can cancel it.
        if (!pause && loaded && firstStartPending && seeking)
        {
            playAfterSeek = true;
            PauseForBackground();
            return;
        }
        // An immediate foreground Play supersedes the lifecycle pause.
        if (!pause) lifecyclePauseRequested = false;
        backgroundPausePending = false;
        StopPauseRetry();
        paused = pause;
        var state = State;
        // Until then Load plays it as `paused` says: started during Load's seek, it never ends the seek.
        try
        {
            if (loaded && state == PlayerState.Playing && pause) player.Pause();
            else if (loaded && !pause)
            {
                if (state == PlayerState.Paused || state == PlayerState.Ready)
                {
                    player.Start();
                    state = PlayerState.Playing;
                }
                if (state == PlayerState.Playing && firstStartPending)
                {
                    firstStartPending = false;
                    Event("restart");
                }
            }
        }
        catch (InvalidOperationException error)
        {
            paused = !pause;
            Log.Write("player: " + error.Message);
            // A rejected deferred first start must not silently release the
            // pause guard on a later seek. The user can retry Play normally.
            if (!pause && firstStartPending) PauseForBackground();
        }
    }

    void Set(Dictionary<string, object> m)
    {
        if (m.Flag("paused") is bool pause) SetPaused(pause);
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
            if (load != loads) return;
            // A native seek may restore playback. Respect the lifecycle pause
            // through intermediate seeks; a queued foreground Play takes effect
            // only after the final seek, with no needless pause/start on that step.
            if (inBackground || (lifecyclePauseRequested && (!playAfterSeek || nextSeek.HasValue)))
                PauseForBackground();
        }
        if (load != loads) return;
        seeking = false;
        if (playAfterSeek)
        {
            playAfterSeek = false;
            if (!inBackground) SetPaused(false);
        }
        else if (!firstStartPending) Event("restart");
        Report();
        NotifyPreparedPause();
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
        (seeking, nextSeek, video, loaded) = (false, null, null, false);
        firstStartPending = backgroundPausePending = lifecyclePauseRequested = playAfterSeek = false;
        StopPauseRetry();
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
        last.Dispose();
    }

    void Ended(string reason, string error)
    {
        if (error != null) Log.Write("player: " + error);
        send(new Dictionary<string, object> { ["type"] = "player-ended", ["reason"] = reason, ["error"] = error });
    }

    // A prepared, paused load must expose Play without pretending a frame
    // has been presented. Only an explicit foreground unpause starts it.
    void NotifyPreparedPause()
    {
        if (loaded && firstStartPending && paused && !playAfterSeek && !inBackground && !backgroundPausePending)
            Event("ready-paused");
    }

    /// `restart` is the first frame after opening or seeking.
    void Event(string name) => send(new Dictionary<string, object> { ["type"] = "player-event", ["name"] = name });

    void Report()
    {
        if (inBackground) return;
        var state = new Dictionary<string, object>
        {
            ["type"] = "player-state",
            ["buffering"] = buffering,
            ["seeking"] = seeking,
            ["speed"] = (double)speed,
            ["idle"] = player == null,
        };
        var reportedState = State;
        bool confirmedPending = false;
        // In the renderer, paused is the playback intent while waiting is true.
        // A queued Play must expose Pause even though the decoder remains paused.
        if (playAfterSeek)
            state["paused"] = false;
        else if (!backgroundPausePending)
            state["paused"] = paused;
        else if (reportedState == PlayerState.Playing)
            state["paused"] = false;
        else if (reportedState == PlayerState.Ready || reportedState == PlayerState.Paused)
        {
            backgroundPausePending = false;
            StopPauseRetry();
            confirmedPending = true;
            state["paused"] = paused = true;
        }
        if (reportedState is PlayerState now && now != PlayerState.Idle && now != PlayerState.Preparing)
        {
            // The player can change state between the check and these.
            try
            {
                state["positionMs"] = player.GetPlayPosition();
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
        send(state);
        if (confirmedPending) NotifyPreparedPause();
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
