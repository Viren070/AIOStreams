import { z } from 'zod';
import * as constants from '../../utils/constants.js';
import { seconds, byteSize, optionalUrlString } from './helpers.js';
import type { RuntimeConfigSection } from '../types.js';

/**
 * The Jellyfin-compatible API: every configuration presented as a Jellyfin
 * server under /jellyfin. Direct play only, nothing is transcoded.
 */
export const jellyfinSchema = {
  enabled: {
    schema: z.boolean(),
    default: true,
    label: 'Enable media server',
    description:
      'Presents every configuration as a Jellyfin-compatible server at /jellyfin, for the AIOStreams web and desktop app and for Jellyfin apps. Apps sign in with the configuration UUID or alias and its password, or approve a Quick Connect code from the configuration page.',
    env: 'JELLYFIN_ENABLED',
    requiresRestart: false,
    secret: false,
  },
  version: {
    schema: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/, 'Must be a dotted numeric version like 12.0.0'),
    default: '12.0.0',
    label: 'Reported server version',
    description:
      'Version returned by /System/Info. Clients parse it as numbers, so keep the dotted numeric form; lower it (for example 10.11.9) only if a client misbehaves with the current release.',
    env: 'JELLYFIN_VERSION',
    requiresRestart: false,
    secret: false,
  },
  imageDelivery: {
    schema: z.enum(['redirect', 'relay', 'never-relay']),
    default: 'redirect',
    label: 'Image delivery',
    description:
      '**redirect** answers artwork requests with a 302 to the image URL so no image bytes pass through this server; **relay** fetches and pipes every image; **never-relay** redirects even the clients that need a relay. Infuse does not follow image redirects, so it receives a relay under **redirect** and blank artwork under **never-relay**.',
    env: 'JELLYFIN_IMAGE_DELIVERY',
    requiresRestart: false,
    secret: false,
  },
  imageMaxRelayBytes: {
    schema: byteSize,
    default: 3 * 1000 * 1000,
    label: 'Largest relayed image',
    description:
      'Images bigger than this are redirected to instead of being piped through the server. Relayed artwork is already asked for at display size, so anything above this is an image that ignored that.',
    env: 'JELLYFIN_IMAGE_MAX_RELAY_BYTES',
    requiresRestart: false,
    secret: false,
    ui: { min: 1024 },
  },
  imageRelayConcurrency: {
    schema: z.int().min(1).max(512),
    default: 32,
    label: 'Concurrent image relays',
    description:
      'How many images this server pipes at once. A cold home screen asks for every poster at the same time, and each relay in flight holds a connection open; requests over the limit are redirected instead of queued.',
    env: 'JELLYFIN_IMAGE_RELAY_CONCURRENCY',
    requiresRestart: false,
    secret: false,
    ui: { min: 1, max: 512 },
  },
  maxCatalogItems: {
    schema: z.int().min(0),
    default: 250,
    label: 'Max items per library',
    description:
      'How deep a Jellyfin client may page into one catalog. Library crawlers (Infuse sync, Kodi) walk every library to this cap, and each addon page of 20 items is one upstream request, so 250 costs at most ~13 requests per library and keeps a whole configuration inside the catalog cache. 0 disables the cap.',
    env: 'JELLYFIN_MAX_CATALOG_ITEMS',
    requiresRestart: false,
    secret: false,
    ui: { min: 0 },
  },
  maxLibraries: {
    schema: z.int().min(0),
    default: 500,
    label: 'Max libraries per configuration',
    description:
      "How many of a configuration's catalogs appear as Jellyfin libraries, in the configuration's own catalog order. Catalogs past the limit are not shown as libraries. Never more than 500, which 0 also means.",
    env: 'JELLYFIN_MAX_LIBRARIES',
    requiresRestart: false,
    secret: false,
    ui: { min: 0, max: 500 },
  },
  catalogConcurrency: {
    schema: z.int().min(1).max(64),
    default: 8,
    label: 'Concurrent catalog requests',
    description:
      "How many catalog requests one configuration's media server sends to its addons at once. Most Jellyfin apps load every library's latest row together when the home screen opens; the rest wait their turn.",
    env: 'JELLYFIN_CATALOG_CONCURRENCY',
    requiresRestart: false,
    secret: false,
    ui: { min: 1, max: 64 },
  },
  upcomingDays: {
    schema: z.int().min(1).max(365),
    default: 90,
    label: 'Upcoming window (days)',
    description:
      'How far ahead the Upcoming row looks for the next episode of each show you are caught up on.',
    env: 'JELLYFIN_UPCOMING_DAYS',
    requiresRestart: false,
    secret: false,
    ui: { min: 1, max: 365 },
  },
  maxVersions: {
    schema: z.int().min(1).max(500),
    default: 25,
    label: 'Max versions per item',
    description:
      'Upper bound on how many streams an item offers as versions in Jellyfin apps. Configurations can pick a lower number. Neither applies to the AIOStreams app, which has its own limit below.',
    env: 'JELLYFIN_MAX_VERSIONS',
    requiresRestart: false,
    secret: false,
    ui: { min: 1, max: 500 },
  },
  maxAppVersions: {
    schema: z.int().min(1).max(10_000),
    default: 500,
    label: 'Max versions in the app',
    description:
      'How many versions the AIOStreams app lists for a title, whatever Max versions per item is set to. Those past that limit are kept only for a few minutes, so they cost far less, but each one still adds to the search and to the reply. Configurations limit their results with Result Limits.',
    env: 'JELLYFIN_MAX_APP_VERSIONS',
    requiresRestart: false,
    secret: false,
    ui: { min: 1, max: 10_000 },
  },
  maxProfiles: {
    schema: z.int().min(0).max(100),
    default: 20,
    label: 'Max profiles per configuration',
    description:
      'How many profiles a configuration may have on top of its owner. Each one is someone who signs in to the apps, with its own watch history and variants, and all of them share the configuration password, so they separate households rather than secure them. 0 leaves only the owner.',
    env: 'JELLYFIN_MAX_PERSONAS',
    requiresRestart: false,
    secret: false,
    ui: { min: 0, max: 100 },
  },
  pinSignIn: {
    schema: z.boolean(),
    default: false,
    label: 'Sign in with a PIN alone',
    description:
      "Lets a profile with a PIN of 6 or more digits sign in on a configuration's /jellyfin/<uuid>/<encryptedPassword> address with that PIN instead of the configuration password, so its owner can hand each person their own profile without sharing the password. That address holds the same credential as the configuration's Stremio manifest URL, so anyone with that URL who learns or guesses a PIN can use that profile. The owner and profiles without a PIN still need the password. Leave this off on a public instance.",
    env: 'JELLYFIN_PIN_SIGN_IN',
    requiresRestart: false,
    secret: false,
  },
  discovery: {
    schema: z.boolean(),
    default: true,
    label: 'Answer apps looking for servers',
    description:
      "Lets the apps, and other Jellyfin apps, find this server on your network, as they find Jellyfin servers: it answers their broadcast on UDP port 7359 with its address, which is BASE_URL when that is set. It answers only devices with a local network address. A broadcast doesn't reach a Docker container on a bridge network, so the container needs host networking for this.",
    env: 'JELLYFIN_DISCOVERY',
    requiresRestart: true,
    secret: false,
  },
  resolveOnOpen: {
    schema: z.enum(['always', 'never', 'user']),
    default: 'user',
    label: 'Resolve streams when an item is opened',
    description:
      'Stock clients build their version picker from the item page, which means fetching streams before playback starts. **always** does that for everyone, **never** only resolves on play (the picker shows a placeholder until then), **user** lets each configuration choose, though an app that asks the item for its versions gets them either way.',
    env: 'JELLYFIN_RESOLVE_ON_OPEN',
    requiresRestart: false,
    secret: false,
  },
  searchSuggestions: {
    schema: z.enum([...constants.SUGGESTION_PROVIDERS, 'catalogs'] as const),
    default: 'cinemeta',
    label: 'Search suggestions',
    description:
      "What suggests titles while someone types a search, in the web app and in apps that ask for Jellyfin's search hints. **lumieredb** asks the LumiereDB instance below, which knows every IMDb title, tolerates typos and finds titles by their original names; **cinemeta** matches the English names in Cinemeta's list of about 20,000 popular movies and series, which this server downloads and keeps in memory; **catalogs** runs the configuration's own catalog search, which knows what its addons do but costs as much as a full search.",
    env: 'JELLYFIN_SEARCH_SUGGESTIONS',
    requiresRestart: false,
    secret: false,
  },
  lumiereDbUrl: {
    schema: optionalUrlString,
    default: null,
    label: 'LumiereDB URL',
    description:
      'A LumiereDB instance started with `SUGGEST_ENABLED=true`, such as `http://lumiere-db:8000` on the same Docker network. **lumieredb** search suggestions come from Cinemeta until this is set.',
    env: 'JELLYFIN_LUMIEREDB_URL',
    requiresRestart: false,
    secret: false,
  },
  segments: {
    enabled: {
      schema: z.boolean(),
      default: true,
      label: 'Skip intro and credits',
      description:
        "Offers clients intro, recap and credits markers so they can show a skip button. It sends the id, season and episode of everything played to the providers below, so turn it off if that should stay private. Timestamps are submitted against one release of an episode and yours may be cut differently, so a marker can be seconds out; whether a client skips automatically or asks first is that client's own setting, not ours.",
      env: 'JELLYFIN_SEGMENTS_ENABLED',
      requiresRestart: false,
      secret: false,
    },
    providers: {
      schema: z.array(z.enum(constants.SEGMENT_PROVIDERS)),
      default: ['introdb', 'aniskip', 'pmdb'] as string[],
      label: 'Segment providers',
      description:
        'Which databases to ask, best first. They are all asked at once, and for each marker type the highest one on this list that has it wins. **introdb** is IMDb-keyed and covers every series, plus end credits for movies; **aniskip** is anime only and is the one provider that matches submissions against the real episode length; **animeskip** is anime only, needs a client id, and costs a whole-show fetch per episode; **pmdb** (PublicMetaDB) covers movies as well as series, and needs an API key from the instance or from each configuration, so it is skipped for a configuration that has neither.',
      env: 'JELLYFIN_SEGMENTS_PROVIDERS',
      requiresRestart: false,
      secret: false,
      ui: { orderable: true },
    },
    animeSkipClientId: {
      schema: z.string(),
      default: '',
      label: 'Anime Skip client id',
      description:
        'Anime Skip refuses requests without one and its public shared id is heavily rate limited, so get your own from an Anime Skip account. Leaving this empty disables that provider however it is ordered.',
      env: 'JELLYFIN_SEGMENTS_ANIME_SKIP_CLIENT_ID',
      requiresRestart: false,
      secret: true,
    },
    pmdbApiKey: {
      schema: z.string(),
      default: '',
      label: 'PublicMetaDB API key',
      description:
        "Used for every configuration that has not entered its own key. PublicMetaDB rate limits by IP rather than by key, so a configuration's own key buys no extra headroom; it only means that configuration's lookups are made as its own account instead of yours. Leave this empty to offer PublicMetaDB only to configurations that bring a key.",
      env: 'JELLYFIN_SEGMENTS_PMDB_API_KEY',
      requiresRestart: false,
      secret: true,
    },
    baseUrls: {
      schema: z.partialRecord(z.enum(constants.SEGMENT_PROVIDERS), z.string()),
      default: {} as Record<string, string>,
      label: 'Provider URL overrides',
      description:
        'Point a provider at a mirror or your own instance, keyed by provider id. Anything left out uses the public endpoint.',
      env: 'JELLYFIN_SEGMENTS_BASE_URLS',
      requiresRestart: false,
      secret: false,
    },
    ttl: {
      schema: seconds,
      default: 7 * 24 * 3600,
      label: 'Cache markers for',
      description:
        'How long a set of markers is reused (accepts e.g. "7d", "12h"). They only change when somebody submits a correction, so this can be days.',
      env: 'JELLYFIN_SEGMENTS_TTL',
      requiresRestart: false,
      secret: false,
      ui: { kind: 'duration' },
    },
    negativeTtl: {
      schema: seconds,
      default: 24 * 3600,
      label: 'Cache "nothing found" for',
      description:
        'Most episodes are in none of these databases, and IntroDB answers a show it has never heard of with an empty result rather than an error, so misses have to be remembered or every episode of an uncovered series asks again on every play.',
      env: 'JELLYFIN_SEGMENTS_NEGATIVE_TTL',
      requiresRestart: false,
      secret: false,
      ui: { kind: 'duration' },
    },
    timeout: {
      schema: seconds,
      default: 5,
      label: 'Provider timeout',
      description:
        'How long to wait for one provider. Providers are asked in parallel, so this bounds the whole lookup rather than each one adding up. A lookup stops waiting once the providers higher on the list have the markers asked for, but some apps wait for markers before they start playing, so a provider that has to time out can delay playback by this much.',
      env: 'JELLYFIN_SEGMENTS_TIMEOUT',
      requiresRestart: false,
      secret: false,
      ui: { kind: 'duration' },
    },
    minConfidence: {
      schema: z.number().min(0).max(1),
      default: 0,
      label: 'Minimum confidence',
      description:
        'Drop markers a provider scores below this, where it publishes a score at all (IntroDB does). It measures how far submitters agree with each other, not how well they match your file.',
      env: 'JELLYFIN_SEGMENTS_MIN_CONFIDENCE',
      requiresRestart: false,
      secret: false,
      ui: { min: 0, max: 1, step: 0.05 },
    },
    minSubmissions: {
      schema: z.int().min(0),
      default: 0,
      label: 'Minimum submissions',
      description:
        'Drop markers backed by fewer submissions than this. Raising it to 2 discards everything only one person has ever timed, which is most of the long tail.',
      env: 'JELLYFIN_SEGMENTS_MIN_SUBMISSIONS',
      requiresRestart: false,
      secret: false,
      ui: { min: 0 },
    },
  },
  streamCacheTtl: {
    schema: seconds,
    default: 180,
    label: 'Reuse resolved streams for (seconds)',
    description:
      "How long an item's resolved streams are reused before the pipeline runs again. It keeps opening an item and then playing it to a single run, while staying short enough that debrid cached/uncached status is current. Saving a configuration resolves again as soon as the change is picked up, within 30 seconds, however long this is set to. 0 resolves on every request, which is the most current and the most expensive.",
    env: 'JELLYFIN_STREAM_CACHE_TTL',
    requiresRestart: false,
    secret: false,
    ui: { min: 0 },
  },
} as const satisfies RuntimeConfigSection;
