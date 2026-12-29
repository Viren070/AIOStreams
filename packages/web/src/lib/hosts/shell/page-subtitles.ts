import type { SubtitleStyle } from '@/lib/settings';
import {
  embeddedSubtitles,
  readsOwnSubtitles,
  type EmbeddedSubtitles,
} from '@/lib/subtitles/embedded';
import type { FileSubtitle } from '@/lib/subtitles/file-subtitle';
import { subtitleHeight, subtitleScale } from '@/lib/subtitles/style';
import type { SubtitleLayer } from '@/lib/subtitles/surface';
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
import { appPicture } from './picture';

/**
 * For an app's player that draws no subtitles: the page draws them over its picture from the file's own tracks, or
 * from the lines the player hands over for its tracks where the page can't read the file.
 */
export const withPageSubtitles =
  (player: EngineFactory): EngineFactory =>
  (emit, opts) => {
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

    const picture = appPicture();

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

    const inner = player((event: EngineEvent) => {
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

    const onShell = (m: ShellMessage) => {
      if (m.type !== 'player-state') return;
      picture.follow(m);
      if (m.positionMs === undefined) return;
      embedded?.setPosition(m.positionMs, null);
      embedded?.setPlaying(picture.isMoving());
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
        layer = textLayer(picture.surface, start(), failed, (feed) =>
          shell.subscribe((m) => {
            if (m.type !== 'player-subtitle-text' || !m.text) return;
            const at = picture.positionMs();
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
        picture.surface,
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
        picture.start(next.startMs);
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
