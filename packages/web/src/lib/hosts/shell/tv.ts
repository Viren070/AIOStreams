import type { Host } from '..';
import { tvAppIdentity } from '@/lib/hosts/tv-app';
import { youTubeResolver } from '@/lib/hosts/youtube';
import { appHost } from './app-host';
import { appBridge, appPlayer, ask } from './bridge';
import { shellCrashReports } from './reports';
import { leaveOnSecondBack } from './leave';
import { withPageSubtitles } from './page-subtitles';
import { appEngine } from './player';

/** Named as the TVs' web hosts are, which custom CSS matches. */
function tvApp(name: 'tizen' | 'webos', system: string): Host {
  return appHost({
    name,
    get app() {
      return tvAppIdentity(name, name, appBridge()?.version);
    },
    tv: true,
    noBrowser: true,
    noFilePicker: true,
    device: () => ({ id: appBridge()?.deviceId, name: appBridge()?.device }),
    system: () => ({
      name: system,
      version: appBridge()?.systemVersion ?? '',
      model: appBridge()?.device ?? '',
    }),
    player: withPageSubtitles(appEngine),
    get playerOptions() {
      return [...appPlayer().options, 'hdr-subtitle-brightness' as const];
    },
    // The renderer's requests aren't held to CORS.
    resolveYouTube: youTubeResolver((url, init) => fetch(url, init), {
      codecs: ['avc1', 'mp4a'],
      // Tizen's player starts a master at its lowest variant, whatever the order.
      onlyBest: name === 'tizen',
      files: name === 'webos',
    }),
    openYouTube:
      name === 'webos'
        ? (id) =>
            ask({ type: 'open-youtube', id }, 'open-youtube', {
              timeoutMs: 10_000,
              matches: (m) => m.id === id,
            }).then(
              (m) => m.opened,
              () => false
            )
        : undefined,
    crashReports: shellCrashReports,
    back: leaveOnSecondBack,
    exit: () => appBridge()?.send({ type: 'exit' }),
  });
}

// eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
export const tizenAppHost = tvApp('tizen', 'Tizen');
// eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
export const webosAppHost = tvApp('webos', 'webOS');
