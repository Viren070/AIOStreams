import type { ShellMessage } from '@/lib/hosts/shell/bridge';
import type { PlayerFeature, PlayerOption } from '@/lib/playback/controller';

export type PageMessage = { type: string; [key: string]: unknown };

/** What the page may ask of the app's player, and the settings it applies, whose rows the page shows. */
export interface AppPlayer {
  features: PlayerFeature[];
  options: PlayerOption[];
}

export interface AppFacts {
  protocol: number;
  version: string;
  /** `windows`, `macos`, `linux`, `android`, `ios`, or `tizen`, `webos` and `tvos` for the TV apps. */
  platform: string;
  systemVersion?: string;
  tv?: boolean;
  /** Optional local launcher integration implemented by the native app. */
  aeroSharing?: boolean;
  /** The Android app on a device with a speech recogniser. */
  voice?: boolean;
  player?: AppPlayer;
  /** Whether our renderer draws this page, and whether the app lets the user switch it for the system's web view. */
  renderer?: { active: boolean; choice: boolean };
  /** In apps without `player`: its `pictureInPicture` feature. */
  pip?: boolean;
  /** In apps without `player`: its `miniPlayer` feature. */
  miniPlayer?: boolean;
  /** The app streams torrents with its own engine. */
  torrents?: boolean;
  /** The app streams usenet releases with its own engine. */
  usenet?: boolean;
  /** The app's player opens video files on the device by their path. */
  files?: boolean;
  /** The app sends a controller's buttons as `gamepad` messages. */
  gamepadButtons?: boolean;
  /** The system's 12- or 24-hour clock, where the app can tell. */
  hours24?: boolean;
  findsServers?: boolean;
  /** The device's name. */
  device: string;
  /** The app's own id for this device, where it keeps one. */
  deviceId?: string;
}

/** The AIOStreams apps' bridge to their player and system, on the desktop, Android, iOS and TVs. */
export interface ShellBridge extends AppFacts {
  send(message: PageMessage): void;
  subscribe(listener: (message: ShellMessage) => void): () => void;
}

declare global {
  interface Window {
    aiostreamsApp?: ShellBridge;
  }
}

export interface AppSide {
  /** A getter stays one, for a fact the app learns after the page starts. */
  facts: AppFacts;
  send(message: PageMessage): void;
  reportsErrors?: boolean;
}

/** Where the app hands what it sends the page, as JSON or as objects; null where the page gets no bridge. */
export function start(side: AppSide): ((message: unknown) => void) | null {
  // Not for frames, such as a trailer's player.
  if (window.top !== window || window.aiostreamsApp) return null;
  const listeners = new Set<(message: ShellMessage) => void>();
  const methods: Pick<ShellBridge, 'send' | 'subscribe'> = {
    send: side.send,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  window.aiostreamsApp = Object.freeze(
    Object.defineProperties(
      methods,
      Object.getOwnPropertyDescriptors(side.facts)
    ) as ShellBridge
  );
  if (side.reportsErrors) reportErrors(side.send);
  return (message) => {
    const read = typeof message === 'string' ? parse(message) : message;
    if (!read) return;
    // One that subscribes as it hears a message must not hear it too.
    for (const listener of [...listeners]) {
      if (!listeners.has(listener)) continue;
      try {
        listener(read as ShellMessage);
      } catch (error) {
        console.error(error);
      }
    }
  };
}

const MAX_REPORTS = 100;

function reportErrors(send: AppSide['send']): void {
  let reports = 0;
  let last = '';
  const report = (message: string) => {
    if (!message || message === last || reports >= MAX_REPORTS) return;
    last = message;
    reports++;
    send({ type: 'web-error', message });
    if (reports === MAX_REPORTS)
      send({
        type: 'web-error',
        // eslint-disable-next-line lingui/no-unlocalized-strings -- only logged
        message: 'further errors from this page are not logged',
      });
  };
  window.addEventListener('error', (e) =>
    report(
      e.error ? describe(e.error) : `${e.message} (${e.filename}:${e.lineno})`
    )
  );
  window.addEventListener('unhandledrejection', (e) =>
    report(`unhandled rejection: ${describe(e.reason)}`)
  );
  const consoleError = console.error;
  console.error = (...args: unknown[]) => {
    report(args.map(describe).join(' '));
    consoleError.apply(console, args);
  };
}

function describe(value: unknown): string {
  if (value instanceof Error)
    return value.stack || `${value.name}: ${value.message}`;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
