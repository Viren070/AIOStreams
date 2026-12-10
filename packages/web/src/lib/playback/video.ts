import { t } from '@lingui/core/macro';
import type React from 'react';
import { currentHost } from '@/lib/hosts';
import type { VideoFit } from '@/lib/settings';
import {
  embeddedSubtitles,
  readsOwnSubtitles,
  type EmbeddedSubtitles,
} from '@/lib/subtitles/embedded';
import type { FileSubtitle } from '@/lib/subtitles/file-subtitle';
import {
  checkSubtitleFile,
  readSubtitleFile,
  READABLE_SUBTITLE_TYPES,
} from '@/lib/subtitles/files';
import {
  subtitleHeight,
  subtitleLine,
  subtitleScale,
} from '@/lib/subtitles/style';
import { videoSurface, type SubtitleLayer } from '@/lib/subtitles/surface';
import type {
  EngineFactory,
  EngineFile,
  EngineState,
  EngineTrack,
  ServerSubtitle,
} from './engine';
import { ownTrackLabel } from './controller';
import {
  canFullscreen,
  isFullscreen,
  onFullscreenChange,
  toggleDocumentFullscreen,
} from './fullscreen';
import {
  drawSubtitle,
  ownLines,
  ownSubtitleTrack,
  ownTrackLost,
} from './page-subtitles';
import { mediaDurationMs } from './media-duration';
import {
  isRemuxBrowser,
  remuxSourceUrl,
  resolveRemux,
  seekRemux,
  type RemuxInfo,
} from './remux-client';
import { appLog } from '@/lib/hosts/shell/bridge';
import { audioCodes } from './track-picks';

/** A cue would show `{\an8}`-style tags as text. */
const cueText = (text: string) => text.replace(/\{\\[^}]*\}/g, '');

/** HLS through a script, for a browser with no player for it, until the next file. */
async function openHls(
  el: HTMLVideoElement,
  file: EngineFile,
  current: () => boolean,
  failed: (error: string) => void
): Promise<{ destroy(): void } | null> {
  const { default: Hls } = await import('hls.js/light');
  if (!current()) return null;
  if (!Hls.isSupported()) {
    failed(browserCannot());
    return null;
  }
  const hls = new Hls({
    startPosition: file.source.IsInfiniteStream ? -1 : file.startMs / 1000,
  });
  hls.on(Hls.Events.ERROR, (_, data) => {
    if (data.fatal)
      failed(
        t({
          comment: 'Follows "Playback failed:"',
          message: 'the stream stopped loading',
        })
      );
  });
  hls.loadSource(file.url);
  hls.attachMedia(el);
  return hls;
}

/** Null before the video says. */
function bufferedAhead(el: HTMLVideoElement): number | null {
  const { buffered, currentTime } = el;
  for (let i = 0; i < buffered.length; i++)
    if (buffered.start(i) <= currentTime && currentTime <= buffered.end(i))
      return (buffered.end(i) - currentTime) * 1000;
  return buffered.length ? 0 : null;
}

const browserCannot = () =>
  t({
    comment: 'Follows "Playback failed:"',
    message:
      'this browser cannot play this version. Nothing is converted on the server, so try another version, an external player or the desktop app.',
  });

const HLS = 'application/vnd.apple.mpegurl';
const REMUX_SEEK_TIMEOUT_MS = 60_000;

const LINK_TYPES = new Map([
  ['m3u8', HLS],
  ['m3u', HLS],
  ['ts', 'video/mp2t'],
]);

function linkType(url: string): string | undefined {
  const name = url.split(/[?#]/)[0].split('/').pop() ?? '';
  return LINK_TYPES.get(name.slice(name.lastIndexOf('.') + 1).toLowerCase());
}

/** A failed load from another site hides its cause, but a link's type can be asked about. */
function declinesLink(el: HTMLVideoElement, url: string): boolean {
  const type = linkType(url);
  return !!type && !el.canPlayType(type);
}

interface AudioTrack {
  enabled: boolean;
  label: string;
  language: string;
}

interface AudioTrackList extends EventTarget {
  readonly length: number;
  [index: number]: AudioTrack;
}

const audioTracksOf = (video: HTMLVideoElement) =>
  (video as { audioTracks?: AudioTrackList }).audioTracks;

const listed = (list: AudioTrackList) =>
  Array.from({ length: list.length }, (_, i) => list[i]);

interface FileTrack {
  id: string;
  label: string;
  track: TextTrack;
  text: string;
}

function trackElement(
  video: HTMLVideoElement,
  subtitle: ServerSubtitle
): HTMLTrackElement {
  const track = document.createElement('track');
  track.kind = 'subtitles';
  track.src = subtitle.url;
  track.label = subtitle.label;
  if (subtitle.lang) track.srclang = subtitle.lang;
  video.append(track);
  return track;
}

/**
 * The page's own `<video>`. Styled scripts and a file's own pictures draw in
 * layers over it; text shows as its text tracks.
 */
export function videoEngine(
  video: React.RefObject<HTMLVideoElement | null>
): EngineFactory {
  return (emit) => {
    let file: EngineFile | null = null;
    let subtitles: ServerSubtitle[] = [];
    let elements: HTMLTrackElement[] = [];
    let files: FileTrack[] = [];
    let delayMs = 0;
    let height = subtitleHeight();
    let sizeScale = subtitleScale();
    let fit: VideoFit | undefined;
    let line = subtitleLine();
    let layer: SubtitleLayer | null = null;
    let assFailed = false;
    let embedded: EmbeddedSubtitles | null = null;
    let ownTracks: FileSubtitle[] = [];
    // The one shown as text goes through this track; a video's text tracks can't be removed.
    let ownText: { el: HTMLVideoElement; track: TextTrack } | null = null;
    let stopOwnText = () => {};
    let detach = () => {};
    let hls: { destroy(): void } | null = null;
    let remux:
      | (RemuxInfo & {
          mediaStart?: number;
          pendingTarget?: number;
        })
      | null = null;
    let requests: AbortController | null = null;
    let queuedSeek: number | null = null;
    let queuedAudio: number | undefined;
    let seeking = false;
    let seekVersion = 0;
    let seekRequest: AbortController | null = null;
    let seekTimer: ReturnType<typeof setTimeout> | undefined;
    let playbackPaused = false;
    let reloadingRemux = false;
    let seekFrame: HTMLCanvasElement | null = null;
    const clearSeekFrame = () => {
      seekFrame?.remove();
      seekFrame = null;
    };
    const finishRemuxSeek = () => {
      clearTimeout(seekTimer);
      seekTimer = undefined;
      seekRequest = null;
      reloadingRemux = false;
      clearSeekFrame();
      set({ remuxSeeking: false });
    };
    const holdSeekFrame = (el: HTMLVideoElement) => {
      if (seekFrame || !el.parentElement || !el.videoWidth || !el.videoHeight)
        return;
      try {
        const frame = document.createElement('canvas');
        frame.width = el.videoWidth;
        frame.height = el.videoHeight;
        const context = frame.getContext('2d');
        if (!context) return;
        context.drawImage(el, 0, 0);
        Object.assign(frame.style, {
          position: 'absolute',
          inset: '0',
          width: '100%',
          height: '100%',
          objectFit: getComputedStyle(el).objectFit,
          pointerEvents: 'none',
        });
        el.after(frame);
        seekFrame = frame;
      } catch (error) {
        appLog(
          'warn',
          `player: could not preserve seek frame: ${String(error)}`
        );
      }
    };
    const dropHls = () => {
      hls?.destroy();
      hls = null;
    };
    // A text track's cues load late, so each one remembers the shift it has.
    const shifted = new WeakMap<TextTrack, number>();
    const cueTimes = new WeakMap<
      TextTrackCue,
      { start: number; end: number }
    >();
    const effectiveDelay = () =>
      delayMs +
      (remux?.mediaStart === undefined
        ? 0
        : (remux.mediaStart - remux.startOffset) * 1000);
    // Browsers disagree on where a cue the file leaves unplaced goes.
    const placed = new WeakSet<VTTCue>();

    const textTracks = () => [
      ...elements.map((e) => e.track),
      ...files.map((f) => f.track),
      ...(ownText ? [ownText.track] : []),
    ];
    const shiftCue = (cue: TextTrackCue, previous: number, shift: number) => {
      let original = cueTimes.get(cue);
      if (!original) {
        original = {
          start: cue.startTime - previous,
          end: cue.endTime - previous,
        };
        cueTimes.set(cue, original);
      }
      const end = Math.max(0, original.end + shift);
      const start = Math.min(end, Math.max(0, original.start + shift));
      if (end > cue.endTime) cue.endTime = end;
      cue.startTime = start;
      cue.endTime = end;
    };
    const shiftCues = (force = false) => {
      const delay = effectiveDelay();
      for (const track of textTracks()) {
        const cues = track.cues;
        if (!cues?.length) continue;
        if (!force && shifted.get(track) === delay) continue;
        const previous = (shifted.get(track) ?? 0) / 1000;
        for (const cue of Array.from(cues))
          shiftCue(cue, previous, delay / 1000);
        shifted.set(track, delay);
      }
    };
    const placeCue = (vtt: VTTCue) => {
      if (vtt.line !== 'auto' && !placed.has(vtt)) return;
      placed.add(vtt);
      vtt.snapToLines = false;
      vtt.line = line;
      vtt.lineAlign = 'end';
    };
    const placeCues = () => {
      for (const track of textTracks())
        for (const cue of Array.from(track.cues ?? [])) placeCue(cue as VTTCue);
    };
    const hideOwnText = () => {
      stopOwnText();
      stopOwnText = () => {};
      const track = ownText?.track;
      if (!track) return;
      // A disabled track has no cues to remove.
      track.mode = 'hidden';
      for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue);
      track.mode = 'disabled';
      shifted.delete(track);
    };
    const showOwnText = (
      el: HTMLVideoElement,
      reading: EmbeddedSubtitles,
      number: number
    ) => {
      if (ownText?.el !== el)
        ownText = { el, track: el.addTextTrack('subtitles') };
      const { track } = ownText;
      const stop = reading.read(number, {
        events(events) {
          for (const event of events) {
            const text = cueText(event.text);
            if (!text) continue;
            const start = event.startMs / 1000;
            const end = event.endMs / 1000;
            const cue = new VTTCue(start, end, text);
            cueTimes.set(cue, { start, end });
            shiftCue(cue, 0, effectiveDelay() / 1000);
            track.addCue(cue);
            placeCue(cue);
          }
          shifted.set(track, effectiveDelay());
        },
        lost: ownTrackLost,
      });
      if (!stop) return false;
      stopOwnText = stop;
      track.mode = 'showing';
      return true;
    };
    const listTracks = () => {
      const audio = video.current && audioTracksOf(video.current);
      const audioTracks = audio ? listed(audio) : [];
      const tracks: EngineTrack[] = [
        ...(remux?.audioTracks
          ? remux.audioTracks.map((track, i) => ({
              id: String(track.index),
              type: 'audio' as const,
              label: ownTrackLabel(
                track.title ?? '',
                track.language ?? '',
                i + 1
              ),
              lang: track.language ?? undefined,
              title: track.title ?? undefined,
              codec: track.codec ?? undefined,
            }))
          : audioTracks.map((t, i) => ({
              id: String(i),
              type: 'audio' as const,
              label: ownTrackLabel(t.label, t.language, i + 1),
              lang: t.language,
              title: t.label,
            }))),
        ...ownTracks.map(ownSubtitleTrack),
        ...files.map(({ id, label }) => ({
          id,
          type: 'subtitle' as const,
          label,
          external: true,
        })),
      ];
      emit({ type: 'tracks', tracks });
      const on = audioTracks.findIndex((t) => t.enabled);
      set({
        audio: remux?.audioTracks
          ? remux.audioIndex == null
            ? null
            : String(remux.audioIndex)
          : on < 0
            ? null
            : String(on),
      });
    };
    const onTrackLoad = () => {
      placeCues();
      shiftCues(true);
    };
    const setSubtitle = (id: string | null) => {
      const at = subtitles.findIndex((s) => s.id === id);
      layer?.destroy();
      layer = null;
      hideOwnText();
      const el = video.current;
      const picked = drawSubtitle(
        id,
        { own: ownTracks, embedded, server: subtitles },
        el && videoSurface(el),
        { delayMs: effectiveDelay(), height, scale: sizeScale },
        {
          assFailed,
          onAssFail() {
            assFailed = true;
            setSubtitle(id);
          },
        }
      );
      layer = picked.layer;
      const own = picked.own;
      if (!picked.drawn && el && own && embedded && own.kind !== 'pgs')
        showOwnText(el, embedded, own.number);
      const shown = layer ? undefined : elements[at];
      if (shown && shown.readyState >= HTMLTrackElement.LOADED) {
        const fresh = shown.cloneNode() as HTMLTrackElement;
        fresh.addEventListener('load', onTrackLoad);
        shown.removeEventListener('load', onTrackLoad);
        shown.replaceWith(fresh);
        elements[at] = fresh;
      }
      elements.forEach((e, i) => {
        e.track.mode =
          !layer && subtitles[i]?.id === id ? 'showing' : 'disabled';
      });
      for (const f of files)
        f.track.mode = f.id === id ? 'showing' : 'disabled';
      shiftCues();
      set({ subtitle: id });
    };
    const set = (state: EngineState) => emit({ type: 'state', state });
    const removeElements = () => {
      for (const e of elements) e.remove();
      elements = [];
      layer?.destroy();
      layer = null;
      hideOwnText();
      embedded?.close();
      embedded = null;
      ownTracks = [];
    };

    const restartRemux = async () => {
      if (seeking || !file || !remux || !requests) return;
      seeking = true;
      const version = ++seekVersion;
      const currentFile = file;
      seekRequest?.abort();
      clearTimeout(seekTimer);
      seekRequest = new AbortController();
      const signal = seekRequest.signal;
      seekTimer = setTimeout(() => {
        if (seekVersion !== version || file !== currentFile) return;
        seekRequest?.abort();
        seekVersion++;
        seeking = false;
        queuedSeek = null;
        queuedAudio = undefined;
        finishRemuxSeek();
        set({ waiting: false });
        appLog('warn', 'player: remux seek timed out');
        emit({ type: 'failed', error: browserCannot() });
      }, REMUX_SEEK_TIMEOUT_MS);
      try {
        while (queuedSeek !== null && remux && file === currentFile) {
          const target = queuedSeek;
          queuedSeek = null;
          const audioIndex = queuedAudio;
          const el = video.current;
          if (!el) return;
          holdSeekFrame(el);
          reloadingRemux = true;
          set({ waiting: true, remuxSeeking: true });
          let result: Awaited<ReturnType<typeof seekRemux>>;
          try {
            result = await seekRemux(
              remux.playlistUrl,
              target,
              signal,
              audioIndex
            );
          } catch (error) {
            if (queuedSeek !== null && !signal.aborted && file === currentFile)
              continue;
            throw error;
          }
          if (file !== currentFile || signal.aborted || !remux) return;
          if (audioIndex !== undefined) remux.audioIndex = audioIndex;
          if (queuedSeek !== null) continue;
          queuedAudio = undefined;
          remux.playlistUrl = result.playlistUrl;
          remux.startOffset = result.startOffset;
          remux.mediaStart = undefined;
          remux.pendingTarget = target;
          const paused = playbackPaused;
          el.autoplay = !paused;
          el.src = result.playlistUrl;
          el.load();
          if (!paused) {
            void el.play().catch((error: unknown) => {
              if (
                signal.aborted ||
                file !== currentFile ||
                seekVersion !== version ||
                playbackPaused ||
                el.src !== result.playlistUrl
              )
                return;
              finishRemuxSeek();
              appLog(
                'warn',
                `player: remux playback could not resume: ${String(error)}`
              );
              emit({ type: 'failed', error: browserCannot() });
            });
          }
        }
      } catch (error) {
        if (!signal.aborted && file === currentFile) {
          finishRemuxSeek();
          appLog('warn', `player: remux seek failed: ${String(error)}`);
          emit({ type: 'failed', error: browserCannot() });
        }
      } finally {
        if (seekVersion === version) seeking = false;
      }
    };

    return {
      get picksTracks() {
        return !!remux?.audioTracks;
      },
      load(next) {
        const el = video.current;
        if (!el) return;
        requests?.abort();
        seekRequest?.abort();
        clearTimeout(seekTimer);
        seekTimer = undefined;
        seekRequest = null;
        requests = new AbortController();
        const signal = requests.signal;
        seekVersion++;
        seeking = false;
        clearSeekFrame();
        playbackPaused = !!next.paused;
        reloadingRemux = false;
        queuedSeek = null;
        queuedAudio = undefined;
        remux = null;
        set({
          instantBufferedSeek: false,
          remuxSeeking: false,
          subtitleReadyByEngine: false,
        });
        emit({ type: 'position', seekable: null });
        detach();
        dropHls();
        removeElements();
        file = next;
        subtitles = next.subtitles;
        delayMs = next.subtitleDelayMs;
        elements = subtitles.map((s) => trackElement(el, s));
        if (next.volume) {
          el.volume = Math.min(1, next.volume.volume);
          el.muted = next.volume.muted;
        }
        const openEmbedded = () => {
          if (embedded) return;
          const opened = embeddedSubtitles(
            remuxSourceUrl(next.url),
            next.headers,
            currentHost().fetchFile
          );
          embedded = opened;
          void opened.subtitles.then((found) => {
            if (embedded !== opened) return;
            ownTracks = found;
            if (ownTracks.length) listTracks();
          });
        };
        const resolvingRemux =
          isRemuxBrowser(navigator.userAgent) &&
          !(linkType(next.url) === HLS && !el.canPlayType(HLS));
        if (readsOwnSubtitles(next.source) && !resolvingRemux) openEmbedded();
        let loadedSent = false;
        const loaded = () => {
          if (loadedSent) return;
          const reading = embedded;
          if (!reading) {
            loadedSent = true;
            return emit({ type: 'loaded' });
          }
          void reading.listed().then(() => {
            if (embedded === reading && !loadedSent) {
              loadedSent = true;
              emit({ type: 'loaded' });
            }
          });
        };
        // Each read is a new snapshot, whose ranges may have merged since the last.
        const timeRanges = (ranges: TimeRanges) => {
          return Array.from({ length: ranges.length }, (_, i) => ({
            startMs: ranges.start(i) * 1000,
            endMs: ranges.end(i) * 1000,
          }));
        };
        const fullTimeline = () =>
          remux && remux.duration !== null && remux.duration > 0 ? remux : null;
        const updateOrigin = () => {
          const current = fullTimeline();
          if (
            current &&
            current.mediaStart === undefined &&
            el.seekable.length
          ) {
            current.mediaStart = el.seekable.start(0);
            shiftCues();
            layer?.setDelay(effectiveDelay());
          }
          return current;
        };
        const applyPendingSeek = () => {
          const current = updateOrigin();
          if (
            !current ||
            current.pendingTarget === undefined ||
            current.mediaStart === undefined
          )
            return;
          const target =
            current.mediaStart + current.pendingTarget - current.startOffset;
          for (let i = 0; i < el.seekable.length; i++) {
            if (
              target >= el.seekable.start(i) &&
              target <= el.seekable.end(i)
            ) {
              el.currentTime = target;
              current.pendingTarget = undefined;
              break;
            }
          }
        };
        const position = (includeTime = false) => {
          const current = updateOrigin();
          if (seeking || (current && current.mediaStart === undefined)) return;
          const delta = current ? current.startOffset - current.mediaStart! : 0;
          emit({
            type: 'position',
            ...(includeTime && {
              positionMs: Math.max(0, (el.currentTime + delta) * 1000),
            }),
            buffered: timeRanges(el.buffered).map((range) => ({
              startMs: Math.max(0, range.startMs + delta * 1000),
              endMs: Math.max(0, range.endMs + delta * 1000),
            })),
            seekable: current
              ? null
              : el.duration === Infinity
                ? timeRanges(el.seekable)
                : null,
          });
        };
        const handlers: Record<string, () => void> = {
          loadedmetadata: () => {
            if (next.startMs && !fullTimeline())
              el.currentTime = next.startMs / 1000;
            set({
              durationMs: mediaDurationMs(
                fullTimeline()?.duration ?? el.duration
              ),
            });
            applyPendingSeek();
            position();
            listTracks();
            loaded();
          },
          durationchange: () => {
            set({
              durationMs: mediaDurationMs(
                fullTimeline()?.duration ?? el.duration
              ),
            });
            applyPendingSeek();
            position();
          },
          playing: () => {
            embedded?.setPlaying(true);
            if (!seeking && remux?.pendingTarget === undefined && !el.seeking) {
              if (reloadingRemux) finishRemuxSeek();
            }
            set({
              started: true,
              paused: false,
              waiting: reloadingRemux,
            });
          },
          seeked: () => {
            if (
              reloadingRemux &&
              !seeking &&
              remux?.pendingTarget === undefined
            ) {
              finishRemuxSeek();
              set({ waiting: false });
            }
          },
          loadeddata: () => {
            if (
              reloadingRemux &&
              !seeking &&
              playbackPaused &&
              remux?.pendingTarget === undefined &&
              !el.seeking
            ) {
              finishRemuxSeek();
              set({ waiting: false });
            }
          },
          pause: () => {
            if (reloadingRemux) return;
            playbackPaused = true;
            set({ paused: true });
          },
          play: () => {
            if (reloadingRemux && playbackPaused) {
              el.pause();
              return;
            }
            playbackPaused = false;
            set({ paused: false });
          },
          waiting: () => set({ waiting: true }),
          canplay: () => {
            if (!reloadingRemux) set({ waiting: false });
          },
          timeupdate: () => {
            if (seeking) return;
            const current = updateOrigin();
            const offset =
              current?.mediaStart === undefined
                ? 0
                : current.startOffset - current.mediaStart;
            embedded?.setPosition(
              (el.currentTime + offset) * 1000,
              bufferedAhead(el)
            );
            applyPendingSeek();
            position(true);
          },
          progress: () => {
            applyPendingSeek();
            position();
          },
          volumechange: () => set({ volume: el.volume, muted: el.muted }),
          ratechange: () => set({ rate: el.playbackRate }),
          ended: () => emit({ type: 'ended' }),
          error: () => {
            if (reloadingRemux) {
              seekRequest?.abort();
              seekVersion++;
              seeking = false;
              queuedSeek = null;
              finishRemuxSeek();
            }
            // A file the browser can't read may still play as the server converts it.
            const current = updateOrigin();
            const offset =
              current?.mediaStart === undefined
                ? 0
                : current.startOffset - current.mediaStart;
            if (
              !next.source.IsInfiniteStream &&
              el.error?.code !== MediaError.MEDIA_ERR_NETWORK
            )
              return emit({
                type: 'unplayable',
                reason: browserCannot(),
                positionMs: el.currentTime
                  ? Math.max(0, (el.currentTime + offset) * 1000)
                  : undefined,
              });
            emit({
              type: 'failed',
              error: browserCannot(),
              unsupported: declinesLink(el, next.url),
            });
          },
        };
        for (const [event, handler] of Object.entries(handlers))
          el.addEventListener(event, handler);
        const audio = audioTracksOf(el);
        const audioEvents = ['addtrack', 'removetrack', 'change'];
        for (const event of audioEvents)
          audio?.addEventListener(event, listTracks);
        for (const e of elements) e.addEventListener('load', onTrackLoad);
        const onFullscreen = () => set({ fullscreen: isFullscreen() });
        const stopFullscreen = onFullscreenChange(onFullscreen);
        detach = () => {
          for (const [event, handler] of Object.entries(handlers))
            el.removeEventListener(event, handler);
          for (const event of audioEvents)
            audio?.removeEventListener(event, listTracks);
          for (const e of elements) e.removeEventListener('load', onTrackLoad);
          stopFullscreen();
        };
        onFullscreen();
        el.autoplay = !next.paused;
        if (next.paused) set({ paused: true });
        if (linkType(next.url) === HLS && !el.canPlayType(HLS))
          void openHls(
            el,
            next,
            () => file === next,
            // One that never loaded, as from a site without CORS, is the link's fault.
            (error) =>
              emit({ type: 'failed', error, unsupported: !el.readyState })
          ).then((opened) => {
            if (file === next) hls = opened;
            else opened?.destroy();
          });
        else {
          if (resolvingRemux) {
            void (
              next.remux
                ? Promise.resolve(next.remux)
                : resolveRemux(
                    next.url,
                    signal,
                    audioCodes(next.prefs, next.source),
                    next.startMs
                  )
            ).then(
              (info) => {
                if (file !== next || signal.aborted) return;
                if (info) {
                  if (!next.source.IsInfiniteStream) openEmbedded();
                  const sourceDuration = next.source.RunTimeTicks
                    ? next.source.RunTimeTicks / 10_000_000
                    : 0;
                  remux = {
                    ...info,
                    duration:
                      info.duration ??
                      (sourceDuration > 0 && Number.isFinite(sourceDuration)
                        ? sourceDuration
                        : null),
                  };
                  listTracks();
                  set({ instantBufferedSeek: true });
                  if (
                    next.startMs &&
                    remux.duration &&
                    next.startMs / 1000 < remux.duration
                  ) {
                    if (remux.requestedStart === next.startMs / 1000) {
                      remux.pendingTarget = remux.requestedStart;
                    } else {
                      queuedSeek = next.startMs / 1000;
                      void restartRemux();
                      return;
                    }
                  }
                  el.src = info.playlistUrl;
                } else {
                  if (readsOwnSubtitles(next.source)) openEmbedded();
                  el.src = remuxSourceUrl(next.url);
                }
              },
              (error: unknown) => {
                if (file !== next || signal.aborted) return;
                appLog('warn', `player: remux lookup failed: ${String(error)}`);
                if (readsOwnSubtitles(next.source)) openEmbedded();
                el.src = remuxSourceUrl(next.url);
              }
            );
          } else el.src = next.url;
        }
      },
      // Browsers keep a closed player in their media controls until its video drops the stream.
      close() {
        requests?.abort();
        seekRequest?.abort();
        clearTimeout(seekTimer);
        seekTimer = undefined;
        seekRequest = null;
        requests = null;
        seekVersion++;
        seeking = false;
        reloadingRemux = false;
        clearSeekFrame();
        queuedSeek = null;
        queuedAudio = undefined;
        remux = null;
        detach();
        detach = () => {};
        dropHls();
        removeElements();
        file = null;
        const el = video.current;
        if (!el) return;
        el.pause();
        el.removeAttribute('src');
        el.load();
      },
      setPaused(paused) {
        const el = video.current;
        if (!el) return;
        playbackPaused = paused;
        el.autoplay = !paused;
        if (reloadingRemux) {
          set({ paused });
          if (paused) el.pause();
          else if (!seeking) void el.play().catch(() => {});
          return;
        }
        if (paused) el.pause();
        else void el.play().catch(() => {});
      },
      seek(ms) {
        const el = video.current;
        if (!el) return;
        if (remux?.duration) {
          const target = ms / 1000;
          if (remux.mediaStart !== undefined && !seeking && !reloadingRemux) {
            const local = remux.mediaStart + target - remux.startOffset;
            for (const ranges of [el.buffered, el.seekable]) {
              for (let i = 0; i < ranges.length; i++) {
                if (local >= ranges.start(i) && local <= ranges.end(i)) {
                  el.currentTime = local;
                  return;
                }
              }
            }
          }
          queuedSeek = Math.max(0, Math.min(target, remux.duration - 0.001));
          void restartRemux();
        } else {
          el.currentTime = ms / 1000;
        }
      },
      setVolume(volume, muted) {
        const el = video.current;
        if (!el) return;
        el.volume = Math.min(1, volume);
        el.muted = muted;
      },
      setRate(rate) {
        if (video.current) {
          video.current.defaultPlaybackRate = rate;
          video.current.playbackRate = rate;
        }
      },
      setAudio(id) {
        if (remux?.audioTracks) {
          const index = Number(id);
          if (
            !Number.isSafeInteger(index) ||
            !remux.audioTracks.some((track) => track.index === index) ||
            (remux.audioIndex === index && queuedAudio === undefined)
          )
            return;
          const el = video.current;
          if (!el) return;
          const position =
            remux.pendingTarget ??
            (remux.mediaStart === undefined
              ? remux.startOffset
              : el.currentTime + remux.startOffset - remux.mediaStart);
          queuedAudio = index;
          queuedSeek = Math.max(
            0,
            remux.duration
              ? Math.min(position, remux.duration - 0.001)
              : position
          );
          set({ audio: id });
          void restartRemux();
          return;
        }
        const audio = video.current && audioTracksOf(video.current);
        if (!audio) return;
        listed(audio).forEach((t, i) => (t.enabled = String(i) === id));
        set({ audio: id });
      },
      setSubtitle,
      setSubtitles(next) {
        const el = video.current;
        if (!file || !el) return;
        for (const s of next.slice(subtitles.length)) {
          const track = trackElement(el, s);
          track.addEventListener('load', onTrackLoad);
          elements.push(track);
        }
        subtitles = next;
      },
      setSubtitleDelay(ms) {
        delayMs = ms;
        shiftCues();
        layer?.setDelay(effectiveDelay());
      },
      setStyle({ subtitleStyle, fit: nextFit, height: next }) {
        height = next;
        sizeScale = subtitleScale(subtitleStyle);
        line = subtitleLine(subtitleStyle, next);
        placeCues();
        layer?.setHeight(next);
        layer?.setScale(sizeScale);
        if (nextFit !== fit) layer?.place();
        fit = nextFit;
      },
      toggleFullscreen: canFullscreen() ? toggleDocumentFullscreen : undefined,
      ...(document.pictureInPictureEnabled && {
        togglePictureInPicture() {
          const el = video.current;
          if (!el) return;
          if (document.pictureInPictureElement === el)
            void document.exitPictureInPicture().catch(() => {});
          else void el.requestPictureInPicture().catch(() => {});
        },
      }),
      ownText: (id) => files.find((f) => f.id === id)?.text ?? null,
      ...ownLines(() => embedded),
      subtitleFiles: {
        types: READABLE_SUBTITLE_TYPES,
        add: async (added) => {
          checkSubtitleFile(added, READABLE_SUBTITLE_TYPES);
          const { text, cues } = await readSubtitleFile(added);
          const el = video.current;
          if (!el) return;
          const track = el.addTextTrack('subtitles', added.name);
          track.mode = 'hidden';
          for (const cue of cues)
            track.addCue(
              new VTTCue(cue.startMs / 1000, cue.endMs / 1000, cue.text)
            );
          const id = `file:${files.length}`;
          files = [...files, { id, label: added.name, track, text }];
          listTracks();
          placeCues();
          setSubtitle(id);
        },
      },
      fits: true,
    };
  };
}
