import { t } from '@lingui/core/macro';
import type { StatusColumn } from '..';
import { youTubeResolver } from '@/lib/hosts/youtube';
import { createLive } from '@/lib/live-value';
import { appHost, appNowPlaying } from './app-host';
import { appBridge, appPlayer } from './bridge';
import { shellDownloads } from './downloads';
import {
  appFullscreen,
  appLevels,
  appListen,
  appSaveFile,
  followPhoneApp,
} from './mobile';
import { appEngine } from './player';
import { shellCrashReports } from './reports';
import { ifEngine, shellStreams } from './streams';
import { withFedSubtitles } from './fed-subtitles';

const statusColumn = createLive<StatusColumn | null>(null);

export function setupIos(): () => void {
  const unfollow = followPhoneApp(true);
  const unsubscribe = appBridge()?.subscribe((m) => {
    if (m.type === 'status-column')
      statusColumn.set(m.side ? { side: m.side, width: m.width ?? 0 } : null);
  });
  return () => {
    unfollow();
    unsubscribe?.();
  };
}

export const iosHost = appHost({
  name: 'ios',
  get app() {
    return {
      id: 'ios',
      get label() {
        return t`iOS app`;
      },
      // eslint-disable-next-line lingui/no-unlocalized-strings -- how the server lists sign-ins
      clientName: 'AIOStreams iOS',
      version: appBridge()?.version,
      release: 'apple',
      system: 'ios',
    };
  },
  device: () => ({ id: appBridge()?.deviceId, name: appBridge()?.device }),
  system: () => ({
    // eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
    name: 'iOS',
    version: appBridge()?.systemVersion ?? '',
    model: appBridge()?.device ?? '',
  }),
  player: withFedSubtitles(appEngine),
  get playerOptions() {
    return [...appPlayer().options, 'hdr-subtitle-brightness' as const];
  },
  get streams() {
    return ifEngine(shellStreams);
  },
  resolveYouTube: youTubeResolver((url, init) => fetch(url, init), {
    codecs: ['avc1', 'mp4a'],
  }),
  crashReports: shellCrashReports,
  nowPlaying: appNowPlaying,
  returnLinks: true,
  downloads: { ...shellDownloads, wifiOnly: true },
  get listen() {
    return appBridge()?.voice ? appListen : undefined;
  },
  saveFile: appSaveFile,
  fullscreen: appFullscreen,
  levels: appLevels,
  haptic: (kind) => appBridge()?.send({ type: 'haptic', kind }),
  statusColumn,
});
