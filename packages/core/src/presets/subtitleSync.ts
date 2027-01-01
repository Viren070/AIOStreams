import { Addon, Option, UserData } from '../db/index.js';
import { Preset } from './preset.js';
import { appConfig, constants } from '../utils/index.js';

const SITE = 'https://subtitlesync.stream';
// With this mark the page shows the steps for AIOStreams first.
const SETUP_PAGE = `${SITE}/?ref=aiostreams`;

export class SubtitleSyncPreset extends Preset {
  static override get METADATA() {
    const supportedResources = [constants.SUBTITLES_RESOURCE];

    const options: Option[] = [
      {
        id: 'name',
        name: 'Name',
        description: 'What to call this addon',
        type: 'string',
        required: true,
        default: 'Subtitle Sync',
      },
      {
        // `url`, which Reconfigure reads, as a password so exports leave it out.
        id: 'url',
        name: 'Install link',
        description: `Subtitle Sync is set up on its own page (your languages, subtitle sites and keys), so it cannot be set up from here. Make your link at [subtitlesync.stream](${SETUP_PAGE}), press Copy link, and paste it here.`,
        type: 'password',
        required: true,
      },
      {
        id: 'timeout',
        name: 'Timeout (ms)',
        description:
          'The timeout for this addon. It is passed on to Subtitle Sync, which answers within it.',
        type: 'number',
        required: true,
        default: appConfig.presets.defaultTimeout,
        constraints: {
          min: appConfig.userLimits.timeouts.minTimeout,
          max: appConfig.userLimits.timeouts.maxTimeout,
          forceInUi: false,
        },
      },
      {
        id: 'socials',
        name: '',
        description: '',
        type: 'socials',
        socials: [
          { id: 'website', url: SETUP_PAGE },
          {
            id: 'github',
            url: 'https://github.com/AleksaB98/subtitle-sync',
          },
          { id: 'ko-fi', url: 'https://ko-fi.com/antebellum' },
        ],
      },
    ];

    return {
      ID: 'subtitle-sync',
      NAME: 'Subtitle Sync',
      DESCRIPTION:
        'Subtitles in your languages, timed to the file you are playing, from OpenSubtitles and other sites with your own keys. AI translation with your own key when none exists.',
      LOGO: `${SITE}/web/logo.png`,
      URL: [],
      TIMEOUT: appConfig.presets.defaultTimeout,
      USER_AGENT: appConfig.http.defaultUserAgent,
      SUPPORTED_SERVICES: [],
      SUPPORTED_RESOURCES: supportedResources,
      SUPPORTED_STREAM_TYPES: [],
      CATEGORY: constants.PresetCategory.SUBTITLES,
      OPTIONS: options,
    };
  }

  static async generateAddons(
    userData: UserData,
    options: Record<string, any>
  ): Promise<Addon[]> {
    const url = URL.parse(String(options.url ?? ''));
    const segments = url?.pathname.split('/').filter(Boolean) ?? [];
    if (!url || segments.at(-1) !== 'manifest.json') {
      throw new Error(
        `${options.name} needs your install link from ${SITE}. It ends in /manifest.json`
      );
    }
    if (segments.length < 2) {
      throw new Error(
        `${options.name}: that is Subtitle Sync's general link, not yours. Make your own at ${SITE}, press Copy link, and paste it here.`
      );
    }
    return [this.generateAddon(userData, options, url)];
  }

  private static generateAddon(
    userData: UserData,
    options: Record<string, any>,
    url: URL
  ): Addon {
    const timeout = options.timeout || this.METADATA.TIMEOUT;
    url.searchParams.set('timeout', String(timeout));
    return {
      name: options.name || this.METADATA.NAME,
      manifestUrl: url.toString(),
      enabled: true,
      resources: this.METADATA.SUPPORTED_RESOURCES,
      timeout,
      preset: {
        id: '',
        type: this.METADATA.ID,
        options: options,
      },
      headers: {
        'User-Agent': this.METADATA.USER_AGENT,
      },
    };
  }
}
