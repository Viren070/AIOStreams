import { Addon, Option, UserData } from '../db/index.js';
import { Preset, baseOptions } from './preset.js';
import { constants, SUBTITLES_RESOURCE } from '../utils/index.js';
import { config as appConfig } from '../config/index.js';

const SITE = 'https://hebsync.vago.co.il';

export class HebSyncPreset extends Preset {
  static override get METADATA() {
    const supportedResources = [SUBTITLES_RESOURCE];

    const options: Option[] = [
      ...baseOptions(
        'HebSync',
        supportedResources,
        appConfig.presets.hebsync.defaultTimeout ??
          appConfig.presets.defaultTimeout,
        appConfig.presets.hebsync.url
      ),
      {
        // A password, not a url: the personal link holds the person's sealed
        // debrid configuration, and only password options stay out of exported
        // templates.
        id: 'installLink',
        name: 'Personal link (optional)',
        description: `HebSync works without it. For timing to the exact TorBox or Real-Debrid file, and optional Gemini translation, make your link at [${SITE.replace('https://', '')}/configure](${SITE}/configure), choose the manual option, press Copy link, and paste it here.`,
        type: 'password',
        required: false,
      },
      {
        id: 'socials',
        name: '',
        description: '',
        type: 'socials',
        socials: [
          { id: 'website', url: `${SITE}/configure` },
          { id: 'github', url: 'https://github.com/gvago/hebsync' },
        ],
      },
    ];

    return {
      ID: 'hebsync',
      NAME: 'HebSync',
      LOGO: `${SITE}/logo.png`,
      URL: appConfig.presets.hebsync.url,
      TIMEOUT:
        appConfig.presets.hebsync.defaultTimeout ??
        appConfig.presets.defaultTimeout,
      USER_AGENT:
        appConfig.presets.hebsync.defaultUserAgent ??
        appConfig.http.defaultUserAgent,
      SUPPORTED_SERVICES: [],
      DESCRIPTION:
        'Hebrew subtitles from Wizdom, Ktuvit, OpenSubtitles and SubDL, timed to the file you are playing, with right-to-left punctuation fixed.',
      OPTIONS: options,
      SUPPORTED_STREAM_TYPES: [],
      SUPPORTED_RESOURCES: supportedResources,
      CATEGORY: constants.PresetCategory.SUBTITLES,
    };
  }

  static async generateAddons(
    userData: UserData,
    options: Record<string, any>
  ): Promise<Addon[]> {
    return [this.generateAddon(userData, options)];
  }

  private static generateAddon(
    userData: UserData,
    options: Record<string, any>
  ): Addon {
    return {
      name: options.name || this.METADATA.NAME,
      manifestUrl: this.generateManifestUrl(options),
      enabled: true,
      library: false,
      // Subtitles only: a personal link also relists the person's streams, which
      // AIOStreams already gets from their own stream addons.
      // An empty list would mean every resource to buildResources, so it falls
      // back to subtitles too.
      resources: options.resources?.length
        ? options.resources
        : this.METADATA.SUPPORTED_RESOURCES,
      timeout: options.timeout || this.METADATA.TIMEOUT,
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

  private static generateManifestUrl(options: Record<string, any>): string {
    const link = String(options.installLink ?? '').trim();
    if (link) {
      let url: URL;
      try {
        url = new URL(link);
      } catch {
        throw new Error(
          `${options.name || 'HebSync'}: the personal link should be a full https:// address ending in /manifest.json, from ${SITE}/configure`
        );
      }
      if (
        url.protocol !== 'https:' ||
        !url.pathname.endsWith('/manifest.json')
      ) {
        throw new Error(
          `${options.name || 'HebSync'}: the personal link should be a full https:// address ending in /manifest.json, from ${SITE}/configure`
        );
      }
      return url.toString();
    }
    if (options.url?.endsWith('/manifest.json')) {
      return options.url;
    }
    // HEBSYNC_URL may be set but empty, leaving no default URL.
    const host = (options.url || this.DEFAULT_URL || SITE).replace(/\/$/, '');
    return `${host}/manifest.json`;
  }
}
