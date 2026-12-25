import { t } from '@lingui/core/macro';
import { youTubeResolver } from '@/lib/hosts/youtube';
import { appHost, appNowPlaying, appWatchNext } from './app-host';
import { appBridge, appPlayer } from './bridge';
import { leaveOnSecondBack } from './leave';
import { appEngine } from './player';
import { shellCrashReports } from './reports';
import { ifEngine, shellStreams } from './streams';
import { withFedSubtitles } from './fed-subtitles';

export const tvosHost = appHost({
  name: 'tvos',
  get app() {
    return {
      id: 'tvos',
      get label() {
        return t`Apple TV app`;
      },
      // eslint-disable-next-line lingui/no-unlocalized-strings -- how the server lists sign-ins
      clientName: 'AIOStreams Apple TV',
      version: appBridge()?.version,
      release: 'apple',
      system: 'tvos',
    };
  },
  tv: true,
  noBrowser: true,
  noFilePicker: true,
  device: () => ({ id: appBridge()?.deviceId, name: appBridge()?.device }),
  system: () => ({
    // eslint-disable-next-line lingui/no-unlocalized-strings -- the system's name
    name: 'tvOS',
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
  watchNext: appWatchNext({ imageWidth: 1096, logoWidth: 640, hasRows: true }),
  returnLinks: true,
  back: leaveOnSecondBack,
  exit: () => appBridge()?.send({ type: 'exit' }),
});
