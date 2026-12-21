import type { Host } from '..';
import { tvAppIdentity } from '@/lib/hosts/tv-app';
import { youTubeResolver } from '@/lib/hosts/youtube';
import { appBridge, appPlayer } from './bridge';
import { shellCrashReports, shellDiagnostics } from './reports';
import { leaveOnSecondBack } from './leave';
import { tvAppEngine } from './tv-player';

/** Named as the TVs' web hosts are, which custom CSS matches. */
function tvApp(name: 'tizen' | 'webos', system: string): Host {
  return {
    name,
    get app() {
      return tvAppIdentity(name, name, appBridge()?.version);
    },
    tv: true,
    device: () => ({ id: appBridge()?.deviceId, name: appBridge()?.device }),
    system: () => ({
      name: system,
      version: appBridge()?.systemVersion ?? '',
      model: appBridge()?.device ?? '',
    }),
    player: tvAppEngine,
    get playerFeatures() {
      return appPlayer().features;
    },
    // The page draws the subtitles.
    get playerOptions() {
      return [...appPlayer().options, 'hdr-subtitle-brightness' as const];
    },
    // The renderer's requests aren't held to CORS.
    resolveYouTube: youTubeResolver((url, init) => fetch(url, init), {
      codecs: ['avc1', 'mp4a'],
      // Tizen's player starts a master at its lowest variant, whatever the order.
      onlyBest: name === 'tizen',
    }),
    crashReports: shellCrashReports,
    diagnostics: shellDiagnostics,
    back: leaveOnSecondBack,
    exit: () => appBridge()?.send({ type: 'exit' }),
  };
}

// eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
export const tizenAppHost = tvApp('tizen', 'Tizen');
// eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
export const webosAppHost = tvApp('webos', 'webOS');
