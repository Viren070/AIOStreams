// The renderer replaces `__APPINFO__` and `__OS_INFO__` with the app's `appinfo.json` and the TV's
// system information.
(() => {
  const app = __APPINFO__;
  const os = __OS_INFO__;
  const port = window.aiostreamsHost;
  const MEDIA = 'luna://com.webos.media';
  const POWER = 'luna://com.webos.service.tvpower/power';
  // The TV refuses a native app its application manager, but starts YouTube for a phone that casts, over DIAL.
  const CAST_YOUTUBE = 'http://127.0.0.1:36866/apps/YouTube';
  const YOUTUBE_FILES = 'data:application/vnd.aiostreams.youtube+json,';
  const REPORT_MS = 500;
  // The pipeline tells the time less often than the page hears it, which moves it on in between,
  // this far at most.
  const LONGEST_GUESS_MS = 2000;
  // The pipeline plays the picture on without the sound it can't decode.
  const AUDIO_UNSUPPORTED = 200;
  // The TV gave the pipeline to another app.
  const TAKEN = 600;
  // The pipeline can wait forever on a trailer it can't start, without an error.
  const TRAILER_START_MS = 15000;

  const emit = aiostreamsBridge.start({
    facts: {
      protocol: 2,
      platform: 'webos',
      tv: true,
      player: { features: ['audio', 'anyFormat', 'miniPlayer'], options: [] },
      renderer: { active: true, choice: false },
      version: app.version,
      systemVersion: os.webos_release,
      get device() {
        return device;
      },
    },
    send: take,
  });
  if (!emit) return;
  const post = (message) => port.postMessage(JSON.stringify(message));

  const replies = new Map();
  const answers = new Map();
  let lastCall = 0;
  port.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'luna-reply')
      replies.get(message.id)?.(message.payload);
    else answers.get(message.type)?.shift()?.(message);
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

  function take(message) {
    if (message.type.startsWith('player-')) return player.take(message);
    switch (message.type) {
      case 'exit':
        player.stop();
        return post(message);
      case 'log':
        return post(message);
      case 'open-youtube':
        return void castYouTube(message.id).then((opened) =>
          emit({ type: 'open-youtube', id: message.id, opened })
        );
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

  async function castYouTube(id) {
    try {
      const { ok, status } = await fetch(CAST_YOUTUBE, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          Origin: 'https://www.youtube.com',
        },
        body: `v=${id}`,
      });
      log(`the YouTube app: the TV answered ${status}`);
      return ok;
    } catch (error) {
      log(`the YouTube app didn't open: ${error}`);
      return false;
    }
  }

  /** An address the pipeline can fetch. */
  async function playable(url) {
    if (!url.startsWith('data:')) return url;
    if (!url.startsWith(YOUTUBE_FILES))
      return (await ask({ type: 'loopback', url })).url;
    const files = JSON.parse(
      decodeURIComponent(url.slice(YOUTUBE_FILES.length))
    );
    const [video, audio] = await Promise.all(files.map(indexed));
    const folder = await ask({
      type: 'loopback',
      files: joined(video, audio),
    });
    if (!folder.url) throw new Error('the app has no address for it');
    return `${folder.url}index.m3u8`;
  }

  // The pipeline never starts YouTube's own HLS, even served whole by the app, but plays an HLS playlist
  // of byte ranges of its MP4 files with picture and sound in one. So the app serves such a playlist, and joins each
  // segment from the two files as it is asked for.

  const pieceOf = (file, [from, to]) => `${file.url}&range=${from}-${to}`;

  /** The file's header, and the segments its `sidx` lists. */
  async function indexed(file) {
    // A server names a trailer's address, and could name this format with any address in it.
    if (!/^https:\/\/[\w.-]+\.googlevideo\.com\//.test(file.url))
      throw new Error("the file isn't on YouTube");
    const read = async (range) => {
      const response = await fetch(pieceOf(file, range));
      if (!response.ok) throw new Error(`YouTube answered ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    };
    const [head, bytes] = await Promise.all([
      read(file.init),
      read(file.index),
    ]);
    const index = viewOf(bytes);
    if (index.byteLength < 32 || index.getUint32(4) !== 0x73696478)
      throw new Error('the file has no index');
    const wide = index.getUint8(8) > 0;
    const scale = index.getUint32(16);
    const count = index.getUint16(wide ? 38 : 30);
    let from = file.index[1] + 1 + index.getUint32(wide ? 32 : 24);
    let time = 0;
    const segments = [];
    for (let i = 0, at = wide ? 40 : 32; i < count; i++, at += 12) {
      const size = index.getUint32(at) & 0x7fffffff;
      const length = index.getUint32(at + 4) / scale;
      segments.push({
        time,
        length,
        url: pieceOf(file, [from, from + size - 1]),
      });
      time += length;
      from += size;
    }
    return { head, segments };
  }

  /** The files of a playlist whose segments each have a segment of picture and the sound that starts within it. */
  function joined(video, audio) {
    const kind = 'video/mp4';
    const last = video.segments.length - 1;
    const segments = video.segments.map(({ time, length, url }, i) => {
      const sound = audio.segments.filter(
        (a) =>
          (i === 0 || a.time >= time) && (i === last || a.time < time + length)
      );
      const parts = [{ url }, ...sound.map((a) => ({ url: a.url, track: 2 }))];
      return { name: `${i}.m4s`, kind, parts, length };
    });
    const longest = Math.max(...segments.map((s) => s.length));
    const playlist = [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      `#EXT-X-TARGETDURATION:${Math.ceil(longest)}`,
      '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXT-X-PLAYLIST-TYPE:VOD',
      '#EXT-X-INDEPENDENT-SEGMENTS',
      '#EXT-X-MAP:URI="head.mp4"',
      ...segments.flatMap((s) => [`#EXTINF:${s.length.toFixed(5)},`, s.name]),
      '#EXT-X-ENDLIST',
      '',
    ];
    return [
      {
        name: 'index.m3u8',
        kind: 'application/vnd.apple.mpegurl',
        text: playlist.join('\n'),
      },
      {
        name: 'head.mp4',
        kind,
        bytes: [...joinedHead(video.head, audio.head)],
      },
      ...segments.map(({ name, kind, parts }) => ({ name, kind, parts })),
    ];
  }

  const viewOf = (bytes) =>
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  function concat(parts) {
    const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  }

  function boxesIn(bytes) {
    const view = viewOf(bytes);
    const boxes = [];
    for (let at = 0; at + 8 <= bytes.length;) {
      const size = view.getUint32(at);
      if (size < 8 || at + size > bytes.length) break;
      const all = bytes.subarray(at, at + size);
      const type = String.fromCharCode(...all.subarray(4, 8));
      boxes.push({ type, all, body: all.subarray(8) });
      at += size;
    }
    return boxes;
  }

  function boxIn(bytes, type) {
    const box = boxesIn(bytes).find((b) => b.type === type);
    if (!box) throw new Error(`the file has no ${type}`);
    return box;
  }

  function boxOf(type, ...parts) {
    const box = concat([new Uint8Array(8), ...parts]);
    viewOf(box).setUint32(0, box.length);
    for (let i = 0; i < 4; i++) box[4 + i] = type.charCodeAt(i);
    return box;
  }

  function withNumber(box, at, number) {
    const changed = box.slice();
    viewOf(changed).setUint32(at, number);
    return changed;
  }

  /** The picture's header with the sound's track as its second. */
  function joinedHead(video, audio) {
    const [picture, sound] = [video, audio].map((h) => boxIn(h, 'moov').body);
    // Version 1 of these two has 64-bit times.
    const scaleOf = (movie) => {
      const { all } = boxIn(movie, 'mvhd');
      return viewOf(all).getUint32(all[8] === 1 ? 28 : 20);
    };
    const second = (header) => {
      const wide = header[8] === 1;
      const numbered = withNumber(header, wide ? 28 : 20, 2);
      if (wide) return numbered;
      // Its length is in the film's units, which are the picture's now.
      const length = viewOf(header).getUint32(28);
      const units = (length * scaleOf(picture)) / scaleOf(sound);
      return withNumber(numbered, 28, Math.round(units));
    };
    const film = boxIn(picture, 'mvhd').all;
    const defaults = (movie) => boxIn(boxIn(movie, 'mvex').body, 'trex').all;
    const track = boxesIn(boxIn(sound, 'trak').body).map((b) =>
      b.type === 'tkhd' ? second(b.all) : b.all
    );
    return concat([
      boxIn(video, 'ftyp').all,
      boxOf(
        'moov',
        withNumber(film, film.length - 4, 3),
        boxIn(picture, 'trak').all,
        boxOf('trak', ...track),
        boxOf('mvex', defaults(picture), withNumber(defaults(sound), 12, 2))
      ),
    ]);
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
    let overdue = 0;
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
      clearTimeout(overdue);
      opening = false;
      if (error) log(`player: ${error}`);
      emit({ type: 'player-ended', reason, error });
    }

    function restarted() {
      clearTimeout(overdue);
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
      const isYouTube = message.url.startsWith(YOUTUBE_FILES);
      if (isYouTube)
        overdue = setTimeout(() => {
          if (load !== loads) return;
          close();
          ended('error', 'the TV did not start it in time');
        }, TRAILER_START_MS);
      let url;
      try {
        url = await playable(message.url);
      } catch (error) {
        if (load === loads) ended('error', String(error));
        return;
      }
      const video = await ask({ type: 'video-window' });
      if (load !== loads) return;
      if (!video.id) return ended('error', 'the TV has no window for video');
      const option = { appId: app.id, windowId: video.id };
      if (message.live || isYouTube)
        option.mediaTransportType = isHls(url) ? 'HLS' : 'URI';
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
      clearTimeout(overdue);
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
})();
