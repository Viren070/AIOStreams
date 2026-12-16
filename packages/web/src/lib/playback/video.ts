import { t } from '@lingui/core/macro';
import type React from 'react';
import { currentHost } from '@/lib/hosts';
import { appLog } from '@/lib/hosts/shell/bridge';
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
    if (data.fatal) failed(stoppedLoading());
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

const stoppedLoading = () =>
  t({
    comment: 'Follows "Playback failed:"',
    message: 'the stream stopped loading',
  });

/** How long a file may take to start before the page gives up on it. */
const STALL_MS = 30_000;

const HLS = 'application/vnd.apple.mpegurl';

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
    // React empties the ref before a page that leaves closes its player.
    let element: HTMLVideoElement | null = null;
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
    const dropHls = () => {
      hls?.destroy();
      hls = null;
    };
    // A browser can wait on a file that never starts, without failing it.
    let stall: ReturnType<typeof setTimeout> | null = null;
    let started = false;
    const dropStall = () => {
      if (stall) clearTimeout(stall);
      stall = null;
    };
    const armStall = () => {
      // A live stream recovers its own start; one loaded paused arms on play.
      if (stall || started || file?.source.IsInfiniteStream) return;
      stall = setTimeout(() => {
        stall = null;
        emit({
          type: 'failed',
          error: stoppedLoading(),
          // One that never loaded, as from a site without CORS, is the link's fault.
          unsupported: !video.current?.readyState,
        });
      }, STALL_MS);
    };
    // A text track's cues load late, so each one remembers the shift it has.
    const shifted = new WeakMap<TextTrack, number>();
    // Browsers disagree on where a cue the file leaves unplaced goes.
    const placed = new WeakSet<VTTCue>();

    const textTracks = () => [
      ...elements.map((e) => e.track),
      ...files.map((f) => f.track),
      ...(ownText ? [ownText.track] : []),
    ];
    const shiftCues = () => {
      for (const track of textTracks()) {
        const cues = track.cues;
        if (!cues?.length) continue;
        const by = (delayMs - (shifted.get(track) ?? 0)) / 1000;
        if (!by) continue;
        for (const cue of Array.from(cues)) {
          cue.startTime += by;
          cue.endTime += by;
        }
        shifted.set(track, delayMs);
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
          const by = (shifted.get(track) ?? 0) / 1000;
          for (const event of events) {
            const text = cueText(event.text);
            if (!text) continue;
            const cue = new VTTCue(
              event.startMs / 1000 + by,
              event.endMs / 1000 + by,
              text
            );
            track.addCue(cue);
            placeCue(cue);
          }
          shiftCues();
        },
        lost: ownTrackLost,
      });
      if (!stop) return false;
      stopOwnText = stop;
      track.mode = 'showing';
      return true;
    };
    // A file's sound can arrive after its metadata: a loaded with no track
    // behind it makes the pick run before any exists, so it runs again once
    // one does.
    let loadedWithoutTracks = false;
    const listTracks = () => {
      const audio = video.current && audioTracksOf(video.current);
      const audioTracks = audio ? listed(audio) : [];
      const streams = file?.source.MediaStreams;
      const index = file?.source.DefaultAudioStreamIndex;
      // A TV reads a track's language from its stream's own address, which a
      // region in the language leaves unreadable; the file's only sound still
      // has a language the server knows.
      const only = audioTracks.length === 1 && !audioTracks[0].language;
      const named = only
        ? (streams?.find((s) => s.Type === 'Audio' && s.Index === index)
            ?.Language ?? undefined)
        : undefined;
      const tracks: EngineTrack[] = [
        ...audioTracks.map((t, i) => ({
          id: String(i),
          type: 'audio' as const,
          label: ownTrackLabel(t.label, t.language || named, i + 1),
          lang: t.language || named,
          title: t.label,
        })),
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
      set({ audio: on < 0 ? null : String(on) });
      if (audioTracks.length > 1 || only)
        appLog(
          'info',
          `audio tracks: ${audioTracks
            .map(
              (t, i) => `${i}:${t.language || 'none'}${t.enabled ? '*' : ''}`
            )
            .join(' ')}`
        );
      if (loadedWithoutTracks && audioTracks.length) {
        loadedWithoutTracks = false;
        emit({ type: 'loaded' });
      }
    };
    const onTrackLoad = () => {
      placeCues();
      shiftCues();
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
        { delayMs, height, scale: sizeScale },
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

    return {
      load(next) {
        const el = video.current;
        if (!el) return;
        detach();
        dropHls();
        dropStall();
        started = false;
        loadedWithoutTracks = false;
        removeElements();
        element = el;
        file = next;
        subtitles = next.subtitles;
        delayMs = next.subtitleDelayMs;
        elements = subtitles.map((s) => trackElement(el, s));
        if (next.volume) {
          el.volume = Math.min(1, next.volume.volume);
          el.muted = next.volume.muted;
        }
        if (readsOwnSubtitles(next.source)) {
          const opened = embeddedSubtitles(
            next.url,
            next.headers,
            currentHost().fetchFile
          );
          embedded = opened;
          void opened.subtitles.then((found) => {
            if (embedded !== opened) return;
            ownTracks = found;
            if (ownTracks.length) listTracks();
          });
        }
        const loaded = () => {
          const done = () => {
            const audio = audioTracksOf(el);
            loadedWithoutTracks = !audio || !audio.length;
            emit({ type: 'loaded' });
          };
          const reading = embedded;
          if (!reading) return done();
          void reading.listed().then(() => {
            if (embedded === reading) done();
          });
        };
        // Each read is a new snapshot, whose ranges may have merged since the last.
        const buffered = () => {
          const ranges = el.buffered;
          return Array.from({ length: ranges.length }, (_, i) => ({
            startMs: ranges.start(i) * 1000,
            endMs: ranges.end(i) * 1000,
          }));
        };
        const handlers: Record<string, () => void> = {
          loadedmetadata: () => {
            if (next.startMs) el.currentTime = next.startMs / 1000;
            set({ durationMs: el.duration * 1000 || 0 });
            listTracks();
            loaded();
          },
          durationchange: () => set({ durationMs: el.duration * 1000 || 0 }),
          playing: () => {
            embedded?.setPlaying(true);
            started = true;
            dropStall();
            set({ started: true, paused: false, waiting: false });
          },
          pause: () => {
            dropStall();
            set({ paused: true });
          },
          play: () => {
            armStall();
            set({ paused: false });
          },
          waiting: () => set({ waiting: true }),
          canplay: () => set({ waiting: false }),
          timeupdate: () => {
            embedded?.setPosition(el.currentTime * 1000, bufferedAhead(el));
            emit({
              type: 'position',
              positionMs: el.currentTime * 1000,
              buffered: buffered(),
            });
          },
          progress: () => emit({ type: 'position', buffered: buffered() }),
          volumechange: () => set({ volume: el.volume, muted: el.muted }),
          ratechange: () => set({ rate: el.playbackRate }),
          ended: () => {
            dropStall();
            emit({ type: 'ended' });
          },
          error: () => {
            dropStall();
            // A file the browser can't read may still play as the server converts it.
            if (
              !next.source.IsInfiniteStream &&
              el.error?.code !== MediaError.MEDIA_ERR_NETWORK
            )
              return emit({
                type: 'unplayable',
                reason: browserCannot(),
                positionMs: el.currentTime ? el.currentTime * 1000 : undefined,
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
            (error) => {
              dropStall();
              emit({ type: 'failed', error, unsupported: !el.readyState });
            }
          )
            .then((opened) => {
              if (file === next) hls = opened;
              else opened?.destroy();
            })
            // A loader that never came leaves the video empty and silent.
            .catch(() => {
              dropStall();
              emit({ type: 'failed', error: browserCannot() });
            });
        else el.src = next.url;
        if (!next.paused) armStall();
      },
      // Browsers keep a closed player in their media controls until its video drops the stream.
      close() {
        detach();
        detach = () => {};
        dropHls();
        dropStall();
        removeElements();
        file = null;
        const el = element;
        element = null;
        if (!el) return;
        el.pause();
        el.removeAttribute('src');
        el.load();
      },
      setPaused(paused) {
        const el = video.current;
        if (!el) return;
        if (paused) {
          dropStall();
          el.pause();
        } else {
          armStall();
          void el.play().catch(() => {});
        }
      },
      seek(ms) {
        if (video.current) video.current.currentTime = ms / 1000;
      },
      setVolume(volume, muted) {
        const el = video.current;
        if (!el) return;
        el.volume = Math.min(1, volume);
        el.muted = muted;
      },
      setRate(rate) {
        if (video.current) video.current.playbackRate = rate;
      },
      setAudio(id) {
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
        layer?.setDelay(ms);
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
