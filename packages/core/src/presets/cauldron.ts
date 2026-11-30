import { Addon, Option, UserData, Stream, ParsedStream } from '../db/index.js';
import { baseOptions, Preset } from './preset.js';
import { constants, ServiceId } from '../utils/index.js';
import { config as appConfig } from '../config/index.js';
import { StreamParser } from '../parser/index.js';

class CauldronStreamParser extends StreamParser {
  // Cauldron sends seeders in behaviorHints; older versions only write them
  // in the description.
  protected override get seedersRegex(): RegExp | undefined {
    return /Seeds:\s*(\d+)/i;
  }

  // The description's first line is the torrent's name.
  protected override getTorrentTitle(
    stream: Stream,
    _currentParsedStream: ParsedStream
  ): string | undefined {
    const title = (stream.description || stream.title)?.split('\n')[0];
    return title?.trim() || undefined;
  }
}

export class CauldronPreset extends Preset {
  // Cauldron's provider names match these service IDs.
  static readonly supportedServices: ServiceId[] = [
    constants.REALDEBRID_SERVICE,
    constants.TORBOX_SERVICE,
    constants.ALLDEBRID_SERVICE,
    constants.PREMIUMIZE_SERVICE,
    constants.OFFCLOUD_SERVICE,
    constants.TORRIN_SERVICE,
  ];

  static override getParser(): typeof StreamParser {
    return CauldronStreamParser;
  }

  static override get METADATA() {
    const supportedResources = [constants.STREAM_RESOURCE];
    const urls = appConfig.presets.cauldron.url ?? [];

    const options: Option[] = baseOptions(
      'Cauldron',
      supportedResources,
      appConfig.presets.cauldron.defaultTimeout ??
        appConfig.presets.defaultTimeout,
      urls
    ).map((option) =>
      // Cauldron is self-hosted: without an instance set on this server,
      // the user has to give theirs.
      option.id === 'url' && urls.length === 0
        ? {
            ...option,
            name: 'Cauldron URL',
            description:
              'The URL of your Cauldron instance, e.g. https://cauldron.example.com. A full manifest.json URL is used as-is.',
            required: true,
            showInSimpleMode: true,
          }
        : option
    );

    options.push(
      {
        id: 'services',
        name: 'Services',
        showInSimpleMode: false,
        description:
          'Optionally override the services that are used. If not specified, then the services that are enabled and supported will be used.',
        type: 'multi-select',
        required: false,
        options: this.supportedServices.map((service) => ({
          value: service,
          label: constants.SERVICE_DETAILS[service].name,
        })),
        default: undefined,
        emptyIsUndefined: true,
      },
      {
        id: 'includeP2P',
        name: 'Include P2P',
        description: 'Include P2P results, even if a debrid service is enabled',
        type: 'boolean',
        default: false,
        showInSimpleMode: false,
      },
      {
        id: 'useMultipleInstances',
        name: 'Use Multiple Instances',
        description:
          'When using multiple services, use a different Cauldron addon for each service, rather than using one instance for all services',
        type: 'boolean',
        default: false,
        required: false,
        showInSimpleMode: false,
      },
      {
        id: 'streamMode',
        name: 'Stream Mode',
        description:
          'With several services in one instance: list each result once, through the first service that has it cached (Best), or once per service (All).',
        type: 'select',
        required: false,
        showInSimpleMode: false,
        default: 'best',
        options: [
          { label: 'Best', value: 'best' },
          { label: 'All', value: 'all' },
        ],
      },
      {
        id: 'mediaTypes',
        name: 'Media Types',
        description:
          'Limits this addon to the selected media types for streams. For example, selecting "Movie" means this addon will only be used for movie streams (if the addon supports them). Leave empty to allow all.',
        type: 'multi-select',
        required: false,
        showInSimpleMode: false,
        options: [
          { label: 'Movie', value: 'movie' },
          { label: 'Series', value: 'series' },
          { label: 'Anime', value: 'anime' },
        ],
        default: [],
      },
      {
        id: 'socials',
        name: '',
        description: '',
        type: 'socials',
        socials: [
          {
            id: 'github',
            url: 'https://github.com/wizaarddlabs/cauldron',
          },
        ],
      }
    );

    return {
      ID: 'cauldron',
      NAME: 'Cauldron',
      LOGO: 'https://raw.githubusercontent.com/wizaarddlabs/cauldron/refs/heads/main/app/web/static/cauldron.png',
      URL: urls,
      TIMEOUT:
        appConfig.presets.cauldron.defaultTimeout ??
        appConfig.presets.defaultTimeout,
      USER_AGENT:
        appConfig.presets.cauldron.defaultUserAgent ??
        appConfig.http.defaultUserAgent,
      SUPPORTED_SERVICES: this.supportedServices,
      DESCRIPTION:
        'Self-hosted torrent search that checks your debrid caches and resolves through them',
      OPTIONS: options,
      SUPPORTED_STREAM_TYPES: [
        constants.P2P_STREAM_TYPE,
        constants.DEBRID_STREAM_TYPE,
      ],
      SUPPORTED_RESOURCES: supportedResources,
    };
  }

  static async generateAddons(
    userData: UserData,
    options: Record<string, any>
  ): Promise<Addon[]> {
    // A full manifest URL (e.g. one made on Cauldron's own page) is used as-is.
    if (options?.url?.endsWith('/manifest.json')) {
      return [this.generateAddon(userData, options, [])];
    }

    const usableServices = this.getUsableServices(
      userData,
      options.services,
      options.name
    );
    // if no services are usable, use p2p
    if (!usableServices || usableServices.length === 0) {
      return [this.generateAddon(userData, options, [])];
    }

    const serviceIds = usableServices.map((service) => service.id);

    if (options.useMultipleInstances) {
      const addons = serviceIds.map((id) =>
        this.generateAddon(userData, options, [id])
      );
      if (options.includeP2P) {
        addons.push(this.generateAddon(userData, options, []));
      }
      return addons;
    }

    const addons = [this.generateAddon(userData, options, serviceIds)];
    if (options.includeP2P) {
      addons.push(this.generateAddon(userData, options, []));
    }
    return addons;
  }

  private static generateAddon(
    userData: UserData,
    options: Record<string, any>,
    services: ServiceId[]
  ): Addon {
    const customManifest = options.url?.endsWith('/manifest.json');
    return {
      name: options.name || this.METADATA.NAME,
      displayIdentifier: services
        .map((id) => constants.SERVICE_DETAILS[id].shortName)
        .join(' | '),
      identifier:
        services.length > 0
          ? services.length > 1
            ? 'multi'
            : constants.SERVICE_DETAILS[services[0]].shortName
          : customManifest
            ? undefined
            : 'p2p',
      manifestUrl: this.generateManifestUrl(userData, options, services),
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

  private static generateManifestUrl(
    userData: UserData,
    options: Record<string, any>,
    services: ServiceId[]
  ): string {
    let url: string | undefined =
      options.url && options.url !== 'undefined'
        ? options.url
        : this.DEFAULT_URL;
    if (!url) {
      throw new Error(
        `${options.name || this.METADATA.NAME} needs the URL of your Cauldron instance`
      );
    }
    if (url.endsWith('/manifest.json')) {
      return url;
    }
    url = url.replace(/\/+$/, '');

    // Cauldron reads this in place of a stored config ID. An empty
    // provider list means P2P streams.
    const config = {
      providers: services.map((service) => ({
        provider: service,
        api_key: this.getServiceCredential(service, userData),
      })),
      stream_mode: options.streamMode === 'all' ? 'all' : 'best',
    };

    return `${url}/${this.base64EncodeJSON(config, 'urlSafe')}/manifest.json`;
  }
}
