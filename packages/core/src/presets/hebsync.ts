import { Addon, Option, UserData } from '../db/index.js';
import { CacheKeyRequestOptions, Preset, baseOptions } from './preset.js';
import {
  constants,
  getSimpleTextHash,
  SUBTITLES_RESOURCE,
} from '../utils/index.js';
import { config as appConfig } from '../config/index.js';

const SITE = 'https://hebsync.vago.co.il';

export class HebSyncPreset extends Preset {
  static override get METADATA() {
    const supportedResources = [SUBTITLES_RESOURCE];

    const options: Option[] = [
      ...hebsyncBaseOptions(
        baseOptions(
          'HebSync',
          supportedResources,
          appConfig.presets.hebsync.defaultTimeout ??
            appConfig.presets.defaultTimeout,
          appConfig.presets.hebsync.url
        )
      ),
      {
        // A password, not a url: the personal link holds the person's sealed
        // debrid configuration, and only password options stay out of exported
        // templates.
        id: 'installLink',
        name: 'Personal link (optional)',
        description: `HebSync works without it. A personal link adds your own SubDL key, Gemini translation when there is no Hebrew subtitle, and, with TorBox or Real-Debrid, timing to the exact file when the player sends its name and size (each optional). Make it at [${SITE.replace('https://', '')}/configure](${SITE}/configure): choose the manual option, press Copy link, and paste it here.`,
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
        'Hebrew subtitles from Wizdom, Ktuvit and OpenSubtitles (plus SubDL with your own key), timed to the file you are playing, with right-to-left punctuation fixed.',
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
      resources: [SUBTITLES_RESOURCE],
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

  static override getCacheKey(
    options: CacheKeyRequestOptions
  ): string | undefined {
    return hebsyncCacheKey(options);
  }

  private static generateManifestUrl(options: Record<string, any>): string {
    return hebsyncManifestUrl(options, this.DEFAULT_URL);
  }
}

const linkError = (name: string) =>
  `${name}: the personal link should be a full https:// address ending in /manifest.json, from ${SITE}/configure`;

/**
 * The base options without a Resources picker (HebSync is subtitles-only, and
 * a personal link also serves streams). The URL override becomes a password
 * option: exports drop only those, and a personal link can reach the URL field
 * by batch edit or import without passing through hebsyncManifestUrl.
 */
export function hebsyncBaseOptions(options: Option[]): Option[] {
  return options
    .filter((option) => option.id !== 'resources')
    .map((option) =>
      option.id === 'url'
        ? // Also replaces the select-with-custom picker baseOptions builds when
          // HEBSYNC_URL lists several URLs; the override is then typed in.
          {
            ...option,
            type: 'password',
            options: undefined,
            default: undefined,
            showInSimpleMode: false,
          }
        : option
    );
}

/**
 * The wrapper finds the resource base by cutting the whole URL at its last
 * '/', so a slash in the query or fragment would land resource paths inside it.
 */
function tidyQuery(url: URL): void {
  url.search = url.search.replaceAll('/', '%2F');
  url.hash = '';
}

/**
 * The manifest HebSync is called at: the personal link when given, otherwise
 * the URL override or the configured default, with `/manifest.json` added only
 * when its path lacks it (a query string is kept). The URL field is always
 * checked, since it is exported even when the personal link is used.
 */
export function hebsyncManifestUrl(
  options: Record<string, any>,
  defaultUrl: string
): string {
  const name = options.name || 'HebSync';
  let url: URL;
  try {
    // HEBSYNC_URL may be set but empty, leaving no default URL.
    url = new URL(String(options.url || defaultUrl || SITE));
  } catch {
    throw new Error(
      `${name}: the URL should be a full address, such as ${SITE}`
    );
  }
  if (!url.pathname.endsWith('/manifest.json')) {
    url.pathname = url.pathname.replace(/\/?$/, '/manifest.json');
  }
  tidyQuery(url);
  // A personal link (/u/<sealed config>/manifest.json) here would survive
  // exported templates, which only drop password options. Checked even when
  // a personal link is also given, after decoding so %75 or %2F can't hide it,
  // and case-insensitively because HebSync's routes are. A public instance
  // mounted at /u (/u/manifest.json) is fine; /u/<anything>/... is not.
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    throw new Error(
      `${name}: the URL should be a full address, such as ${SITE}`
    );
  }
  const segments = path.split('/');
  if (
    segments.some(
      (segment, i) => segment.toLowerCase() === 'u' && i < segments.length - 2
    )
  ) {
    throw new Error(
      `${name}: put your personal link in the Personal link field, which is kept out of exported settings (the URL field can't contain a /u/<config>/ path).`
    );
  }
  const link = String(options.installLink ?? '').trim();
  if (!link) return url.toString();
  let personal: URL;
  try {
    personal = new URL(link);
  } catch {
    throw new Error(linkError(name));
  }
  if (
    personal.protocol !== 'https:' ||
    !personal.pathname.endsWith('/manifest.json')
  ) {
    throw new Error(linkError(name));
  }
  tidyQuery(personal);
  return personal.toString();
}

/**
 * With a personal link, cache and lock keys use its hash, so the link itself
 * is never stored as a key while each person's results stay apart. The public
 * manifest URL holds nothing secret and keeps the default key.
 */
export function hebsyncCacheKey({
  resource,
  type,
  id,
  options,
  extras,
}: CacheKeyRequestOptions): string | undefined {
  const link = String(options.installLink ?? '').trim();
  if (!link) return undefined;
  return `hebsync-${resource}-${type}-${id}-${extras ?? ''}-${getSimpleTextHash(link)}`;
}
