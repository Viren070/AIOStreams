import type { JellyfinClient } from '@/lib/jellyfin/client';
import type { DownloadsHost } from '@/lib/downloads/types';
import type { PlayerFeature, PlayerOption } from '@/lib/playback/controller';
import type { EngineFactory } from '@/lib/playback/engine';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';
import type { LicenseList } from '@/lib/licenses';
import type { UpdateChannelSetting } from '@/lib/settings';
import type { EngineStreams } from '@/lib/streams';
import type { Live } from '@/lib/live-value';
import { onConsole } from './console';
import { androidHost } from './jellyfin-android';
import { jellyfinDesktopHost } from './jellyfin-desktop';
import { nativeShellHost } from './native-shell';
import { shellHost } from './shell';
import type { MediaKey, ShellAnswer } from './shell/bridge';
import { tizenHost } from './tizen';
import { keepScreenOn } from './wake-lock';
import { webosHost } from './webos';

export interface NowPlaying {
  itemId: string;
  title: string;
  artist: string;
  imageUrl: string;
  positionMs: number;
  durationMs: number;
  paused: boolean;
}

/** A title on the system's own row of what to watch next. */
export interface WatchNextItem {
  id: string;
  kind: 'movie' | 'episode';
  /** The show's, for an episode. */
  title: string;
  episodeTitle?: string;
  season?: number;
  episode?: number;
  description?: string;
  /** Landscape, which the row shows. */
  image?: string;
  positionMs: number;
  durationMs?: number;
  playedAt?: number;
  /** Plays it. */
  link: string;
  pageLink: string;
  /** Its place in the list's `rows`. */
  row: number;
}

export interface WatchNext {
  /** Their titles. */
  rows: string[];
  items: WatchNextItem[];
}

/** A sound level from 0 to 1, and the words so far. */
export interface Hearing {
  level: number;
  text: string | null;
}

export interface YouTubeStream {
  url: string;
  originalLanguage?: string;
}

export interface AppIdentity {
  /** Usage counts go by it, so it can't change. */
  id: string;
  /** A getter, as the rest is read before the page has its language. */
  label: string;
  clientName: string;
  version?: string;
  /** Where the app's release tags start, as `android` in `android-v1.2.0`. */
  release: string;
  /** The system, as the server and reports name it: `windows`, `android`, `webos` and so on. */
  system: string;
}

export type UpdateState = ShellAnswer<'update-state'>;
export type DiscordStatus = ShellAnswer<'discord-status'>;

export interface AppUpdates {
  /** The system's installer applies an update; otherwise the app restarts into it. */
  installs: boolean;
  check(channel: UpdateChannelSetting): void;
  apply(): void;
  useStatus(): UpdateState | null;
}

export interface CrashReports {
  /** How the last run ended, if it crashed or was closed while in use and nobody has seen it yet. */
  read(): Promise<CrashReport | null>;
  seen(at: number): void;
}

export interface CrashReport {
  at: number;
  /** What fits on a screen, for a photo. */
  summary: string;
  details: string;
  /** Only the page restarted; the app stayed open. */
  page?: boolean;
}

export interface AppDiscord {
  /** What Discord shows while nothing plays. */
  show(presence: DiscordPresence | null): void;
  check(): void;
  useStatus(): DiscordStatus | null;
}

export interface DiscordPresence {
  title: string;
  subtitle: string | null;
  imdb: string | null;
  position: number;
  duration: number | null;
  paused: boolean;
  browsing: boolean;
}

export interface AppWindow {
  /** The system draws the buttons, over the page. */
  systemButtons: boolean;
  watch(
    changed: (state: { maximized?: boolean; fullscreen?: boolean }) => void
  ): () => void;
  minimise(): void;
  /** Maximises the window, or gives it its size back. */
  maximise(): void;
  close(): void;
  setFullscreen(on: boolean): void;
  drag(): void;
  resize(edge: 'n' | 'nw' | 'ne'): void;
  /** Only where the system draws them. */
  showButtons(shown: boolean): void;
  /** Zooms the page to fit at least this many of its pixels in the window; null leaves it unzoomed. */
  fit(least: { width: number; height: number } | null): void;
  /** `scale` is the device pixels to one of the page's, unzoomed. Null until the app answers `fit`. */
  fitted(): { zoom: number; scale: number } | null;
}

export interface FoundServer {
  id: string;
  name: string;
  address: string;
}

/** What plays, and the user's choices for Discord and leaving the app. */
export interface AppNowPlaying {
  title: string;
  subtitle: string | null;
  imdb: string | null;
  artwork: string | null;
  previous: boolean;
  next: boolean;
  discord: boolean;
  pip: boolean;
  background: boolean;
}

export type VideoFrameEvent = ShellAnswer<'player-frame'>;

/** `fetch` past CORS, for what the page's own fetch can't read. */
export type FetchPastCors = (
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: string }
) => Promise<Response>;

/** Part of a file, with the file's whole size; null where the host wouldn't send that part. */
export type RangeRead = (
  url: string,
  headers: Record<string, string>,
  start: number,
  length: number
) => Promise<{ bytes: Uint8Array; size: number } | null>;

/**
 * The app the page runs in, from the bridge it injects. Anything left out
 * falls back to what a browser does.
 */
export interface Host {
  /** `data-host` on the page's root, which custom CSS matches, so it can't change. */
  name: string;
  /** Which of the AIOStreams apps this is; none in a browser or another app's wrapper. */
  app?: AppIdentity;
  /** A TV: nowhere to paste, no browser for links, a slow chip. `lib/device.ts` decides the layout. */
  tv?: boolean;
  noBrowser?: boolean;
  noFilePicker?: boolean;
  /** A games console, whose system turns its controller into keys. */
  console?: boolean;
  /** The app's own name for this device, and its id where its player reports as it. */
  device?(): { id?: string; name?: string } | null;
  /** The system and the device's model, for a host the user agent doesn't name them in. */
  system?(): { name: string; version: string; model: string };
  /** A player drawn beneath the page, in place of the page's own video. */
  player?: EngineFactory;
  /** The player opens video files on the device by their path. */
  playsFiles?: boolean;
  playerFeatures?: readonly PlayerFeature[];
  /** The settings the player applies; missing where the page's own settings apply. */
  playerOptions?: readonly PlayerOption[];
  /** The app's own player takes over from the page and plays on through the `next` item ids. */
  play?(
    item: BaseItemDto,
    source: SourceInfo,
    startMs: number,
    next: string[]
  ): void;
  selectServer?(): void;
  /** The app's own settings, which get a tab. */
  settings?: { label: string; description: string; help: string; open(): void };
  updates?: AppUpdates;
  crashReports?: CrashReports;
  /** Versions, paths and the recent log, for a bug report. */
  diagnostics?(server: string | null): Promise<string>;
  /** Our renderer, in an app that has it. */
  renderer?: {
    /** It draws this page, rather than the system's web view. */
    active: boolean;
    /** Where the app offers the switch; choosing restarts the app. */
    choose?(own: boolean): void;
  };
  discord?: AppDiscord;
  /** A window without a title bar, so the page moves it and draws its buttons. */
  window?: AppWindow;
  openLogs?(): void;
  /** Presses on the app's small video, which takes them before the page can. */
  videoFrame?(listener: (event: VideoFrameEvent) => void): () => void;
  nowPlaying?: {
    show(item: AppNowPlaying | null): void;
    listen(press: (key: MediaKey) => void): () => void;
  };
  /** The system's 12- or 24-hour clock, where the app can tell. */
  clock24?: boolean;
  /** Controllers' buttons as the app reads them, so the page leaves the gamepad API alone. */
  gamepad?: {
    listen(press: (input: string, down: boolean) => void): () => void;
  };
  /** What the app ships besides the page. */
  licenses?(): Promise<LicenseList | null>;
  findServers?(): Promise<FoundServer[]>;
  /** The system opens `aiostreams://` links in the app, so a player can bring the user back. */
  returnLinks?: boolean;
  /** Focusing a field can open the system's keyboard. */
  focusOpensKeyboard?: boolean;
  /** The system's keyboard pans the page up past its end. */
  keyboardPans?: boolean;
  /** Full screen for a web view without the fullscreen API. */
  fullscreen?: { active(): boolean; set(on: boolean): void };
  /** The device's media volume and screen brightness, 0 to 1, which swipes on the video set. */
  levels?: {
    read(): Promise<{ volume: number; brightness: number }>;
    set(level: 'volume' | 'brightness', value: number): void;
    /** Hands the brightness back to the system. */
    release(): void;
  };
  /** Takes Back before the page does; true when it acted. */
  back?(): boolean;
  /** Back from the first page leaves the app. */
  exit?(): void;
  /** Holds off a screensaver the system starts over the page's own video. */
  keepAwake?(on: boolean): void;
  /** The app's media controls, in place of the browser's. */
  mediaSession?: {
    update(now: NowPlaying): void;
    clear(): void;
    listen?(press: (key: MediaKey) => void): () => void;
  };
  start?(ctx: { base: string }): () => void;
  signedIn?(client: JellyfinClient): void;
  /** Saves what the page asks for to the device. */
  downloads?: DownloadsHost;
  fetchFile?: FetchPastCors;
  readRange?: RangeRead;
  /** A YouTube video's stream, which only plays from the address that asked. */
  resolveYouTube?(id: string): Promise<YouTubeStream | null>;
  /** Torrents streamed by the app's own engine. */
  streams?: EngineStreams;
  /** Shows these above the on-screen keyboard's keys, for the field it types into. */
  keyboardCompletions?(names: string[]): void;
  /** What the device's speech recogniser heard, or null for nothing. */
  listen?(opts: {
    hearing(heard: Hearing): void;
    signal: AbortSignal;
  }): Promise<string | null>;
  /** Saves a file the page made, for a web view that drops download links. */
  saveFile?(name: string, type: string, text: string): void;
  /** What to watch next, on a TV's home screen. */
  watchNext?: {
    imageWidth: number;
    hasRows: boolean;
    show(next: WatchNext): void;
  };
  /** The app's player keeps its own copy of the font file subtitles draw in; null drops it. */
  subtitleFont?(
    file: { name: string; data: ArrayBuffer } | null
  ): Promise<void>;
  haptic?(kind: Haptic): void;
  /** A status bar running down one side of the screen, which the bottom bar stands in. */
  statusColumn?: Live<StatusColumn | null>;
  /** Where the screen folds; null where it doesn't. */
  fold?: Live<Fold | null>;
}

export type Haptic = 'selection' | 'impact' | 'success' | 'warning' | 'error';

export interface StatusColumn {
  side: 'left' | 'right';
  width: number;
  /** What the camera and the status bar take of the column's ends. */
  top: number;
  bottom: number;
}

/** A crease across the page, in its pixels from the left or the top. */
export interface Fold {
  /** `vertical` folds the left and right halves together as a book, `horizontal` the top and bottom as a laptop. */
  axis: 'vertical' | 'horizontal';
  start: number;
  end: number;
  /** Whether it's bent now, rather than lying flat. */
  active: boolean;
}

const browserHost: Host = {
  name: 'browser',
  console: onConsole,
  keepAwake: keepScreenOn,
};

/** Neither one of the apps nor another app's wrapper. */
export const inBrowser = (): boolean => currentHost() === browserHost;

/**
 * Checked on every call, since some apps inject their bridge late or switch
 * players. Each host is the same object while nothing changes.
 */
export function currentHost(): Host {
  return (
    shellHost() ??
    jellyfinDesktopHost() ??
    androidHost() ??
    nativeShellHost() ??
    webosHost() ??
    tizenHost() ??
    browserHost
  );
}

export const haptic = (kind: Haptic) => currentHost().haptic?.(kind);
