import {
  Addon,
  Option,
  PresetMetadata,
  Stream,
  ParsedStream,
  UserData,
} from '../db/index.js';
import { Preset } from './preset.js';
import { StreamParser, getRegexForTextAfterEmojis } from '../parser/index.js';
import { appConfig, constants } from '../utils/index.js';

const TITLE_LINE = getRegexForTextAfterEmojis(['📄', '📦']);
const PACK_SIZE = /💾\s*(\d+(?:\.\d+)?\s?(?:KB|MB|GB|TB))\s*\(pack\)/i;

function matchLine(stream: Stream, regex: RegExp): string | undefined {
  return stream.description?.match(regex)?.[1]?.trim() || undefined;
}

class ScrapistStreamParser extends StreamParser {
  // Scrapist starts the description with the release name: after 📄 for a
  // single file, or after 📦 for a pack, whose size line then ends in
  // "(pack)" and holds the whole pack's size. Title matching needs a
  // filename, so a pack's name stays the filename.
  protected override getFilename(
    stream: Stream,
    _currentParsedStream: ParsedStream
  ): string | undefined {
    return stream.behaviorHints?.filename || matchLine(stream, TITLE_LINE);
  }

  protected override getSize(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    if (
      !stream.behaviorHints?.videoSize &&
      PACK_SIZE.test(stream.description ?? '')
    ) {
      return undefined;
    }
    return super.getSize(stream, currentParsedStream);
  }

  protected override getFolderSize(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): number | undefined {
    const packSize = stream.description?.match(PACK_SIZE)?.[1];
    return packSize
      ? this.calculateBytesFromSizeString(packSize)
      : super.getFolderSize(stream, currentParsedStream);
  }

  protected override getTorrentTitle(
    stream: Stream,
    _currentParsedStream: ParsedStream
  ): string | undefined {
    return matchLine(stream, TITLE_LINE);
  }
}

export class ScrapistPreset extends Preset {
  static override getParser(): typeof StreamParser {
    return ScrapistStreamParser;
  }

  static override get METADATA(): PresetMetadata {
    const supportedResources = [
      constants.STREAM_RESOURCE,
      constants.CATALOG_RESOURCE,
      constants.META_RESOURCE,
    ];

    const options: Option[] = [
      {
        id: 'name',
        name: 'Name',
        description: 'What to call this addon',
        type: 'string',
        required: true,
        default: 'Scrapist',
      },
      {
        id: 'manifestUrl',
        name: 'Manifest URL',
        description:
          'Scrapist is set up on your account at [scrapist.tv](https://scrapist.tv), where you connect your debrid service and choose your Live TV categories. On the Install tab, choose Copy link and paste it here. The link is private: it ends in /manifest.json and works without a password.',
        type: 'url',
        required: true,
      },
      {
        id: 'timeout',
        name: 'Timeout (ms)',
        description: 'The timeout for this addon',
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
        id: 'resources',
        name: 'Resources',
        description:
          'Optionally override the resources to use. Catalogs and metadata are only used for Live TV.',
        type: 'multi-select',
        required: false,
        showInSimpleMode: false,
        default: supportedResources,
        options: supportedResources.map((resource) => ({
          label: constants.RESOURCE_LABELS[resource],
          value: resource,
        })),
      },
      {
        id: 'mediaTypes',
        name: 'Media Types',
        description:
          'Limits this addon to the selected media types for streams. For example, selecting "Movie" means this addon will only be used for movie streams (if the addon supports them). Leave empty to allow all.',
        type: 'multi-select',
        required: false,
        options: [
          { label: 'Movie', value: 'movie' },
          { label: 'Series', value: 'series' },
          { label: 'Anime', value: 'anime' },
        ],
        default: [],
        showInSimpleMode: false,
      },
      {
        id: 'socials',
        name: '',
        description: '',
        type: 'socials',
        socials: [
          { id: 'website', url: 'https://scrapist.tv' },
          { id: 'discord', url: 'https://discord.gg/3ZnsHXDRMp' },
        ],
      },
    ];

    return {
      ID: 'scrapist',
      NAME: 'Scrapist',
      DESCRIPTION:
        'Movies and series through your own debrid service from many sources at once, plus Live TV. Needs a Scrapist account.',
      LOGO: 'https://scrapist.tv/addon/scrapist.png',
      URL: [],
      TIMEOUT: appConfig.presets.defaultTimeout,
      USER_AGENT: appConfig.http.defaultUserAgent,
      SUPPORTED_SERVICES: [
        constants.REALDEBRID_SERVICE,
        constants.TORBOX_SERVICE,
        constants.PREMIUMIZE_SERVICE,
        constants.ALLDEBRID_SERVICE,
        constants.DEBRIDLINK_SERVICE,
        constants.OFFCLOUD_SERVICE,
        constants.PUTIO_SERVICE,
      ],
      SUPPORTED_RESOURCES: supportedResources,
      SUPPORTED_STREAM_TYPES: [
        constants.DEBRID_STREAM_TYPE,
        constants.LIVE_STREAM_TYPE,
      ],
      CATEGORY: constants.PresetCategory.STREAMS,
      OPTIONS: options,
    };
  }

  static async generateAddons(
    userData: UserData,
    options: Record<string, any>
  ): Promise<Addon[]> {
    let manifestUrl: URL;
    try {
      manifestUrl = new URL(options.manifestUrl);
    } catch {
      throw new Error(
        `${options.name} has an invalid Manifest URL. It must be a valid link to a manifest.json`
      );
    }
    if (!manifestUrl.pathname.endsWith('/manifest.json')) {
      throw new Error(
        `${options.name} has an invalid Manifest URL. It must be a valid link to a manifest.json`
      );
    }
    return [this.generateAddon(userData, options)];
  }

  private static generateAddon(
    userData: UserData,
    options: Record<string, any>
  ): Addon {
    return {
      name: options.name || this.METADATA.NAME,
      manifestUrl: options.manifestUrl,
      enabled: true,
      mediaTypes: options.mediaTypes || [],
      resources: options.resources || this.METADATA.SUPPORTED_RESOURCES,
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
}
