import React from 'react';
import { settings, onSettingsChange } from '@/lib/settings';
import { useLatest } from '@/hooks/use-latest';
import type { Host } from '..';
import { androidHost, setupAndroid } from './android';
import {
  appBridge,
  appPlayer,
  ask,
  bridgeStore,
  type ShellAnswer,
} from './bridge';
import { desktopHost, setupDesktop } from './desktop';
import { iosHost, setupIos } from './ios';
import { tizenAppHost, webosAppHost } from './tv';
import { tvosHost } from './tvos';
import { playerSettings } from './player';
import { engineSettings } from './streams';
import { onUpscalingChange } from '@/lib/playback/upscaling';

/** Keeps the app's player in step with this device's settings and checks for updates. */
export function ShellSetup() {
  React.useEffect(() => {
    const shell = appBridge();
    const host = shellHost();
    if (!shell || !host) return;
    // A page that loaded again doesn't know the mini player was open.
    if (appPlayer().features.includes('miniPlayer'))
      shell.send({ type: 'player-frame', frame: null });
    const { updateChannel } = settings.app;
    let channel = updateChannel.read();
    let sent = '';
    let sentEngines = '';
    // Whatever the page streamed before it loaded again is no longer read.
    if (shell.torrents) shell.send({ type: 'stream-close', id: null });
    const apply = () => {
      const next = JSON.stringify(playerSettings());
      if (next !== sent) {
        sent = next;
        shell.send({ type: 'player-settings', ...JSON.parse(next) });
      }
      const engines = JSON.stringify(engineSettings());
      if ((shell.torrents || shell.usenet) && engines !== sentEngines) {
        sentEngines = engines;
        shell.send({ type: 'engine-settings', ...JSON.parse(engines) });
      }
      if (updateChannel.read() !== channel) {
        channel = updateChannel.read();
        host.updates?.check(channel);
      }
    };
    apply();
    host.updates?.check(channel);
    const unsubscribeSettings = onSettingsChange(apply);
    const unsubscribeUpscaling = onUpscalingChange(apply);
    const teardown =
      host === androidHost
        ? setupAndroid()
        : host === desktopHost
          ? setupDesktop()
          : host === iosHost
            ? setupIos()
            : () => {};
    shell.send({ type: 'player-sync' });
    return () => {
      unsubscribeSettings();
      unsubscribeUpscaling();
      teardown();
    };
  }, []);
  return null;
}

export type ExternalPlayers = ShellAnswer<'external-players'>['players'];

const externalPlayers = bridgeStore('external-players');

/** The players the desktop app can start, and where it found each. */
export function useExternalPlayers(canLaunch: boolean): ExternalPlayers | null {
  const found = externalPlayers.use();
  React.useEffect(() => {
    if (canLaunch) appBridge()?.send({ type: 'external-players' });
  }, [canLaunch]);
  return canLaunch ? (found?.players ?? null) : null;
}

export function chooseExternalPlayer(id: string): void {
  appBridge()?.send({ type: 'external-choose', player: id });
}

export type ShellInfo = ShellAnswer<'app-info'>;

export function useShellInfo(): ShellInfo | null {
  const [info, setInfo] = React.useState<ShellInfo | null>(null);
  React.useEffect(() => {
    let live = true;
    ask({ type: 'app-info' }, 'app-info')
      .then((m) => live && setInfo(m))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return info;
}

/** The `aiostreams://` links the app is opened with, including the one that started it. */
export function useShellLinks(onLink: (url: string) => void): void {
  const latest = useLatest(onLink);
  React.useEffect(() => {
    const shell = appBridge();
    if (!shell) return;
    const unsubscribe = shell.subscribe((m) => {
      if (m.type !== 'link') return;
      // A menu left open would keep the keys.
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      latest.current(m.url);
    });
    shell.send({ type: 'links-ready' });
    return unsubscribe;
  }, [latest]);
}

/** The AIOStreams apps. */
export function shellHost(): Host | null {
  const bridge = appBridge();
  if (bridge?.protocol !== 2) return null;
  switch (bridge.platform) {
    case 'android':
      return androidHost;
    case 'tizen':
      return tizenAppHost;
    case 'webos':
      return webosAppHost;
    case 'tvos':
      return tvosHost;
    case 'ios':
      return iosHost;
    default:
      return desktopHost;
  }
}
