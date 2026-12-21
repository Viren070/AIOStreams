// The renderer replaces `__APPINFO__` and `__OS_INFO__` with the app's `appinfo.json` and the TV's
// system information.
(() => {
  const app = __APPINFO__;
  const os = __OS_INFO__;
  const port = window.aiostreamsHost;
  const MEDIA = 'luna://com.webos.media';
  const POWER = 'luna://com.webos.service.tvpower/power';
  const REPORT_MS = 500;
  // The pipeline tells the time less often than the page hears it, which moves it on in between,
  // this far at most.
  const LONGEST_GUESS_MS = 2000;
  // The pipeline plays the picture on without the sound it can't decode.
  const AUDIO_UNSUPPORTED = 200;
  // The TV gave the pipeline to another app.
  const TAKEN = 600;

  const listeners = new Set();
  const emit = (message) => listeners.forEach((listener) => listener(message));
  const post = (message) => port.postMessage(JSON.stringify(message));

  const replies = new Map();
  const answers = new Map();
  let lastCall = 0;
  port.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'luna-reply')
      replies.get(message.id)?.(message.payload);
    else if (message.type === 'keyboard-visibility') {
      keyboardVisible = message.visible;
      if (keyboardVisible) editAddress(document.activeElement);
      else dismissAddress?.();
    } else answers.get(message.type)?.shift()?.(message);
  };

  const ask = (message) =>
    new Promise((resolve) => {
      if (!answers.has(message.type)) answers.set(message.type, []);
      answers.get(message.type).push(resolve);
      post(message);
    });

  const call = (uri, payload) =>
    new Promise((resolve) => {
      const id = ++lastCall;
      replies.set(id, (reply) => {
        replies.delete(id);
        resolve(reply);
      });
      post({ type: 'luna-call', id, uri, payload });
    });

  const subscribe = (uri, payload, onReply) => {
    const id = ++lastCall;
    replies.set(id, onReply);
    post({ type: 'luna-call', id, uri, payload, subscribe: true });
    return () => {
      replies.delete(id);
      post({ type: 'luna-cancel', id });
    };
  };

  const log = (message) => post({ type: 'log', level: 'warn', message });

  const player = mediaPlayer();
  let device = 'LG TV';
  void call('luna://com.webos.service.tv.systemproperty/getSystemInfo', {
    keys: ['modelName'],
  }).then((reply) => {
    if (reply.modelName) device = `LG ${reply.modelName}`;
  });

  // The TV doesn't count video beneath a window as a film playing, and would start its screensaver.
  subscribe(
    `${POWER}/registerScreenSaverRequest`,
    { subscribe: true, clientName: app.id },
    (reply) => {
      if (reply.state !== 'Active') return;
      void call(`${POWER}/responseScreenSaverRequest`, {
        clientName: app.id,
        ack: !player.isPlaying(),
        timestamp: reply.timestamp,
      });
    }
  );

  // The keyboard overlays the page. Back can hide it without blurring
  // the input. Older renderers only tell us when focus moves.
  let keyboardVisible = false;
  let dismissAddress;
  function editAddress(field) {
    if (field?.localName !== 'input') return;
    const screen = field.closest('[data-name="servers"]');
    if (!screen || screen.hasAttribute('data-webos-keyboard')) return;
    screen.setAttribute('data-webos-keyboard', '');

    // Pressing Connect blurs the field before the click. Keep the button
    // under the pointer until the release has a target.
    let pressed = false;
    let dismissed = false;
    const down = () => {
      pressed = true;
    };
    const up = () => {
      pressed = false;
      if (dismissed || document.activeElement !== field) dismiss();
    };
    const dismiss = () => {
      dismissed = true;
      if (pressed) return;
      screen.removeAttribute('data-webos-keyboard');
      screen.removeEventListener('pointerdown', down, true);
      screen.removeEventListener('pointerup', up, true);
      screen.removeEventListener('pointercancel', up, true);
      field.removeEventListener('blur', dismiss);
      dismissAddress = undefined;
    };
    dismissAddress = dismiss;
    screen.addEventListener('pointerdown', down, true);
    screen.addEventListener('pointerup', up, true);
    screen.addEventListener('pointercancel', up, true);
    field.addEventListener('blur', dismiss);
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.defaultPrevented) return;
    const field = event.target;
    if (field.localName !== 'input' || !field.closest('[data-name="servers"]'))
      return;
    // The on-screen Enter key would otherwise request the keyboard again.
    // Finish editing without submitting the address or moving focus.
    if (keyboardVisible) {
      event.preventDefault();
      host.field(field.inputMode || field.type, field.value, false);
    } else editAddress(field);
  });

  // The Magic Remote sends a click instead of OK when its pointer is visible.
  // Request the keyboard even if the page already focused the field.
  document.addEventListener('click', (event) => {
    if (!event.isTrusted || event.button !== 0 || !event.detail) return;
    const field = event.target;
    const area = field.localName === 'textarea';
    if (
      !area &&
      (field.localName !== 'input' ||
        !/^(text|url|search|email|password|tel|number)$/.test(field.type))
    )
      return;
    // Let the page cancel the click or move focus first.
    queueMicrotask(() => {
      if (
        event.defaultPrevented ||
        document.activeElement !== field ||
        field.disabled ||
        field.readOnly ||
        field.inputMode === 'none'
      )
        return;
      const kind = area ? 'textarea' : field.inputMode || field.type;
      editAddress(field);
      // Older renderers can leave SDL text input active after Back. Start
      // a fresh session even when the field never lost focus.
      host.field(kind, field.value, false);
      host.field(kind, field.value, true);
    });
  });

  function take(message) {
    if (message.type.startsWith('player-')) return player.take(message);
    switch (message.type) {
      case 'exit':
        player.stop();
        return post(message);
      case 'log':
        return post(message);
      case 'app-info':
        return emit({
          type: 'app-info',
          app: app.version,
          platform: 'webos',
          mpv: null,
          ffmpeg: null,
          player: `webOS ${os.webos_release ?? ''}`.trim(),
          renderer: true,
        });
      case 'update-check':
        return emit({
          type: 'update-state',
          state: 'off',
          channel: null,
          version: null,
          error: null,
        });
      case 'diagnostics':
        return void ask({ type: 'log-tail' }).then(({ text }) =>
          emit({ type: 'diagnostics', text: `${about()}\n\n${text}` })
        );
      case 'crash-report':
        return void ask({ type: 'crash-report' }).then(({ at, cause, log }) => {
          if (!at) return emit({ type: 'crash-report' });
          const summary = `${about()}\n${cause ?? 'The app stopped while it was in use.'}`;
          emit({
            type: 'crash-report',
            at,
            summary,
            details: `${summary}\n\nLog:\n${log}`,
          });
        });
      case 'crash-seen':
        return post(message);
      case 'licenses':
        return void fetch('renderer-licenses.json')
          .then((response) => (response.ok ? response.json() : {}))
          .catch(() => ({}))
          .then(({ texts = [], libraries = [] }) =>
            emit({ type: 'licenses', texts, libraries })
          );
    }
  }

  function about() {
    return `AIOStreams ${app.version} on webOS ${os.webos_release}, ${device}`;
  }

  function mediaPlayer() {
    let loads = 0;
    let opening = false;
    let media = null;
    let loaded = false;
    let paused = false;
    let speed = 1;
    let state = {};
    let audio = [];
    let text = [];
    let picked = { audio: '1', subtitle: null };
    let seeking = false;
    let nextSeek = null;
    let startMs = 0;
    let restarting = false;
    let reporter = 0;
    let source = null;
    // Unloaded where it was, to load again on Play.
    let taken = false;
    let reloading = false;

    const send = (method, payload = {}) =>
      media && call(`${MEDIA}/${method}`, { mediaId: media.id, ...payload });

    function position() {
      const at = state.positionMs ?? startMs;
      if (!state.positionAt || paused || seeking || state.buffering) return at;
      const guess = Math.min(
        performance.now() - state.positionAt,
        LONGEST_GUESS_MS
      );
      return at + guess * speed;
    }

    function anchor() {
      state.positionMs = position();
      if (state.positionAt) state.positionAt = performance.now();
    }

    function report() {
      emit({
        type: 'player-state',
        paused,
        buffering: !!state.buffering,
        seeking,
        speed,
        idle: !media && !opening && !taken,
        ...(loaded && {
          positionMs: position(),
          durationMs: state.durationMs,
          audio: audio.length ? picked.audio : null,
          subtitle: picked.subtitle,
          videoWidth: state.width,
          videoHeight: state.height,
          frameRate: state.frameRate,
        }),
      });
    }

    function ended(reason, error) {
      opening = false;
      if (error) log(`player: ${error}`);
      emit({ type: 'player-ended', reason, error });
    }

    function restarted() {
      restarting = false;
      emit({ type: 'player-event', name: 'restart' });
    }

    const isHls = (url) => /\.m3u8$/i.test(url.split(/[?#]/)[0]);

    // The pipeline takes these three alone.
    function httpHeader(headers = {}) {
      const named = (name) =>
        Object.entries(headers).find(
          ([key]) => key.toLowerCase() === name
        )?.[1];
      const header = {
        userAgent: named('user-agent'),
        referer: named('referer'),
        cookies: named('cookie'),
      };
      return Object.values(header).some(Boolean) ? header : null;
    }

    async function load(message) {
      close();
      source = message;
      const load = ++loads;
      startMs = message.startMs ?? 0;
      state = { buffering: true };
      opening = true;
      report();
      const { url } = message.url.startsWith('data:')
        ? await ask({ type: 'loopback', url: message.url })
        : message;
      const video = await ask({ type: 'video-window' });
      if (load !== loads) return;
      if (!video.id) return ended('error', 'the TV has no window for video');
      const option = { appId: app.id, windowId: video.id };
      if (message.live) option.mediaTransportType = isHls(url) ? 'HLS' : 'URI';
      else option.useSeekableRanges = true;
      const header = httpHeader(message.headers);
      if (header) option.transmission = { httpHeader: header };
      const reply = await call(`${MEDIA}/load`, {
        uri: url,
        type: 'media',
        payload: { option },
      });
      if (load !== loads) {
        if (reply.mediaId)
          void call(`${MEDIA}/unload`, { mediaId: reply.mediaId });
        return;
      }
      if (!reply.mediaId)
        return ended('error', reply.errorText ?? 'the pipeline refused it');
      const unsubscribe = subscribe(
        `${MEDIA}/subscribe`,
        { mediaId: reply.mediaId },
        (event) => load === loads && onEvent(event)
      );
      media = { id: reply.mediaId, unsubscribe };
      opening = false;
      void send('notifyForeground', { connectionId: media.id });
      if (!paused) void send('play');
      reporter = setInterval(report, REPORT_MS);
    }

    function onEvent(event) {
      if (event.currentTime !== undefined) {
        const time = event.currentTime;
        state.positionMs = typeof time === 'object' ? time.currentTime : time;
        state.positionAt = performance.now();
        return;
      }
      if (event.loadCompleted) {
        loaded = true;
        state.buffering = false;
        post({ type: 'video-bind', mediaId: media.id, paused });
        if (picked.audio !== '1') pickAudio();
        pickSubtitle();
        if (!reloading) emit({ type: 'player-event', name: 'loaded' });
        reloading = false;
        if (startMs > 0) seek(startMs);
        else if (paused) restarted();
        else restarting = true;
      } else if (event.sourceInfo) {
        listTracks(event.sourceInfo);
      } else if (event.videoInfo) {
        const { width, height, frameRate } = event.videoInfo;
        Object.assign(state, { width, height, frameRate });
        void ask({ type: 'video-window', video: event.videoInfo });
      } else if (event.bufferingStart) {
        anchor();
        state.buffering = true;
      } else if (event.bufferingEnd) {
        anchor();
        state.buffering = false;
      } else if (event.playing) {
        anchor();
        state.buffering = false;
        if (restarting) restarted();
      } else if (event.seekDone) {
        seekNext();
      } else if (event.endOfStream) {
        ended('eof', null);
      } else if (event.error) {
        const { errorCode, errorText } = event.error;
        if (!errorCode) return;
        if (errorCode === AUDIO_UNSUPPORTED) return log(`player: ${errorText}`);
        if (errorCode === TAKEN) return release();
        return ended('error', `${errorCode} ${errorText ?? ''}`.trim());
      } else {
        return;
      }
      report();
    }

    function listTracks(info) {
      const program = info.programInfo?.[0] ?? info;
      state.durationMs = info.duration ?? program.duration;
      // An empty string where there are none.
      audio = program.audioTrackInfo || [];
      text = program.subtitleTrackInfo || [];
      const track = (type, i, language, codec) => ({
        id: String(i + 1),
        type,
        language: language && language !== '(null)' ? language : undefined,
        codec: codec?.toLowerCase(),
        default: type === 'audio' && i === 0,
        forced: false,
        hearingImpaired: false,
        visualImpaired: false,
        external: false,
      });
      emit({
        type: 'player-tracks',
        tracks: [
          ...audio.map((t, i) => track('audio', i, t.language, t.codec)),
          ...text.map((t, i) => track('subtitle', i, t.language)),
        ],
      });
    }

    const pickAudio = () =>
      void send('selectTrack', {
        type: 'audio',
        index: Number(picked.audio) - 1,
      });

    function pickSubtitle() {
      const subtitle = text[Number(picked.subtitle) - 1];
      void send('setSubtitleEnable', { enable: !!subtitle });
      if (subtitle)
        void send('selectTrack', {
          type: 'text',
          index: subtitle.trackNum ?? 0,
        });
    }

    // Sent only while playing: a paused pipeline may start again on it.
    const setRate = () =>
      void send('setPlayRate', { playRate: speed, audioOutput: true });

    // Picks made before the pipeline has loaded are lost to it.
    function set(message) {
      if (typeof message.paused === 'boolean' && message.paused !== paused) {
        anchor();
        paused = message.paused;
        if (taken) {
          if (!paused) reload();
        } else {
          void send(paused ? 'pause' : 'play');
          if (!paused && speed !== 1) setRate();
        }
      }
      if (typeof message.speed === 'number' && message.speed !== speed) {
        anchor();
        speed = message.speed;
        if (!paused) setRate();
      }
      if (typeof message.audio === 'string') {
        picked.audio = message.audio;
        if (loaded) pickAudio();
      }
      if ('subtitle' in message) {
        picked.subtitle = message.subtitle ?? null;
        if (loaded) pickSubtitle();
      }
      report();
    }

    // The pipeline takes one seek at a time, and drops any made before it has loaded.
    function seek(positionMs) {
      if (taken) state.positionMs = positionMs;
      if (!media) return;
      if (!loaded) {
        startMs = positionMs;
        return;
      }
      nextSeek = positionMs;
      if (seeking) return;
      seeking = true;
      seekNext();
    }

    function seekNext() {
      if (nextSeek === null) {
        seeking = false;
        return restarted();
      }
      state.positionMs = nextSeek;
      state.positionAt = 0;
      void send('seek', { position: Math.round(nextSeek) });
      nextSeek = null;
    }

    function release() {
      anchor();
      state.positionAt = 0;
      seeking = false;
      nextSeek = null;
      paused = true;
      taken = true;
      clearInterval(reporter);
      post({ type: 'video-bind', mediaId: null });
      media.unsubscribe();
      void send('unload');
      media = null;
      report();
    }

    // Without a new loaded, on which the page would pick its tracks again.
    function reload() {
      const picks = picked;
      void load({ ...source, startMs: position() });
      picked = picks;
      reloading = true;
    }

    function close() {
      loads++;
      opening = false;
      taken = false;
      reloading = false;
      clearInterval(reporter);
      if (media) post({ type: 'video-bind', mediaId: null });
      media?.unsubscribe();
      void send('unload');
      media = null;
      loaded = false;
      seeking = false;
      nextSeek = null;
      restarting = false;
      state = {};
      audio = [];
      text = [];
      picked = { audio: '1', subtitle: null };
    }

    function stop() {
      close();
      report();
    }

    return {
      take(message) {
        switch (message.type) {
          case 'player-load':
            return void load(message);
          case 'player-set':
            return set(message);
          case 'player-seek':
            seek(message.positionMs ?? 0);
            return report();
          case 'player-stop':
            return stop();
          case 'player-sync':
            return report();
          case 'player-frame':
            return post(message);
        }
      },
      stop,
      isPlaying: () => !!media && loaded && !paused,
    };
  }

  window.aiostreamsApp = Object.freeze({
    protocol: 2,
    platform: 'webos',
    tv: true,
    miniPlayer: true,
    version: app.version,
    systemVersion: os.webos_release,
    get device() {
      return device;
    },
    send: take,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
})();
