import { t } from '@lingui/core/macro';
import type { Host } from '..';
import { onSettingsChange, settings, type PlayerEngine } from '@/lib/settings';
import { appHost, appNowPlaying } from './app-host';
import { backGesture, backPressed } from './back-slide';
import { appBridge, appRenderer, ask } from './bridge';
import { shellCrashReports } from './reports';
import { shellDownloads } from './downloads';
import { leaveOnSecondBack } from './leave';
import { shellStreams } from './streams';
import { appEngine, keepSubtitleFont, setEngine } from './player';
import { shellUpdates } from './updates';
import { resolveYouTube } from './youtube';

let fullscreen = false;

const androidDownloads = {
  ...shellDownloads,
  folder: { choose: () => appBridge()?.send({ type: 'download-folder' }) },
  wifiOnly: true,
};

/**
 * Follows the app's full screen, which hides the system bars and turns to
 * landscape, takes its Back, and tells it which player to play with.
 */
export function setupAndroid(): () => void {
  const bridge = appBridge();
  let engine: PlayerEngine | null = null;
  const sendEngine = () => {
    if (settings.player.engine.read() === engine) return;
    engine = settings.player.engine.read();
    bridge?.send({ type: 'player-engine', name: engine });
  };
  sendEngine();
  const unsubscribeSettings = onSettingsChange(sendEngine);
  const unsubscribe = bridge?.subscribe((m) => {
    if (m.type === 'fullscreen') fullscreen = m.value;
    else if (m.type === 'back') backPressed();
    // Android 14 on reports a remote's Back key as a swipe starting.
    else if (m.type === 'back-gesture' && !bridge.tv) backGesture(m);
    else if (m.type === 'player-engine') setEngine(m.name);
  });
  // The keyboard opening over a field that already had focus doesn't bring it into view.
  const showField = () => {
    const field = document.activeElement;
    if (
      field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement
    )
      field.scrollIntoView({ block: 'nearest' });
  };
  window.addEventListener('resize', showField);
  window.visualViewport?.addEventListener('resize', showField);
  return () => {
    unsubscribeSettings();
    unsubscribe?.();
    window.removeEventListener('resize', showField);
    window.visualViewport?.removeEventListener('resize', showField);
  };
}

/** The app's mpv.conf, as it answers `mpv-config` and `mpv-config-save`. */
const mpvConfig = (message: { type: string; text?: string }) =>
  ask(message, 'mpv-config', { timeoutMs: 5000, errors: true }).then(
    (m) => m.text
  );

export const readMpvConfig = () => mpvConfig({ type: 'mpv-config' });

/** The app's own mpv shaders, as it answers each change to them. */
const mpvShaders = (message: { type: string; name?: string; text?: string }) =>
  ask(message, 'mpv-shaders', { timeoutMs: 5000, errors: true }).then(
    (m) => m.names
  );

export const readMpvShaders = () => mpvShaders({ type: 'mpv-shaders' });

export const addMpvShader = (name: string, text: string) =>
  mpvShaders({ type: 'mpv-shader-add', name, text });

export const removeMpvShader = (name: string) =>
  mpvShaders({ type: 'mpv-shader-remove', name });

const voiceErrors = () => ({
  'no-speech': t`Nothing was heard`,
  failed: t`Voice search failed`,
});

const listen: NonNullable<Host['listen']> = ({ hearing, signal }) =>
  new Promise((resolve, reject) => {
    const bridge = appBridge();
    let level = 0;
    const cancel = () => bridge?.send({ type: 'voice-cancel' });
    const stop = bridge?.subscribe((m) => {
      if (m.type === 'voice-hearing') {
        level = m.level ?? level;
        hearing({ level, text: m.text });
        return;
      }
      if (m.type !== 'voice-result') return;
      stop?.();
      signal.removeEventListener('abort', cancel);
      if (m.error) reject(new Error(voiceErrors()[m.error]));
      else resolve(m.text);
    });
    signal.addEventListener('abort', cancel, { once: true });
    bridge?.send({ type: 'voice-search' });
  });

const watchNext: NonNullable<Host['watchNext']> = (items) =>
  appBridge()?.send({ type: 'watch-next', items });

/** Saves it and applies it to what plays next. */
export const saveMpvConfig = (text: string) =>
  mpvConfig({ type: 'mpv-config-save', text });

export const androidHost = appHost({
  name: 'android-app',
  get app() {
    const bridge = appBridge();
    const tv = !!bridge?.tv;
    return {
      id: tv ? 'android-tv' : 'android',
      get label() {
        return t`Android app`;
      },
      // eslint-disable-next-line lingui/no-unlocalized-strings -- how the server lists sign-ins
      clientName: tv ? 'AIOStreams Android TV' : 'AIOStreams Android',
      version: bridge?.version,
      release: 'android',
      system: 'android',
    };
  },
  resolveYouTube,
  get streams() {
    const bridge = appBridge();
    return bridge?.torrents || bridge?.usenet ? shellStreams : undefined;
  },
  get tv() {
    return appBridge()?.tv === true;
  },
  device: () => ({ id: appBridge()?.deviceId, name: appBridge()?.device }),
  player: appEngine,
  updates: shellUpdates(true),
  crashReports: shellCrashReports,
  nowPlaying: appNowPlaying,
  returnLinks: true,
  // Our renderer opens its keyboard only on OK, and lays the page out above it.
  get focusOpensKeyboard() {
    return !appRenderer().active;
  },
  get keyboardPans() {
    return !appRenderer().active;
  },
  // A TV has little storage and is always online.
  get downloads() {
    return appBridge()?.tv ? undefined : androidDownloads;
  },
  // A phone's keyboard has a microphone of its own.
  get listen() {
    return appBridge()?.tv && appBridge()?.voice ? listen : undefined;
  },
  saveFile: (name, type, text) =>
    appBridge()?.send({ type: 'save-file', name, mime: type, text }),
  // Only a TV's home screen has the row.
  get watchNext() {
    return appBridge()?.tv ? watchNext : undefined;
  },
  keyboardCompletions: (names) =>
    appBridge()?.send({ type: 'keyboard-completions', items: names }),
  fullscreen: {
    active: () => fullscreen,
    set: (on) => appBridge()?.send({ type: 'fullscreen', value: on }),
  },
  back: leaveOnSecondBack,
  exit: () => appBridge()?.send({ type: 'exit' }),
  levels: {
    read: () => ask({ type: 'levels' }, 'levels'),
    set: (level, value) =>
      appBridge()?.send({ type: 'set-level', level, value }),
    release: () =>
      appBridge()?.send({
        type: 'set-level',
        level: 'brightness',
        value: null,
      }),
  },
  subtitleFont: keepSubtitleFont,
});
