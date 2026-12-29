import { z } from 'zod';
import {
  boolOrList,
  byteSize,
  commaSeparatedList,
  optionalPositiveInt,
  positiveInt,
  seconds,
  serviceTimeMap,
  urlOrUrlList,
  urlString,
} from './helpers.js';
import type { RuntimeConfigSection } from '../types.js';

const urlListRequired = urlOrUrlList
  .refine((urls) => urls.length > 0, {
    message: 'At least one URL is required',
  })
  .refine((urls) => urls.every((url) => /^https?:/i.test(url)), {
    message: 'URLs must start with http:// or https://',
  });

const titleLangSpecs = z
  .union([z.array(z.string()), z.string().transform((s) => s.split(','))])
  .transform((specs) =>
    specs.map((t) => t.trim().toLowerCase()).filter(Boolean)
  );

const titleLangMap = z.union([
  z
    .record(z.string(), titleLangSpecs)
    .transform((rec) =>
      Object.fromEntries(
        Object.entries(rec).map(([k, v]) => [k.trim().toLowerCase(), v])
      )
    ),
  z.string().transform((value) => {
    const out: Record<string, string[]> = {};
    if (!value.trim()) return out;
    let currentKey: string | null = null;
    for (const token of value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)) {
      const colon = token.indexOf(':');
      if (colon !== -1) {
        currentKey = token.slice(0, colon).trim().toLowerCase();
        const first = token
          .slice(colon + 1)
          .trim()
          .toLowerCase();
        if (currentKey) out[currentKey] = first ? [first] : [];
      } else if (currentKey) {
        out[currentKey].push(token.toLowerCase());
      }
    }
    return out;
  }),
]);

const httpProxyMap = z.union([
  z.strictObject({
    torznab: z.string().optional(),
    newznab: z.string().optional(),
  }),
  z.string().transform((value, ctx) => {
    const out: Record<string, string> = {};
    if (!value.trim()) return out;
    for (const entry of value
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean)) {
      const colon = entry.indexOf(':');
      if (colon === -1) {
        ctx.addIssue({
          code: 'custom',
          message: `Invalid HTTP proxy entry: "${entry}"`,
        });
        return z.NEVER;
      }
      const k = entry.slice(0, colon).trim();
      const v = entry.slice(colon + 1).trim();
      if (k !== 'torznab' && k !== 'newznab') {
        ctx.addIssue({
          code: 'custom',
          message: `Invalid key "${k}". Must be torznab or newznab.`,
        });
        return z.NEVER;
      }
      if (!z.url().validate(v)) {
        ctx.addIssue({ code: 'custom', message: `Invalid URL: "${v}"` });
        return z.NEVER;
      }
      out[k] = v;
    }
    return out;
  }),
]);

const debridStore = z.enum(['redis', 'sql', 'memory']);

const Hour = 3600;
const Day = 24 * Hour;
const Week = 7 * Day;

// Byte-size units (base-10, matching the `byteSize` helper + frontend SizeField).
const MB = 1000 * 1000;
const GB = 1000 * MB;

/**
 * Built-in addons.
 */
export const builtinsSchema = {
  stremthru: {
    url: {
      schema: urlString,
      default: 'https://stremthru.13377001.xyz',
      label: 'StremThru URL',
      description:
        'Base URL of the StremThru instance used by the built-in addons.',
      env: 'BUILTIN_STREMTHRU_URL',
      requiresRestart: false,
      secret: false,
    },
    torboxUsenetViaStremthru: {
      schema: z.boolean(),
      default: false,
      label: 'Torbox usenet via StremThru',
      description:
        'Route Torbox usenet operations entirely through StremThru rather than the Torbox API.',
      env: 'TORBOX_USENET_VIA_STREMTHRU',
      requiresRestart: true,
      secret: false,
    },
  },
  debrid: {
    instantAvailabilityCacheTtl: {
      schema: seconds,
      default: 1800,
      label: 'Instant availability cache TTL (s)',
      description: 'Cache TTL for instant-availability checks.',
      env: 'BUILTIN_DEBRID_INSTANT_AVAILABILITY_CACHE_TTL',
      requiresRestart: false,
      secret: false,
    },
    playbackLinkCacheTtl: {
      schema: seconds,
      default: 3600,
      label: 'Playback link cache TTL (s)',
      description: 'Cache TTL for resolved playback links.',
      env: 'BUILTIN_DEBRID_PLAYBACK_LINK_CACHE_TTL',
      requiresRestart: false,
      secret: false,
    },
    errorCacheTtl: {
      schema: seconds,
      default: 3600,
      label: 'Error cache TTL (s)',
      description:
        'How long content-level failures (e.g. download status = failed/invalid) are cached globally to suppress retries.',
      env: 'BUILTIN_DEBRID_ERROR_CACHE_TTL',
      requiresRestart: false,
      secret: false,
    },
    libraryCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'Library cache TTL (s)',
      description: 'Cache TTL for library list results (listMagnets/listNzbs).',
      env: 'BUILTIN_DEBRID_LIBRARY_CACHE_TTL',
      requiresRestart: false,
      secret: false,
    },
    libraryStaleThreshold: {
      schema: seconds,
      default: 600,
      label: 'Library stale threshold (s)',
      description:
        'Time after which cached library data is treated as stale (background refresh while serving cached data).',
      env: 'BUILTIN_DEBRID_LIBRARY_STALE_THRESHOLD',
      requiresRestart: false,
      secret: false,
    },
    libraryPageLimit: {
      schema: positiveInt,
      default: 1,
      label: 'Library page limit',
      description: 'Maximum pages fetched per listMagnets / listNzbs request.',
      env: 'BUILTIN_DEBRID_LIBRARY_PAGE_LIMIT',
      requiresRestart: false,
      secret: false,
    },
    libraryPageSize: {
      schema: positiveInt,
      default: 500,
      label: 'Library page size',
      description:
        'Maximum items per page when listing library items. StremThru caps at 500, Torbox at 1000.',
      env: 'BUILTIN_DEBRID_LIBRARY_PAGE_SIZE',
      requiresRestart: false,
      secret: false,
    },
    metadataStore: {
      schema: debridStore.nullable(),
      default: null,
      label: 'Metadata store',
      description:
        'Backend used to persist debrid metadata. Defaults to the platform-default when unset.',
      env: 'BUILTIN_DEBRID_METADATA_STORE',
      requiresRestart: true,
      secret: false,
    },
    fileinfoStore: {
      schema: z.union([z.boolean(), debridStore]),
      default: true,
      label: 'Fileinfo store',
      description:
        'Backend (or `true`/`false`) used for the debrid fileinfo store.',
      env: 'BUILTIN_DEBRID_FILEINFO_STORE',
      requiresRestart: true,
      secret: false,
    },
    playbackLinkValidity: {
      schema: seconds,
      default: Day,
      label: 'Playback link validity (s)',
      description:
        'How long a generated playback link is treated as valid (seconds).',
      env: 'BUILTIN_PLAYBACK_LINK_VALIDITY',
      requiresRestart: false,
      secret: false,
    },
    downloadPollInterval: {
      schema: serviceTimeMap,
      default: {
        nzbdav: 2000,
        altmount: 2000,
        stremthru_newz: 2000,
        '*': 10000,
      } as Record<string, number>,
      label: 'Download poll intervals (ms)',
      description:
        'Per-service download-status poll interval. Env shape: `service:duration,...`. Wildcard `*` covers unlisted services.',
      env: 'BUILTIN_DOWNLOAD_POLL_INTERVAL',
      requiresRestart: false,
      secret: false,
    },
    downloadMaxWaitTime: {
      schema: serviceTimeMap,
      default: {
        nzbdav: 90000,
        altmount: 90000,
        stremthru_newz: 90000,
        '*': 120000,
      } as Record<string, number>,
      label: 'Download max wait times (ms)',
      description:
        'Per-service maximum wait time before timing out a download check. Env shape: `service:duration,...`.',
      env: 'BUILTIN_DOWNLOAD_MAX_WAIT_TIME',
      requiresRestart: false,
      secret: false,
    },
  },
  scrape: {
    withAllTitles: {
      schema: boolOrList,
      default: false,
      label: 'Scrape with alternative titles',
      description: {
        ui: 'Use alternative titles when scraping built-in addons. Either a boolean or a comma-separated hostname list.',
        env: 'By default, built-in addons only use the primary title for text-based queries. `true` enables all alternative titles for every indexer; `false` (default) uses the primary title only; a comma-separated hostname list (e.g. `jackett,knaben.org`) enables it only for those indexers.',
      },
      deprecated:
        'Superseded by "Title languages" (`BUILTIN_SCRAPE_TITLE_LANGUAGES`), which controls titles per indexer.',
      env: 'BUILTIN_SCRAPE_WITH_ALL_TITLES',
      requiresRestart: false,
      secret: false,
    },
    titleLanguages: {
      schema: titleLangMap,
      default: {} as Record<string, string[]>,
      label: 'Title languages',
      description: {
        ui:
          'Control which titles built-in addons use for text-based queries, per indexer. ' +
          'Keys are matched in priority order: exact indexer hostname (e.g. `my-indexer.com`), auto-extracted indexer name (Jackett/NZBHydra2), addon ID (`newznab`, `torznab`, `easynews`, `knaben`, `prowlarr`, `torrent-galaxy`), then `*` as the fallback for everything else. ' +
          'Each value is one or more comma-separated specs: `default` (primary/English-style title), `all` (all alternative titles up to the title limit), `original` (TMDB original-language title), `scene` (scene-release titles from the scene mappings), or an ISO 639-1 code (e.g. `de`, `fr`). ' +
          'Only the highest-priority matching key applies; duplicates are removed and the primary title is always kept as a fallback. ' +
          'Example: `*` = `default,original` queries every indexer with the primary and TMDB original-language titles.',
        env:
          'Fine-grained alternative-title control, per indexer hostname, indexer name, or addon type. ' +
          'Format: `<key>:<spec>[,<spec>...][,<key>:<spec>...]`. ' +
          'Keys (checked in priority order): exact indexer hostname (e.g. `my-indexer.com`); auto-extracted indexer name (Jackett `/api/v2.0/indexers/<name>/...`, NZBHydra2 `?indexers=<name>`); addon-id (`newznab`, `torznab`, `easynews`, `knaben`, `prowlarr`, `torrent-galaxy`); `*` wildcard fallback. ' +
          'Specs: `default` (primary/English-style title), `all` (all alternative titles up to BUILTIN_SCRAPE_TITLE_LIMIT), `original` (TMDB original-language title), `scene` (scene-release titles from the scene mappings), `<lang>` (ISO 639-1 code, e.g. `de`, `fr`). ' +
          'Multiple specs under one key are combined (duplicates removed); only the highest-priority matching key applies; always falls back to the primary title. ' +
          'Examples: `*:default,original` — every indexer gets default + TMDB original-language title. `*:default,newznab:default,original,de` — newznab indexers query English + original + German, others English only. `*:default,germanindexer.com:de,default` — germanindexer.com queries German + English, all others English only.',
      },
      env: 'BUILTIN_SCRAPE_TITLE_LANGUAGES',
      requiresRestart: false,
      secret: false,
    },
    titleLimit: {
      schema: positiveInt,
      default: 3,
      label: 'Title limit',
      description: 'Maximum alternative titles used per scrape.',
      env: 'BUILTIN_SCRAPE_TITLE_LIMIT',
      requiresRestart: false,
      secret: false,
    },
    queryConcurrency: {
      schema: positiveInt,
      default: 5,
      label: 'Query concurrency',
      description: 'Maximum concurrent scrape queries.',
      env: 'BUILTIN_SCRAPE_QUERY_CONCURRENCY',
      requiresRestart: false,
      secret: false,
    },
    latinQueriesOnly: {
      schema: z.boolean(),
      default: true,
      label: 'Latin-only search queries',
      description:
        'Skip predominantly non-Latin-script titles (e.g. kanji) when building search queries, since scene releases are named in Latin script. Such titles are still used for matching results. Disable if you use native-language indexers (e.g. Cyrillic trackers).',
      env: 'BUILTIN_SCRAPE_LATIN_QUERIES_ONLY',
      requiresRestart: false,
      secret: false,
    },
    dateBased: {
      enabled: {
        schema: z.boolean(),
        default: true,
        label: 'Date-based series search',
        description:
          'Detect date-based series (talk shows, WWE, game shows, soaps) and search/match their releases by episode air date instead of season/episode numbers.',
        env: 'BUILTIN_SCRAPE_DATE_BASED_ENABLED',
        requiresRestart: false,
        secret: false,
      },
      episodeCountThreshold: {
        schema: positiveInt,
        default: 40,
        label: 'Date-based episode count threshold',
        description:
          'A season with at least this many episodes counts towards detecting a series as date-based.',
        env: 'BUILTIN_SCRAPE_DATE_BASED_EPISODE_COUNT_THRESHOLD',
        requiresRestart: false,
        secret: false,
      },
      minSeasons: {
        schema: positiveInt,
        default: 4,
        label: 'Date-based minimum seasons',
        description:
          'Minimum number of seasons required before the episode count threshold marks a series as date-based. Prevents long single-season dramas from being misdetected.',
        env: 'BUILTIN_SCRAPE_DATE_BASED_MIN_SEASONS',
        requiresRestart: false,
        secret: false,
      },
    },
    absoluteSearch: {
      languages: {
        schema: commaSeparatedList,
        default: ['ko', 'zh', 'ja', 'th'],
        label: 'Absolute search languages',
        description:
          'Original languages (ISO 639-1) whose non-anime series also get absolute-episode search queries (e.g. Asian dramas released as "Show E40"). Requires a TMDB key for original language detection. Empty disables.',
        env: 'BUILTIN_SCRAPE_ABSOLUTE_SEARCH_LANGUAGES',
        requiresRestart: false,
        secret: false,
      },
    },
    minimumBackgroundRefreshInterval: {
      schema: seconds,
      default: Day,
      label: 'Minimum background refresh interval (s)',
      description:
        'Minimum interval between background search-cache refreshes triggered during normal searches.',
      env: 'BUILTIN_MINIMUM_BACKGROUND_REFRESH_INTERVAL',
      requiresRestart: false,
      secret: false,
    },
  },
  torrent: {
    lookup: {
      // true and false are what BUILTIN_GET_TORRENT_LAZILY took.
      schema: z.preprocess(
        (v) => (typeof v === 'boolean' ? (v ? 'background' : 'search') : v),
        z.enum(['search', 'background', 'play'])
      ),
      default: 'background',
      label: '.torrent lookups',
      description:
        "When the `.torrent` of an indexer result that came without an info hash is fetched to find it. **search** waits for them before answering. **background** answers at once, showing those results as not cached, and fetches them for the next search. **play** fetches one only when it's played. A link that failed is left alone for a while. Each indexer addon can choose its own.",
      env: ['BUILTIN_TORRENT_LOOKUP', 'BUILTIN_GET_TORRENT_LAZILY'],
      requiresRestart: false,
      secret: false,
    },
    lookupTimeout: {
      schema: positiveInt,
      default: 5000,
      label: '.torrent lookup timeout (ms)',
      description:
        'How long a search waits for the `.torrent` files it fetches, all together, when lookups are at **search**.',
      env: ['BUILTIN_TORRENT_LOOKUP_TIMEOUT', 'BUILTIN_GET_TORRENT_TIMEOUT'],
      requiresRestart: false,
      secret: false,
    },
    fetchConcurrency: {
      schema: positiveInt,
      default: 5,
      label: '.torrent fetches at once',
      description:
        'How many `.torrent` files the instance fetches at once, at most two from any one site.',
      env: [
        'BUILTIN_TORRENT_FETCH_CONCURRENCY',
        'BUILTIN_GET_TORRENT_CONCURRENCY',
      ],
      requiresRestart: false,
      secret: false,
    },
    metadataCacheTtl: {
      schema: seconds,
      default: Week,
      label: '.torrent metadata cache TTL (s)',
      description:
        "How long what was read from a result's `.torrent` (its info hash, files and trackers) is remembered, so its result has a hash on later searches without fetching it again.",
      env: 'BUILTIN_TORRENT_METADATA_CACHE_TTL',
      requiresRestart: false,
      secret: false,
    },
    fileCacheBytes: {
      schema: byteSize,
      default: 64 * MB,
      label: '.torrent file cache size',
      description:
        'Memory for `.torrent` files, kept for adding their torrents to services.',
      env: [
        'BUILTIN_TORRENT_FILE_CACHE_BYTES',
        'BUILTIN_TORRENT_GRAB_CACHE_BYTES',
      ],
      requiresRestart: false,
      secret: false,
    },
    fileDiskCacheBytes: {
      schema: byteSize,
      default: 512 * MB,
      label: '.torrent file disk cache size',
      description:
        'Disk for the same, kept across restarts. **0** keeps nothing on disk.',
      env: [
        'BUILTIN_TORRENT_FILE_DISK_CACHE_BYTES',
        'BUILTIN_TORRENT_GRAB_DISK_CACHE_BYTES',
      ],
      requiresRestart: false,
      secret: false,
    },
    preferFiles: {
      schema: z.boolean(),
      default: true,
      label: 'Prefer .torrent files',
      description:
        "Add a torrent that isn't cached on the service from its `.torrent` rather than a magnet when the indexer says whether it's private. A private torrent, or one known only by its `.torrent`, always goes from the file; one that is cached always goes as a magnet, so a passkey never reaches the service for it.",
      env: [
        'BUILTIN_TORRENT_PREFER_FILES',
        'BUILTIN_DEBRID_USE_TORRENT_DOWNLOAD_URL',
      ],
      requiresRestart: false,
      secret: false,
    },
  },
  gdrive: {
    clientId: {
      schema: z.string().nullable(),
      default: null,
      label: 'Google Drive client ID',
      env: 'BUILTIN_GDRIVE_CLIENT_ID',
      description: 'OAuth client ID for the Google Drive built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    clientSecret: {
      schema: z.string().nullable(),
      default: null,
      label: 'Google Drive client secret',
      env: 'BUILTIN_GDRIVE_CLIENT_SECRET',
      description: 'OAuth client secret for the Google Drive built-in addon.',
      requiresRestart: false,
      secret: true,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Google Drive timeout (ms)',
      env: 'BUILTIN_GDRIVE_TIMEOUT',
      description: 'Timeout for Google Drive requests.',
      requiresRestart: false,
      secret: false,
    },
    userAgent: {
      schema: z.string().nullable(),
      default: null,
      label: 'Google Drive user agent',
      env: 'BUILTIN_GDRIVE_USER_AGENT',
      description: 'User-Agent for Google Drive requests.',
      requiresRestart: false,
      secret: false,
    },
    pageSizeLimit: {
      schema: positiveInt,
      default: 1000,
      label: 'Google Drive page size limit',
      env: 'BUILTIN_GDRIVE_PAGE_SIZE_LIMIT',
      description: 'Maximum items per page from Google Drive API.',
      requiresRestart: false,
      secret: false,
    },
  },
  torboxSearch: {
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Torbox Search timeout (ms)',
      env: 'BUILTIN_TORBOX_SEARCH_TIMEOUT',
      description: 'Timeout for Torbox Search requests.',
      requiresRestart: false,
      secret: false,
    },
    userAgent: {
      schema: z.string().nullable(),
      default: null,
      label: 'Torbox Search user agent',
      env: 'BUILTIN_TORBOX_SEARCH_USER_AGENT',
      description: 'User-Agent for Torbox Search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchApiTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'Torbox Search API timeout (ms)',
      env: 'BUILTIN_TORBOX_SEARCH_SEARCH_API_TIMEOUT',
      description: 'Timeout for the Torbox /search API.',
      requiresRestart: false,
      secret: false,
    },
    searchApiCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'Torbox Search API cache TTL (s)',
      env: 'BUILTIN_TORBOX_SEARCH_SEARCH_API_CACHE_TTL',
      description: 'Cache TTL for /search responses.',
      requiresRestart: false,
      secret: false,
    },
    metadataCacheTtl: {
      schema: seconds,
      default: 14 * Day,
      label: 'Torbox Search metadata cache TTL (s)',
      env: 'BUILTIN_TORBOX_SEARCH_METADATA_CACHE_TTL',
      description: 'Cache TTL for Torbox Search metadata.',
      requiresRestart: false,
      secret: false,
    },
    cachePerUserSearchEngine: {
      schema: z.boolean(),
      default: false,
      label: 'Cache per-user search engine',
      env: 'BUILTIN_TORBOX_SEARCH_CACHE_PER_USER_SEARCH_ENGINE',
      description:
        'Cache search results separately per user when they bring their own search engine.',
      requiresRestart: false,
      secret: false,
    },
  },
  nab: {
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'Newznab/Torznab search timeout (ms)',
      env: 'BUILTIN_NAB_SEARCH_TIMEOUT',
      description: 'Timeout for Newznab/Torznab search calls.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'Newznab/Torznab search cache TTL (s)',
      env: 'BUILTIN_NAB_SEARCH_CACHE_TTL',
      description: 'Cache TTL for Newznab/Torznab search results.',
      requiresRestart: false,
      secret: false,
    },
    emptyResultCacheTtl: {
      schema: seconds,
      default: 1800,
      label: 'Newznab/Torznab empty result cache TTL (s)',
      env: 'BUILTIN_NAB_EMPTY_RESULT_CACHE_TTL',
      description:
        'Cache TTL for Newznab/Torznab searches that returned zero results. ' +
        'Set to 0 to never cache empty results.',
      requiresRestart: false,
      secret: false,
    },
    capabilitiesCacheTtl: {
      schema: seconds,
      default: 14 * Day,
      label: 'Newznab/Torznab capabilities cache TTL (s)',
      env: 'BUILTIN_NAB_CAPABILITIES_CACHE_TTL',
      description: 'Cache TTL for Newznab/Torznab capabilities responses.',
      requiresRestart: false,
      secret: false,
    },
    userAgent: {
      schema: z.string().nullable(),
      default: null,
      label: 'Newznab/Torznab user agent',
      env: 'BUILTIN_NAB_USER_AGENT',
      description:
        'User-Agent for Newznab/Torznab requests; the fallback when no ' +
        'host/context override matches.',
      deprecated:
        'Prefer `[newznab]`/`[torznab]` entries in `REQUEST_HEADER_OVERRIDES` ' +
        '(which also support `{preset}` header sets).',
      requiresRestart: false,
      secret: false,
    },
    httpProxy: {
      schema: httpProxyMap,
      default: {} as Record<string, string>,
      label: 'Newznab/Torznab HTTP proxy',
      env: 'BUILTIN_NAB_HTTP_PROXY',
      description:
        'Per-protocol HTTP proxy override (`torznab:URL,newznab:URL`); still ' +
        'honoured and overrides the global addon proxy when set.',
      deprecated:
        'Add the proxy URL to `ADDON_PROXY` and route Newznab/Torznab through ' +
        'it with a `[newznab]`/`[torznab]` entry in `ADDON_PROXY_CONFIG` ' +
        '(e.g. `[newznab]:0`).',
      requiresRestart: false,
      secret: false,
    },
    maxPages: {
      schema: positiveInt,
      default: 5,
      label: 'Newznab/Torznab max pages',
      env: 'BUILTIN_NAB_MAX_PAGES',
      description:
        'Maximum pages to fetch when paginating Newznab/Torznab results.',
      requiresRestart: false,
      secret: false,
    },
    maxResults: {
      schema: positiveInt,
      default: 1000,
      label: 'Newznab/Torznab max results per request',
      env: 'BUILTIN_NAB_MAX_RESULTS',
      description:
        'Most results taken from a single Newznab/Torznab response. The ' +
        'requested `limit` is capped to this, and parsing stops here even ' +
        'when an indexer ignores `limit` and returns everything it has. ' +
        'Raising it costs CPU and cache space on indexers that return ' +
        'thousands of results per query.',
      requiresRestart: false,
      secret: false,
    },
    maxResponseBytes: {
      schema: byteSize,
      default: 10 * MB,
      label: 'Newznab/Torznab max response size',
      env: 'BUILTIN_NAB_MAX_RESPONSE_BYTES',
      description:
        'Largest Newznab/Torznab response body downloaded. Past this the ' +
        'download is cut off and only the whole results received so far are ' +
        'used, rather than failing the search. Accepts plain bytes or ' +
        '`10MB`-style strings.',
      requiresRestart: false,
      secret: false,
    },
  },
  zilean: {
    url: {
      schema: urlString,
      default: 'https://zileanfortheweebs.midnightignite.me',
      label: 'Zilean URL',
      env: 'BUILTIN_ZILEAN_URL',
      description: 'Base URL for the Zilean built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Zilean timeout (ms)',
      env: 'BUILTIN_DEFAULT_ZILEAN_TIMEOUT',
      description: 'Timeout for Zilean requests.',
      requiresRestart: false,
      secret: false,
    },
  },
  animetosho: {
    url: {
      schema: urlString,
      default: 'https://feed.animetosho.org',
      label: 'AnimeTosho URL',
      env: 'BUILTIN_ANIMETOSHO_URL',
      description: 'Base URL for the AnimeTosho built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'AnimeTosho timeout (ms)',
      env: 'BUILTIN_DEFAULT_ANIMETOSHO_TIMEOUT',
      description: 'Timeout for AnimeTosho requests.',
      requiresRestart: false,
      secret: false,
    },
  },
  animeToshoNew: {
    url: {
      schema: urlString,
      default: 'https://feed.animetosho.net',
      label: 'Anime Tosho (New) URL',
      env: 'BUILTIN_ANIME_TOSHO_NEW_URL',
      description: 'Base URL for the Anime Tosho (New) built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Anime Tosho (New) timeout (ms)',
      env: 'BUILTIN_DEFAULT_ANIME_TOSHO_NEW_TIMEOUT',
      description: 'Timeout for Anime Tosho (New) requests.',
      requiresRestart: false,
      secret: false,
    },
  },
  nekobt: {
    url: {
      schema: urlString,
      default: 'https://nekobt.to/api/torznab',
      label: 'NekoBT URL',
      env: 'BUILTIN_NEKOBT_URL',
      description: 'Base URL for the NekoBT built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'NekoBT timeout (ms)',
      env: 'BUILTIN_DEFAULT_NEKOBT_TIMEOUT',
      description: 'Timeout for NekoBT requests.',
      requiresRestart: false,
      secret: false,
    },
  },
  seadex: {
    url: {
      schema: urlString,
      default: 'https://seadex.moe',
      label: 'SeaDex URL',
      env: 'BUILTIN_SEADEX_URL',
      description: 'Base URL for the SeaDex built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    datasetRefreshInterval: {
      schema: seconds,
      default: Day,
      label: 'SeaDex dataset refresh (s)',
      env: 'BUILTIN_SEADEX_DATASET_REFRESH_INTERVAL',
      description: 'How often the SeaDex dataset is refreshed.',
      requiresRestart: true,
      secret: false,
    },
  },
  bitmagnet: {
    url: {
      schema: urlString.nullable(),
      default: null,
      label: 'Bitmagnet URL',
      env: 'BUILTIN_BITMAGNET_URL',
      description: 'Base URL for the Bitmagnet built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Bitmagnet timeout (ms)',
      env: 'BUILTIN_DEFAULT_BITMAGNET_TIMEOUT',
      description: 'Timeout for Bitmagnet requests.',
      requiresRestart: false,
      secret: false,
    },
  },
  jackett: {
    url: {
      schema: urlString.nullable(),
      default: null,
      label: 'Jackett URL',
      env: 'BUILTIN_JACKETT_URL',
      description: 'Base URL for the Jackett built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    apiKey: {
      schema: z.string().nullable(),
      default: null,
      label: 'Jackett API key',
      env: 'BUILTIN_JACKETT_API_KEY',
      description: 'API key for the Jackett built-in addon.',
      requiresRestart: false,
      secret: true,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Jackett timeout (ms)',
      env: 'BUILTIN_DEFAULT_JACKETT_TIMEOUT',
      description: 'Timeout for Jackett requests.',
      requiresRestart: false,
      secret: false,
    },
  },
  nzbhydra: {
    url: {
      schema: urlString.nullable(),
      default: null,
      label: 'NZBHydra URL',
      env: 'BUILTIN_NZBHYDRA_URL',
      description: 'Base URL for the NZBHydra built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    apiKey: {
      schema: z.string().nullable(),
      default: null,
      label: 'NZBHydra API key',
      env: 'BUILTIN_NZBHYDRA_API_KEY',
      description: 'API key for the NZBHydra built-in addon.',
      requiresRestart: false,
      secret: true,
    },
    timeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'NZBHydra timeout (ms)',
      env: 'BUILTIN_DEFAULT_NZBHYDRA_TIMEOUT',
      description: 'Timeout for NZBHydra requests.',
      requiresRestart: false,
      secret: false,
    },
  },
  prowlarr: {
    url: {
      schema: urlString.nullable(),
      default: null,
      label: 'Prowlarr URL',
      env: 'BUILTIN_PROWLARR_URL',
      description: 'Base URL for the Prowlarr built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    apiKey: {
      schema: z.string().nullable(),
      default: null,
      label: 'Prowlarr API key',
      env: 'BUILTIN_PROWLARR_API_KEY',
      description: 'API key for the Prowlarr built-in addon.',
      requiresRestart: false,
      secret: true,
    },
    indexers: {
      schema: commaSeparatedList,
      default: [] as string[],
      label: 'Prowlarr indexers',
      env: 'BUILTIN_PROWLARR_INDEXERS',
      description: 'Comma-separated list of Prowlarr indexers to query.',
      requiresRestart: false,
      secret: false,
    },
    defaultTimeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Prowlarr default timeout (ms)',
      env: 'BUILTIN_DEFAULT_PROWLARR_TIMEOUT',
      description: 'Default timeout for Prowlarr requests.',
      requiresRestart: false,
      secret: false,
    },
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'Prowlarr search timeout (ms)',
      env: 'BUILTIN_PROWLARR_SEARCH_TIMEOUT',
      description: 'Timeout for Prowlarr search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'Prowlarr search cache TTL (s)',
      env: 'BUILTIN_PROWLARR_SEARCH_CACHE_TTL',
      description: 'Cache TTL for Prowlarr search results.',
      requiresRestart: false,
      secret: false,
    },
    indexersCacheTtl: {
      schema: seconds,
      default: 14 * Day,
      label: 'Prowlarr indexers cache TTL (s)',
      env: 'BUILTIN_PROWLARR_INDEXERS_CACHE_TTL',
      description: 'Cache TTL for the Prowlarr indexers list.',
      requiresRestart: false,
      secret: false,
    },
  },
  knaben: {
    defaultTimeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Knaben default timeout (ms)',
      env: 'BUILTIN_DEFAULT_KNABEN_TIMEOUT',
      description: 'Default timeout for Knaben requests.',
      requiresRestart: false,
      secret: false,
    },
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'Knaben search timeout (ms)',
      env: 'BUILTIN_KNABEN_SEARCH_TIMEOUT',
      description: 'Timeout for Knaben search requests.',
      requiresRestart: false,
      secret: false,
    },
    downloadTorrents: {
      schema: z.boolean(),
      default: true,
      label: 'Knaben: download torrent files',
      env: 'BUILTIN_KNABEN_DOWNLOAD_TORRENTS',
      description:
        'When true, attempt to fetch .torrent files for Knaben results without an infohash.',
      deprecated:
        "Knaben's results without an info hash follow the `.torrent` lookups setting, which Knaben's addon can override, and a link that fails is left alone for a while.",
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'Knaben search cache TTL (s)',
      env: 'BUILTIN_KNABEN_SEARCH_CACHE_TTL',
      description: 'Cache TTL for Knaben search results.',
      requiresRestart: false,
      secret: false,
    },
  },
  easynews: {
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'Easynews search timeout (ms)',
      env: 'BUILTIN_EASYNEWS_SEARCH_TIMEOUT',
      description: 'Timeout for Easynews search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: 3600,
      label: 'Easynews search cache TTL (s)',
      env: 'BUILTIN_EASYNEWS_SEARCH_CACHE_TTL',
      description:
        'Cache TTL for Easynews search results. Defaults to 1h since Easynews content rotates more frequently.',
      requiresRestart: false,
      secret: false,
    },
    maxPages: {
      schema: positiveInt,
      default: 8,
      label: 'Easynews max pages',
      env: 'BUILTIN_EASYNEWS_SEARCH_MAX_PAGES',
      description:
        'Maximum pages fetched when paginating Easynews search results.',
      requiresRestart: false,
      secret: false,
    },
  },
  torrentGalaxy: {
    url: {
      schema: urlListRequired,
      // Mirrors from https://github.com/Jackett/Jackett/blob/master/src/Jackett.Common/Definitions/torrentgalaxyclone.yml
      default: [
        'https://torrentgalaxy.one',
        'https://torrentgalaxy.online',
        'https://torrentgalaxy.info',
      ] as string[],
      label: 'Torrent Galaxy URL(s)',
      env: 'BUILTIN_TORRENT_GALAXY_URL',
      description:
        'Base URL(s) for the Torrent Galaxy built-in addon, tried in order when one fails. ' +
        'Title languages set per hostname are looked up by the first URL, so update them if you change which URL is first.',
      requiresRestart: false,
      secret: false,
      ui: { kind: 'list' },
    },
    defaultTimeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'Torrent Galaxy default timeout (ms)',
      env: 'BUILTIN_DEFAULT_TORRENT_GALAXY_TIMEOUT',
      description: 'Default timeout for Torrent Galaxy requests.',
      requiresRestart: false,
      secret: false,
    },
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'Torrent Galaxy search timeout (ms)',
      env: 'BUILTIN_TORRENT_GALAXY_SEARCH_TIMEOUT',
      description: 'Timeout for Torrent Galaxy search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'Torrent Galaxy search cache TTL (s)',
      env: 'BUILTIN_TORRENT_GALAXY_SEARCH_CACHE_TTL',
      description: 'Cache TTL for Torrent Galaxy search results.',
      requiresRestart: false,
      secret: false,
    },
    pageLimit: {
      schema: positiveInt,
      default: 5,
      label: 'Torrent Galaxy page limit',
      env: 'BUILTIN_TORRENT_GALAXY_PAGE_LIMIT',
      description:
        'Maximum pages fetched when paginating Torrent Galaxy results.',
      requiresRestart: false,
      secret: false,
    },
  },
  eztv: {
    url: {
      schema: urlListRequired,
      // Mirrors from https://github.com/Jackett/Jackett/blob/master/src/Jackett.Common/Definitions/eztv.yml
      default: [
        'https://eztvx.to',
        'https://eztv.wf',
        'https://eztv.tf',
        'https://eztv.yt',
        'https://eztv1.xyz',
      ] as string[],
      label: 'EZTV URL(s)',
      env: 'BUILTIN_EZTV_URL',
      description:
        'Base URL(s) for the EZTV built-in addon, tried in order when one fails.',
      requiresRestart: false,
      secret: false,
      ui: { kind: 'list' },
    },
    defaultTimeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'EZTV default timeout (ms)',
      env: 'BUILTIN_DEFAULT_EZTV_TIMEOUT',
      description: 'Default timeout for EZTV requests.',
      requiresRestart: false,
      secret: false,
    },
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'EZTV search timeout (ms)',
      env: 'BUILTIN_EZTV_SEARCH_TIMEOUT',
      description: 'Timeout for EZTV search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'EZTV search cache TTL (s)',
      env: 'BUILTIN_EZTV_SEARCH_CACHE_TTL',
      description: 'Cache TTL for EZTV search results.',
      requiresRestart: false,
      secret: false,
    },
    maxPages: {
      schema: positiveInt,
      default: 5,
      label: 'EZTV max pages',
      env: 'BUILTIN_EZTV_MAX_PAGES',
      description: 'Maximum pages fetched when paginating EZTV results.',
      requiresRestart: false,
      secret: false,
    },
  },
  therarbg: {
    url: {
      schema: urlListRequired,
      // Mirrors from https://github.com/Jackett/Jackett/blob/master/src/Jackett.Common/Definitions/therarbg.yml
      default: ['https://therarbg.to', 'https://therarbg.com'] as string[],
      label: 'TheRARBG URL(s)',
      env: 'BUILTIN_THERARBG_URL',
      description:
        'Base URL(s) for the TheRARBG built-in addon, tried in order when one fails. ' +
        'Title languages set per hostname are looked up by the first URL, so update them if you change which URL is first.',
      requiresRestart: false,
      secret: false,
      ui: { kind: 'list' },
    },
    defaultTimeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'TheRARBG default timeout (ms)',
      env: 'BUILTIN_DEFAULT_THERARBG_TIMEOUT',
      description: 'Default timeout for TheRARBG requests.',
      requiresRestart: false,
      secret: false,
    },
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'TheRARBG search timeout (ms)',
      env: 'BUILTIN_THERARBG_SEARCH_TIMEOUT',
      description: 'Timeout for TheRARBG search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'TheRARBG search cache TTL (s)',
      env: 'BUILTIN_THERARBG_SEARCH_CACHE_TTL',
      description: 'Cache TTL for TheRARBG search results.',
      requiresRestart: false,
      secret: false,
    },
    pageLimit: {
      schema: positiveInt,
      default: 5,
      label: 'TheRARBG page limit',
      env: 'BUILTIN_THERARBG_PAGE_LIMIT',
      description: 'Maximum pages fetched when paginating TheRARBG results.',
      requiresRestart: false,
      secret: false,
    },
  },
  thePirateBay: {
    url: {
      schema: urlString,
      default: 'https://apibay.org',
      label: 'The Pirate Bay URL',
      env: 'BUILTIN_THE_PIRATE_BAY_URL',
      description: 'Base URL for The Pirate Bay built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    defaultTimeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'The Pirate Bay default timeout (ms)',
      env: 'BUILTIN_DEFAULT_THE_PIRATE_BAY_TIMEOUT',
      description: 'Default timeout for The Pirate Bay requests.',
      requiresRestart: false,
      secret: false,
    },
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'The Pirate Bay search timeout (ms)',
      env: 'BUILTIN_THE_PIRATE_BAY_SEARCH_TIMEOUT',
      description: 'Timeout for The Pirate Bay search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'The Pirate Bay search cache TTL (s)',
      env: 'BUILTIN_THE_PIRATE_BAY_SEARCH_CACHE_TTL',
      description: 'Cache TTL for The Pirate Bay search results.',
      requiresRestart: false,
      secret: false,
    },
  },
  tsukihime: {
    url: {
      schema: urlString,
      default: 'https://api.tsukihime.org',
      label: 'TsukiHime URL',
      env: 'BUILTIN_TSUKIHIME_URL',
      description: 'Base URL for the TsukiHime built-in addon.',
      requiresRestart: false,
      secret: false,
    },
    storageUrl: {
      schema: urlString,
      default: 'https://storage.tsukihime.org',
      label: 'TsukiHime storage URL',
      env: 'BUILTIN_TSUKIHIME_STORAGE_URL',
      description: 'Base URL that TsukiHime NZB files are served from.',
      requiresRestart: false,
      secret: false,
    },
    defaultTimeout: {
      schema: optionalPositiveInt,
      default: null,
      label: 'TsukiHime default timeout (ms)',
      env: 'BUILTIN_DEFAULT_TSUKIHIME_TIMEOUT',
      description: 'Default timeout for TsukiHime requests.',
      requiresRestart: false,
      secret: false,
    },
    searchTimeout: {
      schema: positiveInt,
      default: 30000,
      label: 'TsukiHime search timeout (ms)',
      env: 'BUILTIN_TSUKIHIME_SEARCH_TIMEOUT',
      description: 'Timeout for TsukiHime search requests.',
      requiresRestart: false,
      secret: false,
    },
    searchCacheTtl: {
      schema: seconds,
      default: Week,
      label: 'TsukiHime search cache TTL (s)',
      env: 'BUILTIN_TSUKIHIME_SEARCH_CACHE_TTL',
      description: 'Cache TTL for TsukiHime search results.',
      requiresRestart: false,
      secret: false,
    },
    pageLimit: {
      schema: positiveInt,
      default: 5,
      label: 'TsukiHime page limit',
      env: 'BUILTIN_TSUKIHIME_PAGE_LIMIT',
      description: 'Maximum pages fetched when paginating TsukiHime results.',
      requiresRestart: false,
      secret: false,
    },
  },
  xtream: {
    timeout: {
      schema: positiveInt,
      default: 20000,
      label: 'Xtream request timeout (ms)',
      env: 'BUILTIN_XTREAM_TIMEOUT',
      description:
        'How long a request to an Xtream server may take. Channel lists of large providers run to several megabytes.',
      requiresRestart: false,
      secret: false,
    },
    userAgent: {
      schema: z.string().nullable(),
      default: null,
      label: 'Xtream user agent',
      env: 'BUILTIN_XTREAM_USER_AGENT',
      description:
        'User-Agent sent to Xtream servers, for providers that only answer known players.',
      requiresRestart: false,
      secret: false,
    },
    hostConcurrency: {
      schema: positiveInt,
      default: 6,
      label: 'Xtream requests per server',
      env: 'BUILTIN_XTREAM_HOST_CONCURRENCY',
      description:
        'Requests sent to one Xtream server at once, across every user of this instance. The rest wait their turn.',
      requiresRestart: true,
      secret: false,
    },
    pageWait: {
      schema: positiveInt,
      default: 4000,
      label: 'Xtream guide page wait (ms)',
      env: 'BUILTIN_XTREAM_PAGE_WAIT',
      description:
        "How long a guide page waits for its channels' programmes. Programmes that arrive later appear on the next request. Keep it under the addon's timeout.",
      requiresRestart: false,
      secret: false,
    },
    lineupTtl: {
      schema: seconds,
      default: 6 * Hour,
      label: 'Xtream channel list refresh (s)',
      env: 'BUILTIN_XTREAM_LINEUP_TTL',
      description:
        "How old an account's channel list gets before it is fetched again. The old list keeps answering while the new one loads.",
      requiresRestart: false,
      secret: false,
    },
    guideTtl: {
      schema: seconds,
      default: 6 * Hour,
      label: 'Xtream guide refresh (s)',
      env: 'BUILTIN_XTREAM_GUIDE_TTL',
      description:
        "How old a channel's programmes get before they are fetched again. The old ones keep answering while the new ones load.",
      requiresRestart: false,
      secret: false,
    },
    lineupMemory: {
      schema: byteSize,
      default: 256 * MB,
      label: 'Xtream channel list memory',
      env: 'BUILTIN_XTREAM_LINEUP_MEMORY',
      description:
        "Memory for accounts' channel lists, the least recently used leaving first. A provider with 50,000 channels takes about 5 MB. Lists that leave are read back from Redis, or the database without it.",
      requiresRestart: true,
      secret: false,
    },
    guideMemory: {
      schema: byteSize,
      default: 128 * MB,
      label: 'Xtream guide memory',
      env: 'BUILTIN_XTREAM_GUIDE_MEMORY',
      description:
        "Memory for channels' programmes, shared by every account on the same server. A channel's week takes around 100 KB. Guides that leave are read back from Redis, or the database without it.",
      requiresRestart: true,
      secret: false,
    },
  },
  m3u: {
    timeout: {
      schema: positiveInt,
      default: 20000,
      label: 'M3U playlist timeout (ms)',
      env: 'BUILTIN_M3U_TIMEOUT',
      description: 'How long downloading an M3U playlist may take.',
      requiresRestart: false,
      secret: false,
    },
    userAgent: {
      schema: z.string().nullable(),
      default: null,
      label: 'M3U user agent',
      env: 'BUILTIN_M3U_USER_AGENT',
      description:
        'User-Agent sent when downloading playlists and guides, for providers that only answer known players.',
      requiresRestart: false,
      secret: false,
    },
    playlistMaxBytes: {
      schema: byteSize,
      default: 16 * MB,
      label: 'M3U playlist size limit',
      env: 'BUILTIN_M3U_PLAYLIST_MAX_BYTES',
      description:
        "The largest playlist downloaded, after decompression. Larger ones are refused. A provider's movies and series count, though only its channels are kept.",
      requiresRestart: false,
      secret: false,
    },
    lineupTtl: {
      schema: seconds,
      default: 6 * Hour,
      label: 'M3U playlist refresh (s)',
      env: 'BUILTIN_M3U_LINEUP_TTL',
      description:
        'How old a playlist gets before it is downloaded again. The old one keeps answering while the new one loads.',
      requiresRestart: false,
      secret: false,
    },
    lineupMemory: {
      schema: byteSize,
      default: 64 * MB,
      label: 'M3U playlist memory',
      env: 'BUILTIN_M3U_LINEUP_MEMORY',
      description:
        "Memory for playlists' channels, shared by every user of the same playlist, the least recently used leaving first. 10,000 channels take about 7 MB. Playlists that leave are read back from the database.",
      requiresRestart: true,
      secret: false,
    },
    guideTimeout: {
      schema: positiveInt,
      default: 120000,
      label: 'M3U guide timeout (ms)',
      env: 'BUILTIN_M3U_GUIDE_TIMEOUT',
      description: 'How long downloading and reading one XMLTV guide may take.',
      requiresRestart: false,
      secret: false,
    },
    guideMaxBytes: {
      schema: byteSize,
      default: 128 * MB,
      label: 'M3U guide size limit',
      env: 'BUILTIN_M3U_GUIDE_MAX_BYTES',
      description:
        'The largest XMLTV guide read, after decompression. Larger ones are refused, and tried again after the guide refresh.',
      requiresRestart: false,
      secret: false,
    },
    guideMaxProgrammes: {
      schema: positiveInt,
      default: 200_000,
      label: 'M3U guide programme limit',
      env: 'BUILTIN_M3U_GUIDE_MAX_PROGRAMMES',
      description:
        'Programmes one read of an XMLTV guide holds. A guide with more is read per playlist instead, which leaves out the rest. Each takes around 500 bytes of memory while the guide is read.',
      requiresRestart: false,
      secret: false,
    },
    guideUrls: {
      schema: positiveInt,
      default: 10,
      label: 'M3U guides per playlist',
      env: 'BUILTIN_M3U_GUIDE_URLS',
      description:
        'XMLTV guides read for one playlist, in the order it lists them, up to 128; the rest are left out. Playlists take turns reading theirs, so one listing many slows only itself.',
      requiresRestart: false,
      secret: false,
    },
    guideConcurrency: {
      schema: positiveInt,
      default: 2,
      label: 'M3U guides read at once',
      env: 'BUILTIN_M3U_GUIDE_CONCURRENCY',
      description:
        'XMLTV guides downloaded and read at once by this instance. The rest wait, playlists taking turns.',
      requiresRestart: false,
      secret: false,
    },
    guideTtl: {
      schema: seconds,
      default: 12 * Hour,
      label: 'M3U guide refresh (s)',
      env: 'BUILTIN_M3U_GUIDE_TTL',
      description:
        'How old a guide gets before it is downloaded again. The old one keeps answering while the new one loads.',
      requiresRestart: false,
      secret: false,
    },
    guideMemory: {
      schema: byteSize,
      default: 128 * MB,
      label: 'M3U guide memory',
      env: 'BUILTIN_M3U_GUIDE_MEMORY',
      description:
        "Memory for channels' programmes, shared by every playlist using the same guide. A channel's week takes around 100 KB. Programmes that leave are read back from the database.",
      requiresRestart: true,
      secret: false,
    },
    pageWait: {
      schema: positiveInt,
      default: 4000,
      label: 'M3U guide page wait (ms)',
      env: 'BUILTIN_M3U_PAGE_WAIT',
      description:
        "How long a guide page waits for guides being read. Programmes that arrive later appear on the next request. Keep it under the addon's timeout.",
      requiresRestart: false,
      secret: false,
    },
  },
} as const satisfies RuntimeConfigSection;
