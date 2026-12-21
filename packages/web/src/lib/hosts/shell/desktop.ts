import { t } from '@lingui/core/macro';
import React from 'react';
import type { AppDiscord, Host } from '..';
import {
  appBridge,
  appPlayer,
  ask,
  bridgeStore,
  type ShellAnswer,
  type VideoOutput,
} from './bridge';
import { shellDownloads } from './downloads';
import { appEngine, keepSubtitleFont } from './player';
import { shellDiagnostics } from './reports';
import { shellStreams } from './streams';
import { shellUpdates } from './updates';
import { resolveYouTube } from './youtube';

const discord: AppDiscord = {
  show: (presence) => appBridge()?.send({ type: 'presence', presence }),
  check: () => appBridge()?.send({ type: 'discord-check' }),
  useStatus: bridgeStore('discord-status').use,
};

/** The browser's own menu only where it edits or copies; Shift still opens it. */
function onContextMenu(e: MouseEvent) {
  const target = e.target as HTMLElement | null;
  const editable = target?.closest('input, textarea, [contenteditable="true"]');
  if (e.shiftKey || editable || !!window.getSelection()?.toString()) return;
  e.preventDefault();
}

let windowFullscreen = false;

export function leaveWindowFullscreen(): void {
  if (windowFullscreen) appBridge()?.send({ type: 'fullscreen', value: false });
}

/** Follows the window's full screen, and keeps the browser's menu off the page. */
export function setupDesktop(): () => void {
  const unsubscribe = appBridge()?.subscribe((m) => {
    if (m.type === 'fullscreen') windowFullscreen = m.value;
  });
  window.addEventListener('contextmenu', onContextMenu);
  return () => {
    unsubscribe?.();
    window.removeEventListener('contextmenu', onContextMenu);
  };
}

export type AudioDevice = { name: string; description: string };

/** The outputs mpv can play to, asked for each time they are shown. */
export function useAudioDevices(): AudioDevice[] | null {
  const [devices, setDevices] = React.useState<AudioDevice[] | null>(null);
  React.useEffect(() => {
    let live = true;
    ask({ type: 'audio-devices' }, 'audio-devices')
      .then((m) => live && setDevices(m.devices ?? []))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return devices;
}

export function openMpvConfig(): void {
  appBridge()?.send({ type: 'open-mpv-config' });
}

export type VideoOutputState = ShellAnswer<'video-output'>;

/** The outputs the app offers, and a choice that applies from its next start. */
export function useVideoOutput(): [
  VideoOutputState | null,
  (output: VideoOutput) => void,
] {
  const [state, setState] = React.useState<VideoOutputState | null>(null);
  const request = React.useCallback((output: VideoOutput | null) => {
    ask({ type: 'video-output', output }, 'video-output', { timeoutMs: 5000 })
      .then(setState)
      .catch(() => undefined);
  }, []);
  React.useEffect(() => request(null), [request]);
  return [state, request];
}

export function restartApp(): void {
  appBridge()?.send({ type: 'restart' });
}

export const desktopHost: Host = {
  name: 'desktop',
  get app() {
    const bridge = appBridge();
    return {
      id: 'desktop',
      get label() {
        return t`Desktop app`;
      },
      // eslint-disable-next-line lingui/no-unlocalized-strings -- how the server lists sign-ins
      clientName: 'AIOStreams Desktop',
      version: bridge?.version,
      release: 'desktop',
      system: bridge?.platform ?? '',
    };
  },
  device: () => ({ name: appBridge()?.device }),
  player: appEngine,
  get playerFeatures() {
    return appPlayer().features;
  },
  get playerOptions() {
    return appPlayer().options;
  },
  updates: shellUpdates(false),
  diagnostics: shellDiagnostics,
  discord,
  get window() {
    return { systemButtons: appBridge()?.platform === 'macos' };
  },
  openLogs: () => appBridge()?.send({ type: 'open-logs' }),
  get playsFiles() {
    return !!appBridge()?.files;
  },
  resolveYouTube,
  get streams() {
    const bridge = appBridge();
    return bridge?.torrents || bridge?.usenet ? shellStreams : undefined;
  },
  downloads: {
    ...shellDownloads,
    folder: {
      choose: () => appBridge()?.send({ type: 'download-folder' }),
      open: (id) =>
        appBridge()?.send({ type: 'download-open', id: id ?? null }),
    },
  },
  back: () => {
    if (!windowFullscreen) return false;
    appBridge()?.send({ type: 'fullscreen', value: false });
    return true;
  },
  subtitleFont: keepSubtitleFont,
};
