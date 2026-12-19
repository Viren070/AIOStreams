import { NewznabPreset } from './newznab.js';
import { constants, ServiceId } from '../utils/index.js';
import { Option, UserData } from '../db/index.js';
import { appConfig } from '../utils/index.js';

export class NZBHydraPreset extends NewznabPreset {
  static override get METADATA() {
    const supportedResources = [constants.STREAM_RESOURCE];
    const supportedServices = [
      constants.TORBOX_SERVICE,
      constants.PREMIUMIZE_SERVICE,
      constants.NZBDAV_SERVICE,
      constants.ALTMOUNT_SERVICE,
      constants.NNTP_SERVICE,
      constants.STREMTHRU_NEWZ_SERVICE,
      constants.AIOSTREAMS_SERVICE,
    ] as ServiceId[];
    const options: Option[] = [
      {
        id: 'name',
        name: 'Name',
        description: 'What to call this addon',
        type: 'string',
        required: true,
        default: 'NZBHydra',
      },
      {
        id: 'timeout',
        name: 'Timeout (ms)',
        description: 'The timeout for this addon',
        type: 'number',
        default: appConfig.builtins.nzbhydra.timeout,
        constraints: {
          min: appConfig.userLimits.timeouts.minTimeout,
          max: appConfig.userLimits.timeouts.maxTimeout,
          forceInUi: false,
        },
      },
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

      ...(appConfig.builtins.nzbhydra.url && appConfig.builtins.nzbhydra.apiKey
        ? [
            {
              id: 'notRequiredNote',
              name: '',
              description:
                'This instance has a preconfigured NZBHydra instance. You do not need to set the NZBHydra URL and API Key below. ',
              type: 'alert',
              intent: 'info',
            } as const,
          ]
        : []),
      {
        id: 'api',
        name: 'NZBHydra Endpoint',
        description: '',
        type: 'nab-endpoint',
        nab: { namespace: 'newznab', preset: 'nzbhydra' },
        required:
          !appConfig.builtins.nzbhydra.url ||
          !appConfig.builtins.nzbhydra.apiKey,
        subOptions: [
          {
            id: 'url',
            name: 'NZBHydra URL',
            description:
              'The base URL of your NZBHydra instance, e.g. `http://localhost:5076`. Premiumize only gets results whose NZB links use HTTPS.',
            type: 'url',
            required:
              !appConfig.builtins.nzbhydra.url ||
              !appConfig.builtins.nzbhydra.apiKey,
          },
          {
            id: 'apiKey',
            name: 'API Key',
            description:
              'The password for the NZBHydra API. This is used to authenticate with the NZBHydra endpoint.',
            type: 'password',
            required:
              !appConfig.builtins.nzbhydra.url ||
              !appConfig.builtins.nzbhydra.apiKey,
          },
        ],
      },
      {
        id: 'proxyAuth',
        name: 'AIOStreams Proxy Auth',
        description: `Provide a username:password pair from the \`AIOSTREAMS_AUTH\` environment variable to use for proxying the NZB.`,
        type: 'password',
        required: false,
      },
      {
        id: 'searchMode',
        name: 'Search Mode',
        description:
          '`Auto` searches by ID (TVDB/IMDb/TMDB + season/episode) when the indexer supports it; `Forced Query` always searches by title text instead. **Note**: `Both` creates two separate addons, one per mode.',
        type: 'select',
        required: false,
        showInSimpleMode: false,
        default: 'query',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Forced Query', value: 'query' },
          { label: 'Both', value: 'both' },
        ],
      },
      {
        id: 'seasonEpisodeStrategy',
        name: 'Season/Episode Search Strategy',
        description:
          "Controls whether series searches in `Auto` mode query at the episode level, the season level, or both - useful for private trackers where season packs replace individual episodes. A season-level search may return season packs, individual episodes, or both, depending on the indexer. `Dynamic` decides based on whether the season is still airing. Pair with `Season/Episode Matching` in Filters to filter out results that don't match.",
        type: 'select',
        required: false,
        showInSimpleMode: false,
        default: 'episode',
        options: [
          { label: 'Episode', value: 'episode' },
          { label: 'Season', value: 'season' },
          { label: 'Dynamic (Season Preferred)', value: 'dynamic' },
          {
            label: 'Episode First, Season Fallback',
            value: 'episodeFirst',
          },
        ],
      },
      {
        id: 'initialLimit',
        name: 'Initial Result Limit',
        description:
          'When performing a search, NZBHydra may limit the number of results returned. This option allows you to set a limit to request more results upfront.',
        type: 'number',
        default: 250,
        constraints: {
          min: 1,
          max: 10000,
          forceInUi: false,
        },
      },
      {
        id: 'paginate',
        name: 'Paginate Results',
        description:
          'Enabling this option will make the addon paginate through all available results to provide a more comprehensive set of results. Enabling this can increase the time taken to return results, some endpoints may not support pagination, and this will also increase the number of requests.',
        type: 'boolean',
        default: false,
        showInSimpleMode: false,
      },
      {
        id: 'useMultipleInstances',
        name: 'Use Multiple Instances',
        description:
          'Newznab supports multiple services in one instance of the addon - which is used by default. If this is enabled, then the addon will be created for each service.',
        type: 'boolean',
        default: false,
        showInSimpleMode: false,
      },
    ];

    return {
      ID: 'nzbhydra',
      NAME: 'NZBHydra',
      LOGO: 'https://raw.githubusercontent.com/theotherp/nzbhydra2/refs/heads/master/misc/images/favicons/favicon196.png',
      URL: [`${appConfig.bootstrap.internalUrl}/builtins/newznab`],
      TIMEOUT:
        appConfig.builtins.nzbhydra.timeout ?? appConfig.presets.defaultTimeout,
      USER_AGENT: appConfig.http.defaultUserAgent,
      SUPPORTED_SERVICES: supportedServices,
      DESCRIPTION: 'An addon to get usenet results from a NZBHydra instance.',
      OPTIONS: options,
      SUPPORTED_STREAM_TYPES: [constants.USENET_STREAM_TYPE],
      SUPPORTED_RESOURCES: supportedResources,
      BUILTIN: true,
    };
  }

  protected static generateManifestUrl(
    userData: UserData,
    services: ServiceId[],
    options: Record<string, any>
  ) {
    let nzbhydraUrl = undefined;
    let nzbhydraApiKey = undefined;

    if (options.api?.url || options.api?.apiKey) {
      nzbhydraUrl = options.api.url;
      nzbhydraApiKey = options.api.apiKey;
    } else {
      nzbhydraUrl = appConfig.builtins.nzbhydra.url;
      nzbhydraApiKey = appConfig.builtins.nzbhydra.apiKey;
    }

    if (!nzbhydraUrl || !nzbhydraApiKey) {
      throw new Error('NZBHydra URL and API Key are required');
    }

    const config = {
      ...this.getBaseConfig(userData, services),
      url: nzbhydraUrl,
      // always a base url, since NZBHydra only ever serves its api at /api
      apiPath: '/api',
      apiKey: nzbhydraApiKey,
      proxyAuth: options.proxyAuth,
      forceQuerySearch: options.forceQuerySearch ?? true,
      forceInitialLimit: options.initialLimit ?? 250,
      paginate: options.paginate ?? false,
      seasonEpisodeStrategy: options.seasonEpisodeStrategy ?? 'episode',
    };

    const configString = this.base64EncodeJSON(config, 'urlSafe');
    return `${this.DEFAULT_URL}/${configString}/manifest.json`;
  }
}
