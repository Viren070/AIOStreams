import { Addon, Option, UserData } from '../db/index.js';
import { baseOptions, Preset } from './preset.js';
import { constants, ServiceId } from '../utils/index.js';
import { config as appConfig } from '../config/index.js';

export class IlCorsaroViolaPreset extends Preset {
  static override get METADATA() {
    const supportedServices: ServiceId[] = [
      constants.REALDEBRID_SERVICE,
      constants.TORBOX_SERVICE,
      constants.ALLDEBRID_SERVICE,
    ];

    const supportedResources = [constants.STREAM_RESOURCE];

    const options: Option[] = [
      ...baseOptions(
        'IlCorsaroViola',
        supportedResources,
        appConfig.presets.ilCorsaroViola.defaultTimeout ??
          appConfig.presets.defaultTimeout,
        appConfig.presets.ilCorsaroViola.url ?? undefined
      ),
      {
        id: 'services',
        name: 'Services',
        description:
          'Optionally override the services that are used. If not specified, then the services that are enabled and supported will be used.',
        type: 'multi-select',
        required: false,
        showInSimpleMode: false,
        options: supportedServices.map((service) => ({
          value: service,
          label: constants.SERVICE_DETAILS[service].name,
        })),
        default: undefined,
        emptyIsUndefined: true,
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
        id: 'useCachedResultsOnly',
        name: 'Use Cached Results Only',
        description:
          'Only show results that are already cached on your debrid service.',
        type: 'boolean',
        default: false,
        showInSimpleMode: false,
      },
      {
        id: 'useMultipleInstances',
        name: 'Use Multiple Instances',
        description:
          'When using multiple services, use a different IlCorsaroViola addon for each service, rather than using one instance for all services',
        type: 'boolean',
        default: false,
        required: true,
        showInSimpleMode: false,
      },
      {
        id: 'socials',
        name: '',
        description: '',
        type: 'socials',
        socials: [
          {
            id: 'website',
            url: 'https://stremio-addons.net/addons/ilcorsaroviola',
          },
        ],
      },
    ];

    return {
      ID: 'ilCorsaroViola',
      NAME: 'IlCorsaroViola',
      LOGO: 'https://i.imgur.com/kZK4KKS.png',
      URL: appConfig.presets.ilCorsaroViola.url,
      TIMEOUT:
        appConfig.presets.ilCorsaroViola.defaultTimeout ??
        appConfig.presets.defaultTimeout,
      USER_AGENT:
        appConfig.presets.ilCorsaroViola.defaultUserAgent ??
        appConfig.http.defaultUserAgent,
      SUPPORTED_SERVICES: supportedServices,
      DESCRIPTION:
        'Torrent streams from its own database and public indexers, in English, Italian and other European languages, with or without a debrid service.',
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
    if (options?.url?.endsWith('/manifest.json')) {
      return [this.generateAddon(userData, options, [])];
    }

    const usableServices = this.getUsableServices(
      userData,
      options.services,
      options.name
    );

    if (!usableServices || usableServices.length === 0) {
      return [this.generateAddon(userData, options, [])];
    }

    if (options?.useMultipleInstances) {
      return usableServices.map((service) =>
        this.generateAddon(userData, options, [service.id])
      );
    }

    return [
      this.generateAddon(
        userData,
        options,
        usableServices.map((service) => service.id)
      ),
    ];
  }

  private static generateAddon(
    userData: UserData,
    options: Record<string, any>,
    services: ServiceId[]
  ): Addon {
    return {
      name: options.name || this.METADATA.NAME,
      displayIdentifier: services
        .map((s) => constants.SERVICE_DETAILS[s].shortName)
        .join(' | '),
      identifier:
        services.length > 0
          ? services.length > 1
            ? 'multi'
            : constants.SERVICE_DETAILS[services[0]].shortName
          : options.url?.endsWith('/manifest.json')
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
  ) {
    let url = options.url || this.DEFAULT_URL;
    if (url.endsWith('/manifest.json')) {
      return url;
    }
    url = url.replace(/\/$/, '');

    const mediaTypes: string[] = options.mediaTypes || [];
    const config: Record<string, any> = {
      tmdb_key: userData.tmdbApiKey || appConfig.metadata.tmdb.apiKey || '',
      aiostreams_mode: true,
      anime_enabled: mediaTypes.length === 0 || mediaTypes.includes('anime'),
    };

    if (services.length > 0 && options.useCachedResultsOnly) {
      config.only_debrid_cache = true;
    }
    if (services.includes(constants.REALDEBRID_SERVICE)) {
      config.use_rd = true;
      config.rd_key = this.getServiceCredential(
        constants.REALDEBRID_SERVICE,
        userData
      );
    }
    if (services.includes(constants.TORBOX_SERVICE)) {
      config.use_torbox = true;
      config.torbox_key = this.getServiceCredential(
        constants.TORBOX_SERVICE,
        userData
      );
    }
    if (services.includes(constants.ALLDEBRID_SERVICE)) {
      const key = this.getServiceCredential(
        constants.ALLDEBRID_SERVICE,
        userData
      );
      config.use_alldebrid = true;
      config.alldebrid_key = key;
      config.ad_key = key;
    }

    return `${url}/${this.base64EncodeJSON(config, 'urlSafe')}/manifest.json`;
  }
}
