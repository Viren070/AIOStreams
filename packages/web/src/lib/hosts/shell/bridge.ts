import { t } from '@lingui/core/macro';
import type { AppPlayer, PageMessage, ShellBridge } from '@/bridge';
import type { HostEvent } from '@/lib/downloads/types';
import type { FoundServer } from '@/lib/hosts';
import type { LicenseList } from '@/lib/licenses';
import type { PlayerFeature } from '@/lib/playback/controller';
import type { TimeRange } from '@/lib/playback/playhead';
import type { Span } from '@/lib/subtitles/align';
import type { SubtitlePicture } from '@/lib/subtitles/picture-layer';
import type {
  FileChoice,
  Network,
  StreamStats,
  TorrentHealth,
} from '@/lib/streams';
import { createLive, useLive } from '@/lib/live-value';

/** A track as the app's player lists it; `url` is where an added one came from. */
export interface AppTrack {
  id: string;
  type: 'audio' | 'subtitle';
  title?: string;
  language?: string;
  codec?: string;
  default: boolean;
  forced: boolean;
  hearingImpaired: boolean;
  visualImpaired: boolean;
  external: boolean;
  url?: string;
}

/** What draws the video in the Mac app. */
export type VideoOutput = 'mpv' | 'system' | 'compatibility';

/** `external` marks what the player in its own window sends. */
export type ShellMessage =
  | {
      type: 'youtube-resolved';
      request: string;
      url: string | null;
      originalLanguage?: string;
    }
  | {
      type: 'range-read';
      request: string;
      size: number | null;
      data: string | null;
    }
  | {
      type: 'player-state';
      positionMs?: number;
      durationMs?: number;
      buffered?: TimeRange[];
      paused?: boolean;
      buffering?: boolean;
      seeking?: boolean;
      idle?: boolean;
      volume?: number;
      maxVolume?: number;
      muted?: boolean;
      speed?: number;
      audio?: string | null;
      subtitle?: string | null;
      fullscreen?: boolean;
      passthrough?: boolean;
      external?: boolean;
      /** From a player whose subtitles the page draws. */
      videoWidth?: number;
      videoHeight?: number;
      frameRate?: number;
    }
  | { type: 'player-tracks'; tracks: AppTrack[]; external?: boolean }
  /** A line of the subtitle picked from the player's tracks, which a player that draws none hands over as it shows. */
  | { type: 'player-subtitle-text'; text: string; durationMs: number }
  /** What the subtitle the player shows is drawn from, whose lines follow; a script comes with its header. */
  | {
      type: 'player-subtitle-track';
      track: string;
      kind: 'ass' | 'text' | 'pictures';
      header?: string;
    }
  /** That track's lines as they're read: a script's events from their read order on, or text with SubRip's tags. */
  | {
      type: 'player-subtitle-events';
      track: string;
      events: { startMs: number; endMs: number; text: string }[];
    }
  | {
      type: 'player-subtitle-pictures';
      track: string;
      pictures: SubtitlePicture[];
    }
  /** The fonts attached to the file, which the app has written out. */
  | { type: 'player-subtitle-fonts'; paths: string[] }
  /** When lines of the file's subtitle asked for with `player-subtitle-lines` show. */
  | { type: 'player-subtitle-lines'; track: string; lines: Span[] }
  /** Answers `player-subtitle-index`: each of the file's own subtitles' lines by track, or null without an index. */
  | { type: 'player-subtitle-index'; tracks: Record<string, Span[]> | null }
  /** Where the app serves the JPEG of a keyframe asked for with `player-thumbnail`; without `src` the file has none. */
  | {
      type: 'player-thumbnail';
      url: string;
      positionMs?: number;
      src: string | null;
    }
  | {
      type: 'player-chapters';
      chapters: { title?: string; startMs: number }[];
      external?: boolean;
    }
  | {
      type: 'player-event';
      name: 'start' | 'loaded' | 'restart';
      external?: boolean;
    }
  | {
      type: 'player-ended';
      reason: string;
      error: string | null;
      /** The HTTP status a failed load answered with. */
      status?: number;
      cause?: string;
      external?: boolean;
    }
  | {
      type: 'external-players';
      players: { id: string; path: string | null }[];
    }
  | { type: 'external-ended'; error: string | null }
  /** mpv's outputs on the desktop, as its `audio-device-list`. */
  | {
      type: 'audio-devices';
      devices: { name: string; description: string }[] | null;
    }
  | { type: 'fullscreen'; value: boolean }
  | { type: 'pip'; value: boolean }
  /** A tap on the small video, a drag of it starting, where it is as it drags, or where it let go, in the page's pixels. */
  | { type: 'player-frame'; event: 'tap' | 'grabbed' }
  | { type: 'player-frame'; event: 'moving' | 'moved'; x: number; y: number }
  | { type: 'back' }
  /** A system back swipe under way; `back` follows if it lands. */
  | { type: 'back-gesture'; event: 'start'; fromRight: boolean }
  | { type: 'back-gesture'; event: 'move'; progress: number }
  | { type: 'back-gesture'; event: 'cancel' }
  /** The engine the Android app plays with now. */
  | { type: 'player-engine'; name: string }
  | { type: 'mpv-config'; text: string }
  | { type: 'mpv-shaders'; names: string[] }
  | { type: 'subtitle-font' }
  | {
      type: 'player-stats';
      stats: Record<string, unknown>;
      /** The app's own process, which decoders and the page run outside. */
      cpuMs: number;
      atMs: number;
    }
  | { type: 'levels'; volume: number; brightness: number }
  /** The side the status bar runs down, if it does, how wide it is and what it takes of that side's ends. */
  | {
      type: 'status-column';
      side: 'left' | 'right' | null;
      width?: number;
      top?: number;
      bottom?: number;
    }
  /** Where the screen folds, in the page's pixels; not `active` while it lies flat, and no axis where it can't fold. */
  | {
      type: 'fold';
      axis: 'vertical' | 'horizontal' | null;
      start?: number;
      end?: number;
      active?: boolean;
    }
  | { type: 'window-state'; maximized: boolean }
  | { type: 'page-fit'; zoom: number; scale: number }
  | {
      type: 'app-info';
      app: string;
      platform: string;
      mpv: string | null;
      ffmpeg: string | null;
      /** The stream engine's release; missing from older apps. */
      engine?: string;
      /** The app's player and its version. */
      player?: string;
      /** Whether the app can re-encode sound to Dolby Digital. */
      ac3Encoder?: boolean;
      /** Whether the graphics card can upscale video itself. */
      superResolution?: boolean;
    }
  | {
      type: 'video-output';
      /** Empty where the app has no choice. */
      outputs: VideoOutput[];
      running: VideoOutput;
      chosen: VideoOutput;
    }
  | { type: 'diagnostics'; text: string }
  /** What the app ships besides the page, in the shape of the page's own list. */
  | ({ type: 'licenses' } & LicenseList)
  | { type: 'servers-found'; servers: FoundServer[] }
  /** Empty when the last run ended normally or was already shown. */
  | {
      type: 'crash-report';
      at?: number;
      summary?: string;
      details?: string;
      page?: boolean;
    }
  | {
      type: 'update-state';
      state: 'checking' | 'downloading' | 'ready' | 'current' | 'error' | 'off';
      channel: 'stable' | 'nightly' | null;
      version: string | null;
      error: string | null;
    }
  | {
      type: 'discord-status';
      state: 'connected' | 'not-found' | 'failed' | 'refused';
      message: string | null;
    }
  | { type: 'link'; url: string }
  | { type: 'voice-hearing'; level?: number; text: string | null }
  | {
      type: 'voice-result';
      text: string | null;
      error?: 'no-speech' | 'failed';
    }
  | { type: 'gamepad'; input: string; down: boolean }
  | { type: 'media-key'; key: MediaKey }
  | { type: 'error'; message: string }
  | {
      type: 'download-state';
      folder: string;
      jobs: Extract<HostEvent, { type: 'state' }>['jobs'];
    }
  | {
      type: 'download-progress';
      id: string;
      bytes: number;
      total: number | null;
      speed: number;
    }
  | { type: 'stream-ready'; id: string; url: string }
  | { type: 'stream-files'; id: string; files: FileChoice[] }
  | { type: 'stream-problem'; id: string; problem: string }
  | { type: 'stream-failed'; id: string; reason: string }
  | { type: 'stream-corrupt'; id: string }
  | { type: 'stream-stats'; id: string; stats: StreamStats }
  | {
      type: 'torrent-scraped';
      request: string;
      torrents: Record<string, TorrentHealth>;
    }
  | { type: 'engine-cache'; used: number; limit: number }
  | { type: 'engine-networks'; networks: Network[] }
  | {
      type: 'engine-probed';
      request: string;
      status: number | null;
      size: number | null;
      error: string | null;
    };

/** A press on the system's media controls; positions and offsets are milliseconds. */
export type MediaKey =
  | { action: 'play' | 'pause' | 'toggle' | 'stop' | 'next' | 'previous' }
  | { action: 'seek'; position: number }
  | { action: 'skip'; offset: number };

export function appBridge(): ShellBridge | undefined {
  return window.aiostreamsApp;
}

/** Apps from before they said it name our renderer in their user agent, and offered the choice on Android TVs. */
export function appRenderer(): { active: boolean; choice: boolean } {
  const bridge = appBridge();
  return (
    bridge?.renderer ?? {
      active: /\bAIOStreams\b/.test(navigator.userAgent),
      choice: bridge?.platform === 'android' && !!bridge.tv,
    }
  );
}

const NO_PLAYER: AppPlayer = { features: [], options: [] };

export function appPlayer(): AppPlayer {
  const bridge = appBridge();
  if (!bridge) return NO_PLAYER;
  return bridge.player ?? olderPlayer(bridge);
}

const SHARED: AppPlayer = {
  features: ['audio', 'chapters', 'stats', 'headers', 'upscaling', 'anyFormat'],
  options: [
    'cache-size',
    'hardware-decoding',
    'dolby-vision',
    'audio-channels',
    'passthrough',
    'dialogue-boost',
    'night-mode',
    'audio-delay',
  ],
};

function olderPlayer({
  platform,
  tv,
  pip,
  miniPlayer,
}: ShellBridge): AppPlayer {
  const flagged: PlayerFeature[] = [
    ...(miniPlayer ? ['miniPlayer' as const] : []),
    ...(pip ? ['pictureInPicture' as const] : []),
  ];
  switch (platform) {
    case 'tizen':
    case 'webos':
      return { features: ['audio', 'anyFormat', ...flagged], options: [] };
    case 'android':
      return {
        features: [
          ...SHARED.features,
          ...flagged,
          'skips',
          'controlsShown',
          'otherEngine',
        ],
        options: [
          ...SHARED.options,
          'engine-choice',
          'mpv-config',
          'background-play',
          'gpu-subtitles',
          'passthrough-auto',
          'hdr-subtitle-brightness',
          ...(tv ? (['frame-rate', 'tunneling'] as const) : []),
        ],
      };
    default:
      return {
        features: [
          ...SHARED.features,
          ...flagged,
          ...(pip ? ['pipControls' as const] : []),
          'launch',
        ],
        options: [
          ...SHARED.options,
          'mpv-folder',
          'video-output',
          'audio-device',
        ],
      };
  }
}

/** A line for the app's log, which its problem reports show; the console's in a browser. */
export function appLog(level: 'info' | 'warn', message: string): void {
  const bridge = appBridge();
  if (bridge) bridge.send({ type: 'log', level, message });
  else console[level](message);
}

export type ShellAnswer<T extends ShellMessage['type']> = Extract<
  ShellMessage,
  { type: T }
>;

/** Sends `message` and resolves with the first `answer` it gets. */
export function ask<T extends ShellMessage['type']>(
  message: PageMessage,
  answer: T,
  opts: {
    timeoutMs?: number;
    matches?: (m: ShellAnswer<T>) => boolean;
    /** Fails on the next `error` the app sends, which only some requests answer with. */
    errors?: boolean;
  } = {}
): Promise<ShellAnswer<T>> {
  const bridge = appBridge();
  if (!bridge) return Promise.reject(new Error('Only the apps answer this'));
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      stop();
    };
    const timer =
      opts.timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            done();
            reject(new Error(t`The app did not answer`));
          }, opts.timeoutMs);
    const stop = bridge.subscribe((m) => {
      if (m.type === 'error' && opts.errors) {
        done();
        reject(new Error(m.message));
      } else if (m.type === answer && (opts.matches?.(m as never) ?? true)) {
        done();
        resolve(m as ShellAnswer<T>);
      }
    });
    bridge.send(message);
  });
}

/** The last `type` message the app sent, for a page that opens after it came. */
export function bridgeStore<T extends ShellMessage['type']>(type: T) {
  const last = createLive<ShellAnswer<T> | null>(null);
  appBridge()?.subscribe((m) => {
    if (m.type === type) last.set(m as ShellAnswer<T>);
  });
  return { get: last.get, use: () => useLive(last) };
}
