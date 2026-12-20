import type { SubtitleStyle } from '@/lib/settings';
import {
  embeddedSubtitles,
  readsOwnSubtitles,
  type EmbeddedSubtitles,
} from '@/lib/subtitles/embedded';
import type { FileSubtitle } from '@/lib/subtitles/file-subtitle';
import { subtitleHeight, subtitleScale } from '@/lib/subtitles/style';
import type {
  PictureSurface,
  SubtitleLayer,
  VideoClock,
} from '@/lib/subtitles/surface';
import {
  drawSubtitle,
  ownLines,
  ownSubtitleTrack,
  textLayer,
} from '@/lib/playback/page-subtitles';
import type {
  EngineEvent,
  EngineFactory,
  EngineFile,
  EngineTrack,
  ServerSubtitle,
} from '@/lib/playback/engine';
import { appBridge, appLog, type ShellMessage } from './bridge';
import { appEngine } from './player';

/**
 * The TV apps' player, which draws no subtitles: the page draws them over its picture from the file's own tracks,
 * or from the lines the player hands over for its tracks where the page can't read the file.
 */
export const tvAppEngine: EngineFactory = (emit, opts) => {
  const shell = appBridge()!;
  let file: EngineFile | null = null;
  let subtitles: ServerSubtitle[] = [];
  let embedded: EmbeddedSubtitles | null = null;
  let ownTracks: FileSubtitle[] = [];
  let playerTracks: EngineTrack[] = [];
  // Tracks whose reads failed for good.
  const lost = new Set<string>();
  let layer: SubtitleLayer | null = null;
  let assFailed = false;
  let picked: string | null = null;
  let delayMs = 0;
  let style: SubtitleStyle | undefined;
  let liftHeight = subtitleHeight();
  let sizeScale = subtitleScale();
  let unsubscribe = () => {};

  const moving = { paused: true, waiting: false, speed: 1 };
  let clock: VideoClock = { positionMs: 0, rate: 0 };
  let clockAt = performance.now();
  const clocks = new Set<(clock: VideoClock) => void>();
  const moves = new Set<() => void>();

  const pickedFromPlayer = () =>
    playerTracks.some((t) => t.type === 'subtitle' && t.id === picked);

  const listTracks = () =>
    emit({
      type: 'tracks',
      tracks: [
        ...playerTracks.filter((t) => t.type === 'audio'),
        ...(ownTracks.length
          ? ownTracks.map(ownSubtitleTrack)
          : playerTracks.filter((t) => t.type === 'subtitle')),
      ],
    });

  const inner = appEngine((event: EngineEvent) => {
    if (event.type === 'tracks') {
      playerTracks = event.tracks;
      return listTracks();
    }
    if (event.type === 'loaded') {
      const loading = file;
      void (embedded?.listed() ?? Promise.resolve()).then(() => {
        if (file !== loading) return;
        listTracks();
        emit(event);
      });
      return;
    }
    // The page's pick is the one shown, unless it's one of the player's.
    if (
      event.type === 'state' &&
      'subtitle' in event.state &&
      !pickedFromPlayer()
    ) {
      const state = { ...event.state };
      delete state.subtitle;
      return emit({ type: 'state', state });
    }
    emit(event);
  }, opts);

  const tell = () => {
    clockAt = performance.now();
    clocks.forEach((changed) => changed(clock));
  };

  const onShell = (m: ShellMessage) => {
    if (m.type !== 'player-state') return;
    if (m.paused !== undefined) moving.paused = m.paused;
    if (m.buffering !== undefined || m.seeking !== undefined)
      moving.waiting = !!m.buffering || !!m.seeking;
    if (m.speed !== undefined) moving.speed = m.speed;
    const resized = m.videoWidth !== undefined && m.videoWidth !== clock.width;
    clock = {
      // A state without a position leaves the clock running on.
      positionMs:
        m.positionMs ??
        clock.positionMs + (performance.now() - clockAt) * clock.rate,
      rate: moving.paused || moving.waiting ? 0 : moving.speed,
      width: m.videoWidth ?? clock.width,
      height: m.videoHeight ?? clock.height,
      frameRate: m.frameRate ?? clock.frameRate,
    };
    if (m.positionMs !== undefined) {
      embedded?.setPosition(m.positionMs, null);
      embedded?.setPlaying(clock.rate > 0);
    }
    tell();
    if (resized) moves.forEach((moved) => moved());
  };

  // The player letterboxes its picture in the whole window, under the page.
  const surface: PictureSurface = {
    box() {
      const { innerWidth: w, innerHeight: h } = window;
      if (!clock.width || !clock.height)
        return { x: 0, y: 0, width: w, height: h };
      const scale = Math.min(w / clock.width, h / clock.height);
      const width = clock.width * scale;
      const height = clock.height * scale;
      return { x: (w - width) / 2, y: (h - height) / 2, width, height };
    },
    zIndex: () => 'auto',
    insert: (canvas) => document.body.prepend(canvas),
    frames(shown) {
      let frame = 0;
      const tick = () => {
        const ms =
          clock.positionMs + (performance.now() - clockAt) * clock.rate;
        const { width, height } = clock.width ? clock : surface.box();
        shown({ mediaTime: ms / 1000, width: width ?? 0, height: height ?? 0 });
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    },
    clock(changed) {
      clocks.add(changed);
      changed(clock);
      return () => clocks.delete(changed);
    },
    watch(moved) {
      moves.add(moved);
      window.addEventListener('resize', moved);
      return () => {
        moves.delete(moved);
        window.removeEventListener('resize', moved);
      };
    },
  };

  const start = () => ({
    delayMs,
    height: liftHeight,
    scale: sizeScale,
    style,
  });
  const failed = (error: unknown) => {
    appLog('warn', `subtitles: libass could not start: ${String(error)}`);
    assFailed = true;
    setSubtitle(picked);
  };

  const setSubtitle = (id: string | null) => {
    picked = id;
    layer?.destroy();
    layer = null;
    if (pickedFromPlayer()) {
      inner.setSubtitle(id);
      layer = textLayer(surface, start(), failed, (feed) =>
        shell.subscribe((m) => {
          if (m.type !== 'player-subtitle-text' || !m.text) return;
          const at =
            clock.positionMs + (performance.now() - clockAt) * clock.rate;
          feed([{ startMs: at, endMs: at + m.durationMs, text: m.text }]);
        })
      );
      return;
    }
    inner.setSubtitle(null);
    emit({ type: 'state', state: { subtitle: id } });
    const reading = id && lost.has(id) ? null : embedded;
    layer = drawSubtitle(
      id,
      { own: ownTracks, embedded: reading, server: subtitles },
      surface,
      start(),
      {
        assFailed,
        onAssFail() {
          assFailed = true;
          setSubtitle(id);
        },
        onLost() {
          lost.add(id!);
          setSubtitle(id);
        },
      }
    ).layer;
  };

  const stop = () => {
    unsubscribe();
    unsubscribe = () => {};
    layer?.destroy();
    layer = null;
    embedded?.close();
    embedded = null;
  };

  return {
    ...inner,
    load(next) {
      stop();
      file = next;
      subtitles = next.subtitles;
      delayMs = next.subtitleDelayMs;
      picked = null;
      ownTracks = [];
      playerTracks = [];
      lost.clear();
      clock = { positionMs: next.startMs, rate: 0 };
      clockAt = performance.now();
      if (readsOwnSubtitles(next.source)) {
        const opened = embeddedSubtitles(next.url, next.headers);
        embedded = opened;
        void opened.subtitles.then((found) => {
          if (embedded !== opened) return;
          ownTracks = found;
          listTracks();
        });
      }
      unsubscribe = shell.subscribe(onShell);
      shell.send({ type: 'player-set', pageSubtitles: !!embedded });
      inner.load(next);
    },
    close() {
      stop();
      inner.close();
    },
    setSubtitle,
    setSubtitles(next) {
      subtitles = next;
      inner.setSubtitles(next);
    },
    setSubtitleDelay(ms) {
      delayMs = ms;
      layer?.setDelay(ms);
    },
    setStyle(next) {
      inner.setStyle?.(next);
      style = next.subtitleStyle;
      liftHeight = next.height;
      sizeScale = subtitleScale(next.subtitleStyle);
      layer?.setHeight(liftHeight);
      layer?.setScale(sizeScale);
      if (style) layer?.setStyle?.(style);
    },
    ...ownLines(() => embedded),
    ownText: undefined,
    subtitleFiles: undefined,
    picksTracks: false,
  };
};
