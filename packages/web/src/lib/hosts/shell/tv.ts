import type { Host } from '..';
import { tvAppIdentity } from '@/lib/hosts/tv-app';
import { youTubeResolver } from '@/lib/hosts/youtube';
import { appBridge } from './bridge';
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
    playerFeatures: ['audio', 'anyFormat'],
    // The renderer's requests aren't held to CORS.
    resolveYouTube: youTubeResolver((url, init) => fetch(url, init), {
      codecs: ['avc1', 'mp4a'],
      // Tizen's player starts a master at its lowest variant, whatever the order.
      onlyBest: name === 'tizen',
    }),
    back: leaveOnSecondBack,
    exit: () => appBridge()?.send({ type: 'exit' }),
  };
}

// eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
export const tizenAppHost = tvApp('tizen', 'Tizen');
// eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
export const webosAppHost = tvApp('webos', 'webOS');
