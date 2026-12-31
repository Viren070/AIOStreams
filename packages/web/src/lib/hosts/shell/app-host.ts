import type { Host } from '..';
import { appBridge, appPlayer, appRenderer, ask } from './bridge';
import { shellDiagnostics } from './reports';

const gamepad: NonNullable<Host['gamepad']> = {
  listen: (press) =>
    appBridge()!.subscribe((m) => {
      if (m.type === 'gamepad') press(m.input, m.down);
    }),
};

const findServers = () =>
  ask({ type: 'find-servers' }, 'servers-found', { timeoutMs: 10_000 }).then(
    (m) => m.servers
  );

export const appNowPlaying: NonNullable<Host['nowPlaying']> = {
  show: (item) => appBridge()?.send({ type: 'now-playing', item }),
  listen: (press) =>
    appBridge()!.subscribe((m) => {
      if (m.type === 'media-key') press(m.key);
    }),
};

type WatchNextRows = NonNullable<Host['watchNext']>;

export const appWatchNext = (
  look: Omit<WatchNextRows, 'show'>
): WatchNextRows => ({
  ...look,
  show: (next) => appBridge()?.send({ type: 'watch-next', ...next }),
});

/** What every app's host has, beneath the host's own members. */
export function appHost(own: Host): Host {
  const shared: Partial<Host> = {
    get playerFeatures() {
      return appPlayer().features;
    },
    get playerOptions() {
      return appPlayer().options;
    },
    diagnostics: shellDiagnostics,
    videoFrame: (listener) =>
      appBridge()!.subscribe((m) => {
        if (m.type === 'player-frame') listener(m);
      }),
    get clock24() {
      return appBridge()?.hours24;
    },
    get gamepad() {
      return appBridge()?.gamepadButtons ? gamepad : undefined;
    },
    licenses: () =>
      ask({ type: 'licenses' }, 'licenses', { timeoutMs: 30_000 }).catch(
        () => null
      ),
    get findServers() {
      return appBridge()?.findsServers ? findServers : undefined;
    },
    get renderer() {
      const { active, choice } = appRenderer();
      if (!choice) return active ? { active } : undefined;
      return {
        active,
        choose: (own: boolean) => appBridge()?.send({ type: 'renderer', own }),
      };
    },
  };
  return Object.defineProperties(
    shared,
    Object.getOwnPropertyDescriptors(own)
  ) as Host;
}
