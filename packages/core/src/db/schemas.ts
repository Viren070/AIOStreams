import { z } from 'zod';
import * as constants from '../utils/constants.js';
import { config } from '../config/index.js';
import { MEDIA_INFO_BACKFILL_SOURCES } from '../config/schema/media-info.js';
import { WD1_KEY_REGEX } from '../release-blocklist/keys.js';

/**
 * Stream Expression Language string with a runtime-configurable maximum length
 * pulled from `config.userLimits.sel.maxExpressionLength`. The minimum of 1
 * is enforced here too.
 */
function streamExpression() {
  return z
    .string()
    .min(1)
    .superRefine((value, ctx) => {
      const max = config.userLimits.sel.maxExpressionLength;
      if (value.length > max) {
        ctx.addIssue({
          code: 'custom',
          message: `Stream expression exceeds maximum length of ${max} characters.`,
        });
      }
    });
}

/**
 * Variant of `streamExpression()` without the minimum-length requirement.
 */
function streamExpressionOptional() {
  return z.string().superRefine((value, ctx) => {
    const max = config.userLimits.sel.maxExpressionLength;
    if (value.length > max) {
      ctx.addIssue({
        code: 'custom',
        message: `Stream expression exceeds maximum length of ${max} characters.`,
      });
    }
  });
}

/**
 * Formatter template string with a runtime-configurable maximum length pulled
 * from `config.userLimits.maxFormatterTemplateLength`.
 */
function formatterTemplate() {
  return z.string().superRefine((value, ctx) => {
    const max = config.userLimits.maxFormatterTemplateLength;
    if (value.length > max) {
      ctx.addIssue({
        code: 'custom',
        message: `Formatter template exceeds maximum length of ${max} characters.`,
      });
    }
  });
}

const ServiceIds = z.preprocess(
  (id) => (typeof id === 'string' && constants.LEGACY_SERVICE_IDS[id]) || id,
  z.enum(constants.SERVICES)
);

const Resolutions = z.enum(constants.RESOLUTIONS);

const Qualities = z.enum(constants.QUALITIES);

const VisualTags = z.enum(constants.VISUAL_TAGS);

const AudioTags = z.enum(constants.AUDIO_TAGS);

const AudioChannels = z.enum(constants.AUDIO_CHANNELS);

const Encodes = z.enum(constants.ENCODES);

const PassthroughStages = z.enum(constants.PASSTHROUGH_STAGES);

// Passthrough can be:
// - true: bypass all stages (backward compatible)
// - array of stages: bypass only specified stages
const PassthroughSchema = z.union([
  z.literal(true),
  z.array(PassthroughStages).min(1),
]);

export type PassthroughValue = z.infer<typeof PassthroughSchema>;
export type PassthroughStage = z.infer<typeof PassthroughStages>;

const SortCriterion = z.object({
  key: z.enum(constants.SORT_CRITERIA),
  direction: z.enum(constants.SORT_DIRECTIONS),
});

export type SortCriterion = z.infer<typeof SortCriterion>;

const StreamTypes = z.enum(constants.STREAM_TYPES);
const Languages = z.enum(constants.LANGUAGES);

export const FormatterTemplateShape = z.object({
  name: formatterTemplate(),
  description: formatterTemplate(),
});

/** Something applied from elsewhere, with what the user said about its updates. */
const AppliedEntry = z.object({
  id: z.string(),
  version: z.string(),
  url: z.string().optional(),
  dismissedVersion: z.string().optional(), // dismissed update notification up to this version
  ignored: z.boolean().optional(), // permanently ignore all future update notifications
});

const Formatter = z.object({
  id: z.enum(constants.FORMATTERS),
  selectedSaved: z.string().optional(),
  definitions: z
    .object({
      custom: FormatterTemplateShape.optional(),
      overrides: z.record(z.string(), FormatterTemplateShape).optional(),
      saved: z.record(z.string(), FormatterTemplateShape).optional(),
    })
    .optional(),
});

const CONFIG_UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PROFILE_PIN_PATTERN = /^\d{4,12}$/;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
/** A plain PIN as entered, or the bcrypt hash it was saved as. */
const PROFILE_LOCK_PATTERN = new RegExp(
  `${PROFILE_PIN_PATTERN.source}|${BCRYPT_HASH_PATTERN.source}`
);

export function isProfileLockHash(value: string): boolean {
  return BCRYPT_HASH_PATTERN.test(value);
}

const PROFILE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/** The first, with id `''`, is the owner. */
const ProfileSchema = z.object({
  // Names the DB partition, so a rename must not touch it.
  id: z
    .string()
    .regex(
      new RegExp(`^$|${PROFILE_ID_PATTERN.source}`),
      'Profile id must be 1-32 characters: lowercase letters, digits, "-" or "_", starting with a letter or digit.'
    ),
  /** Required on every profile but the owner, which falls back to the addon name. */
  name: z.string().min(1).max(32).optional(),
  avatar: z.string().url().max(2048).optional(),
  /** Variants applied while this profile is signed in, in this order. */
  variants: z.array(z.string().regex(PROFILE_ID_PATTERN)).optional(),
  /** `shared` reads and writes the owner's rows, trackers included. */
  history: z.enum(['own', 'shared']).optional(),
  /** Preset ids of the trackers it syncs with; absent is all for the owner, automatic for others. */
  trackers: z.array(z.string().min(1)).max(50).optional(),
  /** Kept out of the picker and apart from the other profiles; still usable by name. */
  hidden: z.boolean().optional(),
  /** The code of a hidden profile's own sign-in address, `/jellyfin/p/<address>`. */
  address: z
    .string()
    .regex(/^[a-z0-9]{10,32}$/)
    .optional(),
  /** A PIN's bcrypt hash; a plain PIN sent here is hashed when the config is saved. */
  lock: z
    .string()
    .regex(PROFILE_LOCK_PATTERN, 'A PIN must be 4 to 12 digits.')
    .optional(),
});

export type Profile = z.infer<typeof ProfileSchema>;

const ProfilesSchema = z.array(ProfileSchema).superRefine((profiles, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
  const others = profiles.filter((p) => p.id !== '');
  const max = config.jellyfin.maxProfiles;
  if (others.length > max) {
    issue(
      max === 0
        ? 'This instance does not allow extra profiles.'
        : `At most ${max} profiles besides the owner.`
    );
  }
  if (profiles.some((p, i) => p.id === '' && i > 0)) {
    issue('The owner must be the first profile.');
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  const addresses = new Set<string>();
  for (const profile of profiles) {
    const owner = profile.id === '';
    if (ids.has(profile.id)) issue(`Duplicate profile id "${profile.id}".`);
    ids.add(profile.id);
    if (!owner && !profile.name) issue(`Profile "${profile.id}" needs a name.`);
    if (owner && (profile.history || profile.address)) {
      issue('The owner keeps its own history and has no address.');
    }
    if (profile.history === 'shared' && profile.trackers) {
      issue(
        `${profile.name} shares the owner's history, so it uses the owner's trackers.`
      );
    }
    if (profile.address) {
      if (addresses.has(profile.address)) {
        issue('Two profiles have the same sign-in address.');
      }
      addresses.add(profile.address);
    }
    if (!profile.name) continue;
    const name = profile.name.trim().toLowerCase();
    if (names.has(name)) {
      issue(`Two profiles are called "${profile.name}".`);
    }
    names.add(name);
    // It would shadow the configuration's own sign-in.
    if (CONFIG_UUID_SHAPE.test(profile.name)) {
      issue(`Profile name "${profile.name}" looks like a configuration id.`);
    }
  }
});

/** No secret is stored: a key's token carries the credential itself. */
const JellyfinApiKeySchema = z.object({
  id: z.string().regex(/^[a-z0-9]{8,32}$/),
  name: z.string().trim().min(1).max(64),
  createdAt: z.string().max(64),
});

export type JellyfinApiKey = z.infer<typeof JellyfinApiKeySchema>;

const MAX_JELLYFIN_API_KEYS = 10;

const JellyfinSettings = z.object({
  /** Resolve streams when an item is opened so clients can offer a version picker. Default on. */
  resolveOnOpen: z.boolean().optional(),
  /** Versions offered per item; the instance setting caps it. */
  maxVersions: z.number().int().min(1).max(500).optional(),
  /** Offer skip markers, when the instance has them enabled at all. Default on. */
  segments: z.boolean().optional(),
  /** Which markers to offer. Absent means all of them. */
  segmentTypes: z.array(z.enum(['Intro', 'Recap', 'Outro'])).optional(),
  /** Send unaired episodes as missing, which clients won't offer to play. Default on. */
  markUnaired: z.boolean().optional(),
  /** Seconds a play waits for its version's tracks; absent uses the instance's. */
  playWait: z.number().int().min(0).max(30).optional(),
  apiKeys: z
    .array(JellyfinApiKeySchema)
    .max(
      MAX_JELLYFIN_API_KEYS,
      `At most ${MAX_JELLYFIN_API_KEYS} API keys per configuration.`
    )
    .superRefine((keys, ctx) => {
      const ids = new Set<string>();
      for (const key of keys) {
        if (ids.has(key.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate API key id "${key.id}".`,
          });
        }
        ids.add(key.id);
      }
    })
    .optional(),
});

export type JellyfinSettings = z.infer<typeof JellyfinSettings>;

const StreamProxyConfig = z.object({
  enabled: z.boolean().optional(),
  id: z.enum(constants.PROXY_SERVICES).optional(),
  url: z.string().optional(),
  publicUrl: z.string().optional(),
  credentials: z.string().optional(),
  publicIp: z.string().optional(),
  proxiedAddons: z.array(z.string().min(1)).optional(),
  proxiedServices: z.array(z.string().min(1)).optional(),
});

export type StreamProxyConfig = z.infer<typeof StreamProxyConfig>;

const ResultLimitOptions = z.object({
  global: z.number().min(1).optional(),
  service: z.number().min(1).optional(),
  addon: z.number().min(1).optional(),
  resolution: z.number().min(1).optional(),
  quality: z.number().min(1).optional(),
  streamType: z.number().min(1).optional(),
  indexer: z.number().min(1).optional(),
  releaseGroup: z.number().min(1).optional(),
  mode: z.enum(['independent', 'conjunctive']).optional(),
});

// const SizeFilter = z.object({
//   min: z.number().min(1).optional(),
//   max: z.number().min(1).optional(),
// });
const SizeFilter = z.object({
  movies: z
    .tuple([z.number().min(0), z.number().min(0)])
    // .object({
    //   min: z.number().min(1).optional(),
    //   max: z.number().min(1).optional(),
    // })
    .optional(),
  series: z
    .tuple([z.number().min(0), z.number().min(0)])
    // .object({
    //   min: z.number().min(1).optional(),
    //   max: z.number().min(1).optional(),
    // })
    .optional(),
  anime: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
});

const SizeFilterOptions = z.object({
  global: SizeFilter.optional(),
  resolution: z.partialRecord(Resolutions, SizeFilter).optional(),
});

const BitrateFilterOptions = z.object({
  useMetadataRuntime: z.boolean().optional().default(true),
  global: SizeFilter.optional(),
  resolution: z.partialRecord(Resolutions, SizeFilter).optional(),
});

/** Only false turns a capability off. */
export const ServiceCapabilityToggles = z.partialRecord(
  z.enum(constants.SERVICE_CAPABILITIES),
  z.boolean()
);

export type ServiceCapabilityToggles = z.infer<typeof ServiceCapabilityToggles>;

const ServiceSchema = z.object({
  id: ServiceIds,
  enabled: z.boolean().optional(),
  credentials: z.record(z.string().min(1), z.union([z.string(), z.boolean()])),
  capabilities: ServiceCapabilityToggles.optional(),
});

export type Service = z.infer<typeof ServiceSchema>;

const ServiceList = z.array(ServiceSchema);

const ResourceSchema = z.enum(constants.RESOURCES);

export type Resource = z.infer<typeof ResourceSchema>;

const ResourceList = z.array(ResourceSchema);

const AddonSchema = z.object({
  instanceId: z.string().min(1).optional(), // uniquely identifies the addon in a given list of addons
  preset: z.object({
    id: z.string(),
    type: z.string(),
    options: z.record(z.string(), z.any()),
  }),
  manifestUrl: z.string().url(),
  enabled: z.boolean(),
  resources: ResourceList.optional(),
  mediaTypes: z.array(z.enum(constants.TYPES)).optional(),
  name: z.string(),
  identifier: z.string().optional(), // true identifier for generating IDs
  displayIdentifier: z.string().optional(), // identifier for display purposes
  timeout: z.number().min(1),
  library: z.boolean().optional(),
  formatPassthrough: z.boolean().optional(),
  resultPassthrough: z.boolean().optional(),
  // forceToTop: z.boolean().optional(),
  pinPosition: z.enum(['top', 'bottom']).optional(),
  serviceWrapped: z.boolean().optional(),
  headers: z.record(z.string().min(1), z.string().min(1)).optional(),
  ip: z.string().optional(),
});

// preset objects are transformed into addons by a preset transformer.
const PresetSchema = z.object({
  type: z.string().min(1), // the preset type e.g. 'torrentio'
  instanceId: z.string().min(1), // uniquely identifies the preset in a given list of presets
  enabled: z.boolean(),
  options: z.record(z.string().min(1), z.any()),
  category: z.string().optional(), // user-defined category for organising addons in the UI
});

export type PresetObject = z.infer<typeof PresetSchema>;

const PresetList = z.array(PresetSchema);

export type Addon = z.infer<typeof AddonSchema>;
export type Preset = z.infer<typeof PresetSchema>;

const DeduplicatorKey = z.enum(constants.DEDUPLICATOR_KEYS);

// deduplicator options.
// can choose what keys to use for identifying duplicates.
// can choose how duplicates are removed specifically.
// we can either
// - keep only 1 result from the highest priority service from the highest priority addon (single_result)
// - keep 1 result for each enabled service from the higest priority addon (per_service)
// - keep 1 result from the highest priority service from each enabled addon (per_addon)
const DeduplicatorMode = z.enum([
  'single_result',
  'per_service',
  'per_addon',
  'disabled',
]);

const DeduplicatorOptions = z.object({
  enabled: z.boolean().optional(),
  excludeAddons: z.array(z.string().min(1)).optional(),
  multiGroupBehaviour: z
    .enum(['keep_all', 'aggressive', 'conservative'])
    .optional(),
  keys: z.array(DeduplicatorKey).optional(),
  cached: DeduplicatorMode.optional(),
  uncached: DeduplicatorMode.optional(),
  p2p: DeduplicatorMode.optional(),
  http: DeduplicatorMode.optional(),
  live: DeduplicatorMode.optional(),
  youtube: DeduplicatorMode.optional(),
  external: DeduplicatorMode.optional(),
  smartDetectAttributes: z
    .array(z.enum(constants.SMART_DETECT_ATTRIBUTES))
    .optional(),
  smartDetectRounding: z.number().min(1).max(50).optional(),
  libraryBehaviour: z
    .enum(constants.DEDUPLICATOR_LIBRARY_BEHAVIOURS)
    .optional(),
  tiebreakers: z
    .array(
      z.object({
        type: z.enum(constants.DEDUPLICATOR_TIEBREAKERS),
        position: z.enum(['before_addon', 'after_addon']),
      })
    )
    .optional(),
  merge: z
    .object({
      enabled: z.boolean().optional(),
      failoverVariants: z.boolean().optional(), // harvest same-release failover URLs
      fields: z.array(z.enum(constants.DEDUPLICATOR_MERGE_FIELDS)).optional(), // metadata to merge
    })
    .optional(),
});

const OptionDefinition = z.looseObject({
  id: z.string().min(1),
  name: z.string(),
  description: z.string(),
  showInSimpleMode: z.boolean().optional(),
  advanced: z.boolean().optional(),
  emptyIsUndefined: z.boolean().optional(),
  type: z.enum([
    'string',
    'password',
    'number',
    'boolean',
    'select',
    'select-with-custom',
    'multi-select',
    'url',
    'alert',
    'socials',
    'oauth',
    'subsection',
    'custom-nntp-servers',
    'nab-endpoint',
    'endpoint',
  ]),
  nab: z
    .object({
      namespace: z.enum(['newznab', 'torznab']),
      preset: z.string().min(1),
    })
    .optional(),
  /** For 'endpoint': the builtin whose `/test` checks the sub-options' values. */
  test: z.object({ builtin: z.string().min(1) }).optional(),
  oauth: z
    .object({
      authorisationUrl: z.string().url(),
      oauthResultField: z.object({
        name: z.string().min(1),
        description: z.string().min(1),
      }),
    })
    .optional(),
  required: z.boolean().optional(),
  default: z.any().optional(),
  forced: z.any().optional(),
  options: z
    .array(
      z.object({
        value: z.any(),
        label: z.string().min(1),
        // for 'nab-endpoint': where this indexer shows the user their api key
        apiKeyUrl: z.string().url().optional(),
      })
    )
    .optional(),
  get subOptions() {
    return z.array(OptionDefinition).optional();
  },
  intent: z
    .enum([
      'alert',
      'info',
      'success',
      'warning',
      'info-basic',
      'success-basic',
      'warning-basic',
      'alert-basic',
    ])
    .optional(),
  subsectionIntent: z
    .enum(['default', 'block', 'inline', 'pill', 'link', 'banner'])
    .optional(),
  buttonIntent: z.string().optional(),
  socials: z
    .array(
      z.object({
        id: z.enum([
          'website',
          'github',
          'discord',
          'ko-fi',
          'patreon',
          'buymeacoffee',
          'github-sponsors',
          'donate',
        ]),
        url: z.string().url(),
      })
    )
    .optional(),
  constraints: z
    .object({
      min: z.number().min(1).optional(), // for string inputs, consider this the minimum length.
      max: z.number().min(1).optional(), // and for number inputs, consider this the minimum and maximum value.
      forceInUi: z.boolean().optional(), // if true, the UI components will enforce these constraints.
    })
    .optional(),
});

export type Option = z.infer<typeof OptionDefinition>;

const NameableRegex = z.object({
  name: z.string().min(0),
  pattern: z.string().min(1),
});

const Group = z.object({
  addons: z.array(z.string().min(1)).min(1),
  condition: z.string().min(1).max(200),
});

export type Group = z.infer<typeof Group>;

// Resolution, Quality, Encode, Visual Tag, Audio Tag, Stream Type, Keyword, Regex, Cached, Uncached, Size

const CatalogModification = z.object({
  id: z.string().min(1), // an id that maps to an actual catalog ID
  type: z.string().min(1), // the type of catalog modification
  name: z.string().optional(), // override the name of the catalog
  shuffle: z.boolean().optional(), // shuffle the catalog
  reverse: z.boolean().optional(), // reverse the catalog
  persistShuffleFor: z.number().min(0).max(24).optional(), // persist the shuffle for a given amount of time (in hours)
  onlyOnDiscover: z.boolean().optional(), // only show the catalog on the discover page
  showOnHome: z.boolean().optional(), // show a genre-requiring catalog on the home page too
  disableSearch: z.boolean().optional(), // disable the search for the catalog
  onlyOnSearch: z.boolean().optional(), // only show the catalog on search results - mutually exclusive with onlyOnDiscover, only available when the catalog has a non-required search extra
  enabled: z.boolean().optional(), // enable or disable the catalog
  usePosterService: z.boolean().optional(), // use rpdb or top poster for posters if supported
  overrideType: z.string().min(1).optional(), // override the type of the catalog
  hideable: z.boolean().optional(), // hide the catalog from the home page
  genreRequired: z.boolean().optional(), // property of whether only a genre is required (showOnHome applies)
  searchable: z.boolean().optional(), // property of whether the catalog is searchable (not a search only catalog)
  addonName: z.string().optional(), // the name of the addon that provides the catalog
});

export type CatalogModification = z.infer<typeof CatalogModification>;

const MergedCatalog = z.object({
  id: z.string().min(1), // unique id for the merged catalog
  name: z.string().min(1), // name of the merged catalog
  type: z.string().min(1), // the type of the merged catalog (movie, series, etc.)
  catalogIds: z.array(z.string().min(1)), // array of catalog ids to merge (format: "id=encode(id)&type=encode(type)") // encoded to handle incorrect splitting
  enabled: z.boolean().optional(), // enable or disable the merged catalog
  deduplicationMethods: z.array(z.enum(['id', 'title'])).optional(), // deduplication methods to apply in order
  mergeMethod: z
    .enum([
      'sequential', // merge in order of catalogIds array
      'interleave', // interleave: 1st from each, then 2nd from each, etc.
      'imdbRating', // sort by IMDB rating (descending)
      'releaseDateAsc', // sort by release date (oldest first)
      'releaseDateDesc', // sort by release date (newest first)
    ])
    .optional(), // defaults to 'sequential' if not specified
});

export type MergedCatalog = z.infer<typeof MergedCatalog>;

export const CacheAndPlaySchema = z
  .object({
    enabled: z.boolean().optional(),
    streamTypes: z.array(z.enum(['usenet', 'torrent'])).optional(),
  })
  .optional();

export type CacheAndPlay = z.infer<typeof CacheAndPlaySchema>;

export const VariantSchema = z.object({
  // The id appears verbatim in the install URL and in the Stremio addon id.
  id: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9_-]{0,31}$/,
      'Variant id must be 1-32 characters: lowercase letters, digits, "-" or "_", starting with a letter or digit.'
    ),
  /** Display label only. Use `set addonName = ...` to rebrand in Stremio. */
  name: z.string().min(1).max(64).optional(),
  enabled: z.boolean().optional(),
  script: z.string(),
  /**
   * Boolean stream expression. When it matches, the variant applies without
   * being named in the URL. An explicit selector applies either way.
   */
  when: streamExpressionOptional().optional(),
});

export type Variant = z.infer<typeof VariantSchema>;

/**
 * What counts as a healthy response. Rules are combined with AND; an empty
 * object means "any 2xx".
 */
export const HealthCheckExpectSchema = z.object({
  /** `200`, `2xx` or `200-299`. Defaults to `2xx`. */
  status: z
    .string()
    .regex(
      /^(\d{3}|\dxx|\d{3}-\d{3})$/,
      'Expected status must be a code (200), a class (2xx) or a range (200-299).'
    )
    .optional(),
  /**
   * Plain case-insensitive substring rather than a pattern: a health check runs
   * this against a remote body the author also chooses, and a regex there is a
   * ready-made way to hang the event loop.
   */
  bodyContains: z.string().min(1).max(200).optional(),
  /** Dotted path into a JSON body, e.g. `services.realdebrid[0].up`. */
  jsonPath: z
    .string()
    .regex(
      /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*|\[\d+\])*$/,
      'JSON path must be dotted keys with optional [n] indexes, e.g. "data.status".'
    )
    .max(200)
    .optional(),
  /** Compared to the value at `jsonPath`. Omit to require any truthy value. */
  jsonValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

export type HealthCheckExpect = z.infer<typeof HealthCheckExpectSchema>;

export const HealthCheckSchema = z.object({
  // Referenced from expressions as health('<id>').
  id: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9_-]{0,31}$/,
      'Health check id must be 1-32 characters: lowercase letters, digits, "-" or "_", starting with a letter or digit.'
    ),
  name: z.string().min(1).max(64).optional(),
  url: z.string().url().max(2048),
  method: z.enum(['GET', 'HEAD']).optional(),
  expect: HealthCheckExpectSchema.optional(),
  /** Seconds a result is considered fresh. Clamped to the operator minimum. */
  ttl: z.number().int().positive().optional(),
  /** Milliseconds. Clamped to the operator maximum. */
  timeout: z.number().int().positive().optional(),
  /** Result when the check itself fails (timeout, DNS, refused URL). */
  onError: z.enum(['unhealthy', 'healthy']).optional(),
});

export type HealthCheck = z.infer<typeof HealthCheckSchema>;

export const VariantSelectorLocationSchema = z.enum(['query', 'path']);
export type VariantSelectorLocation = z.infer<
  typeof VariantSelectorLocationSchema
>;

const MergeStrategy = z.enum(['inherit', 'extend', 'override']);
const BinaryMergeStrategy = z.enum(['inherit', 'override']);

export const ParentConfigSchema = z.object({
  uuid: z.string().uuid(),
  password: z.string().min(1),
  mergeStrategies: z
    .object({
      presets: MergeStrategy.default('inherit'),
      services: MergeStrategy.default('inherit'),
      filters: BinaryMergeStrategy.default('inherit'),
      sorting: BinaryMergeStrategy.default('inherit'),
      formatter: BinaryMergeStrategy.default('inherit'),
      proxy: BinaryMergeStrategy.default('inherit'),
      metadata: BinaryMergeStrategy.default('inherit'),
      misc: BinaryMergeStrategy.default('inherit'),
      branding: BinaryMergeStrategy.default('inherit'),
      fieldOverrides: z
        .record(z.string(), z.enum(['inherit', 'override', 'extend']))
        .optional(),
    })
    .optional(),
});

export type ParentConfig = z.infer<typeof ParentConfigSchema>;

/** A user's rating endpoint, read by `jellyfin/custom-ratings.ts`. */
const RatingSourceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/[a-z0-9]/i, 'Rating source name needs a letter or digit'),
  url: z
    .string()
    .trim()
    .max(2000)
    .regex(
      /^https?:\/\/[^\s/?#]+/i,
      'Rating source URL must start with http:// or https://'
    ),
  icon: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .max(4096)
      .regex(
        /^(https:\/\/|data:image\/)/i,
        'Rating source icon must be an https:// URL or a data:image URI'
      )
      .optional()
  ),
});

export type RatingSource = z.infer<typeof RatingSourceSchema>;

export const UserDataSchema = z.object({
  uuid: z.string().uuid().optional(),
  parentConfig: ParentConfigSchema.optional(),
  variants: z
    .array(VariantSchema)
    .superRefine((variants, ctx) => {
      const seen = new Set<string>();
      for (const variant of variants) {
        if (seen.has(variant.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate variant id "${variant.id}".`,
          });
        }
        seen.add(variant.id);
      }
    })
    .optional(),
  healthChecks: z
    .array(HealthCheckSchema)
    .superRefine((checks, ctx) => {
      const seen = new Set<string>();
      for (const check of checks) {
        if (seen.has(check.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate health check id "${check.id}".`,
          });
        }
        seen.add(check.id);
      }
    })
    .optional(),
  /** Request scoped: the variant ids applied to this instance. Never persisted. */
  activeVariants: z.array(z.string()).optional(),
  /** Request scoped: variant ids activated by their own `when`. Never persisted. */
  autoVariants: z.array(z.string()).optional(),
  /** Request scoped: every health check resolved once for this request. Never persisted. */
  healthResults: z.record(z.string(), z.boolean()).optional(),
  /** Request scoped: where the selector sat in the URL. Never persisted. */
  variantSelectorLocation: VariantSelectorLocationSchema.optional(),
  encryptedPassword: z.string().min(1).optional(),
  trusted: z.boolean().optional(),
  showChanges: z.boolean().optional(),
  /** How often the manifest change notice appears after a save. */
  manifestNotice: z.enum(['always', 'significant', 'never']).optional(),
  /** Preferences only. The credentials themselves live in `linked_accounts`. */
  linkedAccounts: z
    .object({
      pushBehaviour: z.enum(['ask', 'auto', 'never']).optional(),
    })
    .optional(),
  accessKey: z.string().optional(),
  ip: z.string().optional(),
  addonName: z.string().min(1).max(300).optional(),
  addonLogo: z.string().url().optional(),
  addonBackground: z.string().url().optional(),
  addonDescription: z.string().min(1).optional(),
  appliedTemplates: z.array(AppliedEntry).optional(),
  /** Community formatters installed as saved formatters, for their updates. */
  appliedFormatters: z
    .array(AppliedEntry.extend({ saved: z.string() }))
    .optional(),
  excludedResolutions: z.array(Resolutions).optional(),
  includedResolutions: z.array(Resolutions).optional(),
  requiredResolutions: z.array(Resolutions).optional(),
  preferredResolutions: z.array(Resolutions).optional(),
  excludedQualities: z.array(Qualities).optional(),
  includedQualities: z.array(Qualities).optional(),
  requiredQualities: z.array(Qualities).optional(),
  preferredQualities: z.array(Qualities).optional(),
  excludedLanguages: z.array(Languages).optional(),
  includedLanguages: z.array(Languages).optional(),
  requiredLanguages: z.array(Languages).optional(),
  preferredLanguages: z.array(Languages).optional(),
  excludedSubtitles: z.array(Languages).optional(),
  includedSubtitles: z.array(Languages).optional(),
  requiredSubtitles: z.array(Languages).optional(),
  preferredSubtitles: z.array(Languages).optional(),
  excludedVisualTags: z.array(VisualTags).optional(),
  includedVisualTags: z.array(VisualTags).optional(),
  requiredVisualTags: z.array(VisualTags).optional(),
  preferredVisualTags: z.array(VisualTags).optional(),
  excludedAudioTags: z.array(AudioTags).optional(),
  includedAudioTags: z.array(AudioTags).optional(),
  requiredAudioTags: z.array(AudioTags).optional(),
  preferredAudioTags: z.array(AudioTags).optional(),
  excludedAudioChannels: z.array(AudioChannels).optional(),
  includedAudioChannels: z.array(AudioChannels).optional(),
  requiredAudioChannels: z.array(AudioChannels).optional(),
  preferredAudioChannels: z.array(AudioChannels).optional(),
  excludedStreamTypes: z.array(StreamTypes).optional(),
  includedStreamTypes: z.array(StreamTypes).optional(),
  requiredStreamTypes: z.array(StreamTypes).optional(),
  preferredStreamTypes: z.array(StreamTypes).optional(),
  excludedEncodes: z.array(Encodes).optional(),
  includedEncodes: z.array(Encodes).optional(),
  requiredEncodes: z.array(Encodes).optional(),
  preferredEncodes: z.array(Encodes).optional(),
  excludedRegexPatterns: z.array(z.string().min(1)).optional(),
  includedRegexPatterns: z.array(z.string().min(1)).optional(),
  requiredRegexPatterns: z.array(z.string().min(1)).optional(),
  preferredRegexPatterns: z.array(NameableRegex).optional(),
  syncedPreferredRegexUrls: z.array(z.string().url()).optional(),
  syncedExcludedRegexUrls: z.array(z.string().url()).optional(),
  syncedIncludedRegexUrls: z.array(z.string().url()).optional(),
  syncedRequiredRegexUrls: z.array(z.string().url()).optional(),
  syncedRankedRegexUrls: z.array(z.string().url()).optional(),
  syncedPreferredStreamExpressionUrls: z.array(z.string().url()).optional(),
  syncedExcludedStreamExpressionUrls: z.array(z.string().url()).optional(),
  syncedIncludedStreamExpressionUrls: z.array(z.string().url()).optional(),
  syncedRequiredStreamExpressionUrls: z.array(z.string().url()).optional(),
  syncedRankedStreamExpressionUrls: z.array(z.string().url()).optional(),
  excludedReleaseGroups: z.array(z.string().min(1)).optional(),
  includedReleaseGroups: z.array(z.string().min(1)).optional(),
  requiredReleaseGroups: z.array(z.string().min(1)).optional(),
  preferredReleaseGroups: z.array(z.string().min(1)).optional(),
  requiredKeywords: z.array(z.string().min(1)).optional(),
  includedKeywords: z.array(z.string().min(1)).optional(),
  excludedKeywords: z.array(z.string().min(1)).optional(),
  preferredKeywords: z.array(z.string().min(1)).optional(),
  excludeSeederRange: z
    .tuple([z.number().min(0), z.number().min(0)])
    .optional(),
  includeSeederRange: z
    .tuple([z.number().min(0), z.number().min(0)])
    .optional(),
  requiredSeederRange: z
    .tuple([z.number().min(0), z.number().min(0)])
    .optional(),
  seederRangeTypes: z.array(z.enum(['p2p', 'cached', 'uncached'])).optional(),
  excludeAgeRange: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
  includeAgeRange: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
  requiredAgeRange: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
  ageRangeTypes: z.array(z.enum(['usenet', 'debrid', 'p2p'])).optional(),
  digitalReleaseFilter: z
    .object({
      enabled: z.boolean().optional(),
      tolerance: z.number().min(0).max(365).optional(),
      checkResultAge: z.boolean().optional(),
      requestTypes: z.array(z.string()).optional(),
      addons: z.array(z.string()).optional(),
      showInfoOnFilter: z.boolean().optional(),
    })
    .optional(),
  enableSeadex: z.boolean().optional(),
  excludeSeasonPacks: z.boolean().optional(),
  excludeCached: z.boolean().optional(),
  excludeCachedFromAddons: z.array(z.string().min(1)).optional(),
  excludeCachedFromServices: z.array(z.string().min(1)).optional(),
  excludeCachedFromStreamTypes: z.array(StreamTypes).optional(),
  excludeCachedMode: z.enum(['or', 'and']).optional(),
  excludeUncached: z.boolean().optional(),
  excludeUncachedFromAddons: z.array(z.string().min(1)).optional(),
  excludeUncachedFromServices: z.array(z.string().min(1)).optional(),
  excludeUncachedFromStreamTypes: z.array(StreamTypes).optional(),
  excludeUncachedMode: z.enum(['or', 'and']).optional(),
  excludedStreamExpressions: z
    .array(
      z.object({
        expression: streamExpression(),
        enabled: z.boolean().default(true),
      })
    )
    .optional(),
  requiredStreamExpressions: z
    .array(
      z.object({
        expression: streamExpression(),
        enabled: z.boolean().default(true),
      })
    )
    .optional(),
  preferredStreamExpressions: z
    .array(
      z.object({
        expression: streamExpression(),
        enabled: z.boolean().default(true),
      })
    )
    .optional(),
  includedStreamExpressions: z
    .array(
      z.object({
        expression: streamExpression(),
        enabled: z.boolean().default(true),
      })
    )
    .optional(),
  rankedStreamExpressions: z
    .array(
      z.object({
        expression: streamExpression(),
        score: z.number().min(-1_000_000).max(1_000_000),
        enabled: z.boolean().default(true),
      })
    )
    .optional(),
  rankedRegexPatterns: z
    .array(
      z.object({
        pattern: z.string().min(1),
        name: z.string().optional(),
        score: z.number().min(-1_000_000).max(1_000_000),
      })
    )
    .optional(),
  regexOverrides: z
    .array(
      z.object({
        pattern: z.string().min(1),
        name: z.string().optional(),
        score: z.number().min(-1_000_000).max(1_000_000).optional(),
        originalName: z.string().optional(),
        disabled: z.boolean().optional(),
      })
    )
    .optional(),
  selOverrides: z
    .array(
      z.object({
        expression: z.string().min(1),
        score: z.number().min(-1_000_000).max(1_000_000).optional(),
        exprNames: z.array(z.string()).optional(),
        disabled: z.boolean().optional(),
      })
    )
    .optional(),
  // disableGroups: z.boolean().optional(),
  // groups: z
  //   .array(
  //     z.object({
  //       addons: z.array(z.string().min(1)),
  //       condition: z.string().min(1).max(200),
  //     })
  //   )
  //   .optional(),
  dynamicAddonFetching: z
    .object({
      enabled: z.boolean().optional(),
      condition: streamExpressionOptional().optional(),
    })
    .optional(),
  groups: z
    .object({
      enabled: z.boolean().optional(),
      groupings: z
        .array(
          z.object({
            addons: z.array(z.string().min(1)),
            condition: streamExpression(),
          })
        )
        .optional(),
      behaviour: z.enum(['sequential', 'parallel']).optional(),
      onConditionFailure: z
        .enum(['stop', 'skip', 'includeFinished'])
        .optional(),
    })
    .optional(),
  sortCriteria: z.object({
    // global must be defined.
    global: z.array(SortCriterion),
    // results must be from either a movie or series search, so we can safely apply different sort criteria.
    movies: z.array(SortCriterion).optional(),
    series: z.array(SortCriterion).optional(),
    anime: z.array(SortCriterion).optional(),
    // cached and uncached results are a sort criteria themselves, so this can only be applied when cache is high enough in the global
    // sort criteria, and we would have to split the results into two (cached and uncached) lists, and then apply both sort criteria below
    // and then merge the results.
    cached: z.array(SortCriterion).optional(),
    uncached: z.array(SortCriterion).optional(),
    cachedMovies: z.array(SortCriterion).optional(),
    uncachedMovies: z.array(SortCriterion).optional(),
    cachedSeries: z.array(SortCriterion).optional(),
    uncachedSeries: z.array(SortCriterion).optional(),
    cachedAnime: z.array(SortCriterion).optional(),
    uncachedAnime: z.array(SortCriterion).optional(),
  }),
  rpdbApiKey: z.string().optional(),
  // rpdbUseRedirectApi: z.boolean().optional(),
  topPosterApiKey: z.string().optional(),
  aioratingsApiKey: z.string().optional(),
  aioratingsProfileId: z.string().optional(),
  openposterdbApiKey: z.string().optional(),
  openposterdbUrl: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().url().optional()
  ),
  openposterdbParameters: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().optional()
  ),
  customPosterUrl: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().optional()
  ),
  customRatingSources: z
    .array(RatingSourceSchema)
    .max(5)
    .refine((list) => {
      const slugs = list.map((s) =>
        s.name.toLowerCase().replace(/[^a-z0-9]/g, '')
      );
      return new Set(slugs).size === slugs.length;
    }, 'Rating source names must differ in letters or digits')
    .optional(),
  posterService: z
    .enum([
      'rpdb',
      'top-poster',
      'aioratings',
      'openposterdb',
      'custom',
      'none',
    ])
    .optional(),
  usePosterRedirectApi: z.boolean().optional(),
  usePosterServiceForMeta: z.boolean().optional(),
  formatter: Formatter,
  proxy: StreamProxyConfig.optional(),
  resultLimits: ResultLimitOptions.optional(),
  size: SizeFilterOptions.optional(),
  bitrate: BitrateFilterOptions.optional(),
  hideErrors: z.boolean().optional(),
  hideErrorsForResources: z.array(ResourceSchema).optional(),
  // showStatistics: z.boolean().optional(),
  // statisticsPosition: z.enum(['top', 'bottom']).optional(),
  statistics: z
    .object({
      enabled: z.boolean().optional(),
      position: z.enum(['top', 'bottom']).optional(),
      statsToShow: z.array(z.enum(['addon', 'filter', 'timing'])).optional(),
      showFilterStatsOnNoStreams: z.boolean().optional(),
    })
    .optional(),
  tmdbAccessToken: z.string().optional(),
  tmdbApiKey: z.string().optional(),
  tvdbApiKey: z.string().optional(),
  pmdbApiKey: z.string().optional(),
  yearMatching: z
    .object({
      enabled: z.boolean().optional(),
      tolerance: z.number().min(0).max(100).optional(),
      strict: z.boolean().optional(),
      strictTypes: z.array(z.string()).optional(),
      useInitialAirDate: z.boolean().optional(),
      requestTypes: z.array(z.string()).optional(),
      addons: z.array(z.string()).optional(),
    })
    .optional(),
  titleMatching: z
    .object({
      mode: z.enum(['exact', 'contains']).optional(),
      matchYear: z.boolean().optional(),
      yearTolerance: z.number().min(0).max(100).optional(),
      similarityThreshold: z.number().min(0).max(1).optional(),
      enabled: z.boolean().optional(),
      ambiguousResults: z.enum(['keep', 'discard']).optional(),
      requestTypes: z.array(z.string()).optional(),
      addons: z.array(z.string()).optional(),
    })
    .optional(),
  seasonEpisodeMatching: z
    .object({
      enabled: z.boolean().optional(),
      strict: z.boolean().optional(),
      requestTypes: z.array(z.string()).optional(),
      addons: z.array(z.string()).optional(),
    })
    .optional(),
  episodeTitleMatching: z
    .object({
      enabled: z.boolean().optional(),
      similarityThreshold: z.number().min(0).max(1).optional(),
      requestTypes: z.array(z.string()).optional(),
      addons: z.array(z.string()).optional(),
    })
    .optional(),
  languageInference: z
    .object({
      enabled: z.boolean().optional(),
      sources: z.array(z.enum(['title', 'episodeTitle'])).optional(),
    })
    .optional(),
  deduplicator: DeduplicatorOptions.optional(),
  autoPlay: z
    .object({
      enabled: z.boolean().optional(),
      method: z.enum(constants.AUTO_PLAY_METHODS).optional(),
      attributes: z.array(z.enum(constants.AUTO_PLAY_ATTRIBUTES)).optional(),
    })
    .optional(),
  areYouStillThere: z
    .object({
      enabled: z.boolean().optional(),
      episodesBeforeCheck: z.number().min(1).optional(),
      cooldownMinutes: z.number().min(1).optional(),
    })
    .optional(),
  precacheNextEpisode: z.boolean().optional(),
  /** @deprecated Use precacheSelector instead */
  alwaysPrecache: z.boolean().optional(),
  /** @deprecated Use precacheSelector instead */
  precacheCondition: streamExpression().optional(),
  precacheSelector: streamExpression().optional(),
  /** When false, all streams returned by precacheSelector are pinged; defaults to true (first stream only). */
  precacheSingleStream: z.boolean().optional(),
  preloadStreams: z
    .object({
      enabled: z.boolean().optional(),
      selector: streamExpression().optional(),
      /** When false, all streams returned by selector are pinged; defaults to true (first stream only). */
      singleStream: z.boolean().optional(),
    })
    .optional(),
  services: ServiceList.optional(),
  presets: PresetList,
  addonCategoryColors: z.record(z.string(), z.string()).optional(), // maps custom category name → colour key
  catalogModifications: z.array(CatalogModification).optional(),
  newCatalogsDisabled: z.array(z.string()).optional(), // addon instance ids whose catalogs start disabled until saved otherwise
  upstreamCatalogOrder: z.array(z.string()).optional(), // addon instance ids whose catalogs keep the addon's order within their positions
  mergedCatalogs: z.array(MergedCatalog).optional(),
  externalDownloads: z.boolean().optional(),
  cacheAndPlay: CacheAndPlaySchema.optional(),

  autoRemoveDownloads: z.boolean().optional(),
  checkOwned: z.boolean().optional().default(true),
  failover: z
    .object({
      enabled: z.boolean().optional(),
      /** Which result kinds may appear as failover targets. Default ['usenet']. */
      contentTypes: z.array(z.enum(['usenet', 'debrid'])).optional(),
      /** Allow a click on one kind to fail over into a different kind. Default false. */
      allowCrossType: z.boolean().optional(),
      /** Max total failover attempts (after de-duplication) tried after the clicked item. */
      maxAttempts: z.number().min(1).optional(),
      /** Attempts in flight at once. 1 (default) = sequential = current behaviour. */
      parallel: z.number().min(1).optional(),
      /** Delay before starting the next parallel attempt (ms). */
      staggerMs: z.number().min(0).optional(),
      /** How long a ready lower-priority result waits for the clicked / higher-ranked item to catch up before being accepted (ms, parallel only). */
      preferredGraceMs: z.number().min(0).optional(),
      /** Overall deadline before giving up and serving a static error (ms). */
      maxWaitMs: z.number().min(0).optional(),
      position: z.enum(['beforeSEL', 'beforeLimiting', 'last']).optional(),
      /** When true, failover is also applied during background pre-caching of the next episode. Default false. */
      precacheFailover: z.boolean().optional(),
      /** Include non-owned addon debrid URLs (resolved by probing) as failover targets. Default false. */
      includeExternalFailover: z.boolean().optional(),
      /** Max same-release variant attempts tried per release before moving on (0 disables). */
      sameReleaseLimit: z.number().min(0).optional(),
      /** Delay between launching same-release variant attempts (ms). Default 0. */
      duplicateStaggerMs: z.number().min(0).optional(),
      /** When true, only try same-release variants — never fail over to a different release. Default false. */
      onlySameReleaseFailover: z.boolean().optional(),
    })
    .optional(),
  serviceWrap: z
    .object({
      enabled: z.boolean().optional(),
      /** Preset instanceIds to wrap — if empty/absent, all P2P-capable presets are wrapped */
      presets: z.array(z.string().min(1)).optional(),
      /** Which debrid services to use for processing wrapped P2P torrents — if absent, uses all enabled */
      services: z.array(ServiceIds).optional(),
      /** Re-process debrid results from external addons that include torrent info hashes through
       *  additional/different debrid services. Only applies to addons selected in the wrap addons list. */
      reconfigureService: z.boolean().optional(),
    })
    .optional(),
  jellyfin: JellyfinSettings.optional(),
  profiles: ProfilesSchema.optional(),
  remuxDb: z
    .object({
      enabled: z.boolean().optional(),
    })
    .optional(),
});

export type UserData = z.infer<typeof UserDataSchema>;

// Schema DDL has moved to packages/core/src/db/migrations/. Adding a
// new table or column requires a migration file — runtime code no
// longer creates tables.

const strictManifestResourceSchema = z.object({
  name: z.string(),
  types: z.array(z.string()),
  idPrefixes: z.array(z.string()).or(z.null()).optional(),
});

export type StrictManifestResource = z.infer<
  typeof strictManifestResourceSchema
>;

const ManifestResourceSchema = z.union([
  z.string(),
  strictManifestResourceSchema,
]);

const ManifestExtraSchema = z.object({
  name: z.string().min(1),
  isRequired: z.boolean().optional(),
  options: z.array(z.string().or(z.null())).or(z.null()).optional(),
  optionsLimit: z.number().min(1).optional(),
});
const ManifestCatalogSchema = z.looseObject({
  type: z.string(),
  id: z.string().min(1),
  name: z.string().min(1),
  extra: z.array(ManifestExtraSchema).optional(),
  poster: z.string().nullish(),
  background: z.string().nullish(),
  idPrefixes: z.array(z.string()).nullish(),
});

const AddonCatalogDefinitionSchema = z.object({
  type: z.string(),
  id: z.string().min(1),
  name: z.string().min(1),
});

/**
 * The root `watchState` key of an addon declaring the `watch_state` resource.
 */
/**
 * The root `watchState` key. `push` is what we send an addon, `pull` what we
 * read back from it; an addon may declare either or both. Parsed on its own and
 * leniently, so a malformed block costs the capability and not the manifest.
 */
export const WatchStateCapabilitySchema = z.looseObject({
  version: z.coerce.number().optional(),
  viewers: z.boolean().optional(),
  push: z
    .looseObject({
      events: z.array(z.string()).optional(),
      minIntervalMs: z.coerce.number().min(0).optional(),
      bulk: z.boolean().optional(),
    })
    .optional(),
  pull: z
    .looseObject({
      items: z.boolean().optional(),
      watched: z.boolean().optional(),
      watchlist: z.boolean().optional(),
      ratings: z.boolean().optional(),
      ttlSeconds: z.coerce.number().min(0).optional(),
    })
    .optional(),
  // v1 spelling: events sat at the root and meant the push half.
  events: z.array(z.string()).optional(),
  minProgressIntervalMs: z.coerce.number().min(0).optional(),
});

export type WatchStateCapability = z.infer<typeof WatchStateCapabilitySchema>;

export const ManifestSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    description: z.string().optional(),
    version: z.string(),
    types: z.array(z.string()),
    idPrefixes: z.array(z.string()).or(z.null()).optional(),
    resources: z.array(ManifestResourceSchema),
    catalogs: z.array(ManifestCatalogSchema).optional().default([]),
    addonCatalogs: z.array(AddonCatalogDefinitionSchema).optional(),
    background: z.string().or(z.null()).optional(),
    logo: z.string().or(z.null()).optional(),
    contactEmail: z.string().or(z.null()).optional(),
    behaviorHints: z
      .object({
        adult: z.boolean().optional(),
        p2p: z.boolean().optional(),
        configurable: z.boolean().optional(),
        configurationRequired: z.boolean().optional(),
        epgProvider: z.boolean().optional(),
        catchupDays: z.number().optional(),
      })
      .optional(),
    // not part of the manifest scheme, but needed for stremio-addons.net
    stremioAddonsConfig: z
      .object({
        issuer: z.string().min(1),
        signature: z.string().min(1),
      })
      .optional(),
  })
  .passthrough();

export type Manifest = z.infer<typeof ManifestSchema>;

export const SubtitleSchema = z
  .object({
    id: z.string().min(1),
    url: z.string(),
    lang: z.string().min(1),
  })
  .passthrough();

export const SubtitleResponseSchema = z.object({
  subtitles: z.array(SubtitleSchema),
});
export type SubtitleResponse = z.infer<typeof SubtitleResponseSchema>;
export type Subtitle = z.infer<typeof SubtitleSchema>;

/** An archive part as `[url, bytes]`: Stremio drops a stream whose parts are objects. */
export const SourceSchema = z.tuple([z.string(), z.number().nullish()]);

const NNTPServerSchema = z.object({
  username: z.string(),
  password: z.string(),
  host: z.string(),
  port: z.number(),
  ssl: z.boolean(),
  connections: z.number(),
});

export const NNTPServersSchema = z.array(NNTPServerSchema);

export type NNTPServers = z.infer<typeof NNTPServersSchema>;

export const ReleaseKeySchema = z
  .string()
  .regex(WD1_KEY_REGEX)
  .optional()
  .catch(undefined);

export const StreamSchema = z.looseObject({
  url: z.string().or(z.null()).optional(),
  nzbUrl: z.string().or(z.null()).optional(),
  infoUrl: z.string().or(z.null()).optional(),
  releaseKey: ReleaseKeySchema,
  idMatched: z.boolean().optional(),
  servers: z.array(z.string().min(1)).nullable().optional(),
  rarUrls: z.array(SourceSchema).nullable().optional(),
  zipUrls: z.array(SourceSchema).nullable().optional(),
  '7zipUrls': z.array(SourceSchema).nullable().optional(),
  tgzUrls: z.array(SourceSchema).nullable().optional(),
  tarUrls: z.array(SourceSchema).nullable().optional(),
  ytId: z.string().nullable().optional(),
  infoHash: z.string().nullable().optional(),
  fileIdx: z.number().or(z.null()).optional(),
  externalUrl: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  subtitles: z.array(SubtitleSchema).or(z.null()).optional(),
  sources: z.array(z.string().min(1)).or(z.null()).optional(),
  behaviorHints: z
    .looseObject({
      countryWhitelist: z.array(z.string().length(3)).or(z.null()).optional(),
      notWebReady: z.boolean().or(z.null()).optional(),
      bingeGroup: z.string().nullable().optional(),
      proxyHeaders: z
        .object({
          request: z.record(z.string().min(1), z.string().min(1)).optional(),
          response: z.record(z.string().min(1), z.string().min(1)).optional(),
        })
        .optional(),
      videoHash: z.string().nullable().optional(),
      videoSize: z.number().or(z.null()).optional(),
      filename: z.string().nullable().optional(),
    })
    .optional(),
});

export const StreamResponseSchema = z.object({
  streams: z.array(StreamSchema),
});

export type StreamResponse = z.infer<typeof StreamResponseSchema>;

export type Stream = z.infer<typeof StreamSchema>;

/** Best-to-worst provenance tiers for ParsedFile.mediaInfoQuality. */
export const MEDIA_INFO_QUALITY_TIERS = ['probe', 'indexer', 'addon'] as const;

export const MEDIA_INFO_SOURCES = [
  'local',
  ...MEDIA_INFO_BACKFILL_SOURCES,
  'remote',
  'stremthru-addon',
] as const;

export type MediaInfoSource = (typeof MEDIA_INFO_SOURCES)[number];

/** One probed audio or subtitle track; see ParsedMediaTrack in utils/media-info. */
export const MediaTrackSchema = z.object({
  index: z.number().int().nonnegative().optional(),
  lang: z.string().optional(),
  codec: z.string().optional(),
  title: z.string().optional(),
  /** @deprecated the first of `tags` */
  tag: z.string().optional(),
  tags: z.array(z.string()).optional(),
  channels: z.string().optional(),
  bitrate: z.number().optional(),
  sampleRate: z.number().optional(),
  default: z.boolean().optional(),
  forced: z.boolean().optional(),
  commentary: z.boolean().optional(),
  dub: z.boolean().optional(),
  original: z.boolean().optional(),
  hearingImpaired: z.boolean().optional(),
  visualImpaired: z.boolean().optional(),
});
export type MediaTrack = z.infer<typeof MediaTrackSchema>;

export const ParsedFileSchema = z.object({
  releaseGroup: z.string().optional(),
  resolution: z.string().optional(),
  quality: z.string().optional(),
  encode: z.string().optional(),
  audioChannels: z.array(z.string()),
  visualTags: z.array(z.string()),
  audioTags: z.array(z.string()),
  mediaInfoQuality: z.enum(MEDIA_INFO_QUALITY_TIERS).optional(),
  mediaInfoSource: z.enum(MEDIA_INFO_SOURCES).optional(),
  languages: z.array(z.string()),
  subtitles: z.array(z.string()).optional(),
  audioTracks: z.array(MediaTrackSchema).optional(),
  subtitleTracks: z.array(MediaTrackSchema).optional(),
  videoIndex: z.number().int().nonnegative().optional(),
  dvProfile: z.number().int().nonnegative().optional(),
  dvCompatibilityId: z.number().int().nonnegative().optional(),
  dvLevel: z.number().int().nonnegative().optional(),
  subbed: z.boolean().optional(),
  dubbed: z.boolean().optional(),
  title: z.string().optional(),
  year: z.coerce.string().optional(),
  country: z.string().optional(),
  episodeTitle: z.string().optional(),
  seasons: z.array(z.number()).optional(),
  volumes: z.array(z.number()).optional(),
  folderSeasons: z.array(z.number()).optional(),
  folderEpisodes: z.array(z.number()).optional(),
  date: z.string().optional(),
  episodes: z.array(z.number()).optional(),
  editions: z.array(z.string()).optional(),
  regraded: z.boolean().optional(),
  proper: z.boolean().optional(),
  repack: z.boolean().optional(),
  uncensored: z.boolean().optional(),
  unrated: z.boolean().optional(),
  upscaled: z.boolean().optional(),
  network: z.string().optional(),
  site: z.string().optional(),
  container: z.string().optional(),
  extension: z.string().optional(),
  seasonPack: z.boolean().optional(),
  hasChapters: z.boolean().optional(),
});

export const ParsedStreamSchema = z.object({
  id: z.string().min(1),
  proxied: z.boolean().optional(),
  addon: AddonSchema,
  parsedFile: ParsedFileSchema.optional(),
  message: z.string().max(1000).optional(),
  regexMatched: z
    .object({
      name: z.string().optional(),
      pattern: z.string().min(1).optional(),
      index: z.number(),
    })
    .optional(),
  rankedRegexesMatched: z.array(z.string()).optional(),
  regexScore: z.number().optional(),
  keywordMatched: z.boolean().optional(),
  streamExpressionMatched: z
    .object({
      name: z.string().optional(),
      index: z.number(),
    })
    .optional(),

  rankedStreamExpressionsMatched: z
    .array(z.string().min(1).optional())
    .optional(),
  streamExpressionScore: z.number().optional(),
  size: z.number().optional(),
  folderSize: z.number().optional(),
  type: StreamTypes,
  indexer: z.string().optional(),
  /**Age in hours since upload */
  age: z.number().optional(),
  torrent: z
    .object({
      infoHash: z.string().min(1).optional(),
      fileIdx: z.number().optional(),
      seeders: z.number().optional(),
      sources: z.array(z.string().min(1)).optional(),
      private: z.boolean().optional(),
      freeleech: z.boolean().optional(),
      file: z.string().min(1).optional(),
      title: z.string().min(1).optional(),
    })
    .optional(),
  countryWhitelist: z.array(z.string().length(3)).optional(),
  notWebReady: z.boolean().optional(),
  bingeGroup: z.string().min(1).optional(),
  requestHeaders: z.record(z.string().min(1), z.string().min(1)).optional(),
  responseHeaders: z.record(z.string().min(1), z.string().min(1)).optional(),
  videoHash: z.string().min(1).optional(),
  subtitles: z.array(SubtitleSchema).optional(),
  filename: z.string().optional(),
  folderName: z.string().optional(),
  service: z
    .object({
      id: ServiceIds,
      cached: z.boolean(),
    })
    .optional(),
  /**Duration in milliseconds */
  duration: z.number().optional(),
  /**Bitrate in bps */
  bitrate: z.number().optional(),
  library: z.boolean().optional(),
  /** Upstream matched this release against an ID-indexed source, not a text search. */
  idMatched: z.boolean().optional(),
  seadex: z
    .object({
      isBest: z.boolean(),
      isSeadex: z.boolean(),
      method: z.enum(['hash', 'group']).optional(),
    })
    .optional(),
  passthrough: PassthroughSchema.optional(),
  url: z.string().optional(),
  nzbUrl: z.string().optional(),
  infoUrl: z.string().optional(),
  releaseKey: ReleaseKeySchema,
  // Same-release failover targets harvested from discarded duplicates by the
  // deduplicator merge step. Each is another playback URL for the *same*
  // release (a different indexer's NZB or another addon's debrid link).
  failoverVariants: z
    .array(
      z.object({
        url: z.string(),
        type: z.enum(['usenet', 'debrid']),
        serviceId: z.string().optional(),
        filename: z.string().optional(),
        identity: z.string().optional(), // nzbUrl | infoHash | external host+path
        kind: z.enum(['owned', 'external']).optional(), // default 'owned'
        proxied: z.boolean().optional(), // computed at merge time
      })
    )
    .optional(),
  servers: z.array(z.string().min(1)).optional(),
  rarUrls: z.array(SourceSchema).nullable().optional(),
  zipUrls: z.array(SourceSchema).nullable().optional(),
  '7zipUrls': z.array(SourceSchema).nullable().optional(),
  tgzUrls: z.array(SourceSchema).nullable().optional(),
  tarUrls: z.array(SourceSchema).nullable().optional(),
  ytId: z.string().min(1).optional(),
  externalUrl: z.string().min(1).optional(),
  /** Whether the stream has been selected for preloading, should be set to true if the stream is selected */
  preloading: z.boolean().optional(),
  error: z
    .object({
      title: z.string().min(1),
      description: z.string().min(1),
    })
    .optional(),
  originalName: z.string().optional(),
  originalDescription: z.string().optional(),
  extra: z.record(z.string(), z.any()).optional(),
  otherBehaviorHints: z.record(z.string(), z.unknown()).optional(),
});

export type ParsedFile = z.infer<typeof ParsedFileSchema>;

export const ParsedStreams = z.array(ParsedStreamSchema);

export type ParsedStream = z.infer<typeof ParsedStreamSchema>;
export type ParsedStreams = z.infer<typeof ParsedStreams>;

const TrailerSchema = z
  .object({
    source: z.string().optional(),
    type: z.string().optional(),
    name: z.string().nullish(),
  })
  .passthrough();

const MetaLinkSchema = z
  .object({
    name: z.string().min(1),
    category: z.string().min(1),
    url: z.string().url().or(z.string().startsWith('stremio:///')),
  })
  .passthrough();

/** A certification a programme carries. */
const ContentRatingSchema = z
  .object({
    value: z.string(),
    system: z.string().nullish(),
    icon: z.string().nullish(),
  })
  .passthrough();

const ExternalIdsSchema = z.record(
  z.string(),
  z.string().or(z.number()).nullable()
);

const MetaPersonSchema = z.object({
  name: z.string(),
  role: z.string(),
  character: z.string().nullish(),
  photo: z.string().nullish(),
  id: z.string().nullish(),
});

export type MetaPerson = z.infer<typeof MetaPersonSchema>;

const ScoreSchema = z.object({
  source: z.string(),
  value: z.number(),
  scale: z.number().nullish(),
});

const EntrySchema = z.looseObject({ id: z.string(), type: z.string() });

const CollectionSchema = z.object({
  items: z.array(EntrySchema).nullish(),
  sources: z
    .array(
      z.object({
        /** Another addon's manifest id or URL; absent means the same addon. */
        addonId: z.string().nullish(),
        type: z.string(),
        catalogId: z.string(),
        genre: z.string().nullish(),
        name: z.string().nullish(),
      })
    )
    .nullish(),
  layout: z.string().nullish(),
  showAll: z.boolean().nullish(),
  merge: z.string().nullish(),
  shuffle: z.boolean().nullish(),
});

/** Documented in `reference/addon-protocol/metadata`. */
const metaExtensionFields = {
  ids: ExternalIdsSchema.nullish(),
  originalTitle: z.string().nullish(),
  tagline: z.string().nullish(),
  landscapePoster: z.string().nullish(),
  animatedPoster: z.string().nullish(),
  backgroundVideo: z.string().nullish(),
  people: z.array(MetaPersonSchema).nullish(),
  certification: z.string().nullish(),
  certificationLocal: z.string().nullish(),
  criticRating: z.number().or(z.string()).nullish(),
  // Some addons send certifications here instead.
  ratings: z.array(ScoreSchema).nullish().catch(undefined),
  studios: z.array(z.string()).nullish(),
  networks: z.array(z.string()).nullish(),
  countries: z.array(z.string()).nullish(),
  tags: z.array(z.string()).nullish(),
  endDate: z.string().nullish(),
  airDays: z.array(z.string()).nullish(),
  airTime: z.string().nullish(),
  seasons: z
    .array(
      z.object({
        season: z.number(),
        name: z.string().nullish(),
        overview: z.string().nullish(),
        poster: z.string().nullish(),
        released: z.string().nullish(),
      })
    )
    .nullish(),
  collection: CollectionSchema.nullish(),
  birthday: z.string().nullish(),
  deathday: z.string().nullish(),
  birthPlace: z.string().nullish(),
  credits: z.array(EntrySchema).nullish(),
};

const MetaVideoSchema = z
  .object({
    id: z.string(),
    title: z.string().or(z.null()).optional(),
    name: z.string().or(z.null()).optional(),
    released: z.string().nullable().optional(),
    thumbnail: z.string().or(z.null()).optional(),
    streams: z.array(StreamSchema).or(z.null()).optional(),
    available: z.boolean().or(z.null()).optional(),
    episode: z.number().or(z.null()).optional(),
    season: z.number().or(z.null()).optional(),
    trailers: z.array(TrailerSchema).or(z.null()).optional(),
    overview: z.string().or(z.null()).optional(),
    // The video's own ids and credits, never the show's.
    ids: ExternalIdsSchema.nullish(),
    rating: z.number().or(z.string()).nullish(),
    people: z.array(MetaPersonSchema).nullish(),
    startTime: z.string().nullish(),
    endTime: z.string().nullish(),
    runtime: z.string().nullish(),
    releaseInfo: z.string().nullish(),
    genres: z.array(z.string()).nullish(),
    cast: z.array(z.string()).nullish(),
    directors: z.array(z.string()).nullish(),
    links: z.array(MetaLinkSchema).nullish(),
    // Some addons send a display string here.
    ratings: z.array(ContentRatingSchema).nullish().catch(undefined),
    filler: z.boolean().nullish(),
    recap: z.boolean().nullish(),
  })
  .passthrough();

const MetaParsedVideoSchema = MetaVideoSchema.extend({
  streams: z.array(ParsedStreamSchema).or(z.null()).optional(),
});

export const MetaPreviewSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    name: z.string().or(z.null()).optional(),
    poster: z.string().or(z.null()).optional(),
    posterShape: z
      .enum(['square', 'poster', 'landscape', 'regular'])
      .optional(),
    // discover sidebar
    //@deprecated use links instead
    genres: z.array(z.string()).or(z.null()).optional(),
    imdbRating: z.string().or(z.null()).or(z.number()).optional(),
    releaseInfo: z.string().or(z.number()).or(z.null()).optional(),
    //@deprecated
    director: z
      .union([z.array(z.string().or(z.null())), z.null(), z.string()])
      .optional(),
    //@deprecated
    cast: z.array(z.string()).or(z.null()).optional(),
    // background: z.string().min(1).optional(),
    // logo: z.string().min(1).optional(),
    description: z.string().or(z.null()).optional(),
    trailers: z.array(TrailerSchema).or(z.null()).optional(),
    links: z.array(MetaLinkSchema).or(z.null()).optional(),
    // released: z.string().datetime().optional(),
    ...metaExtensionFields,
  })
  .passthrough();

export const MetaSchema = MetaPreviewSchema.extend({
  poster: z.string().or(z.null()).optional(),
  background: z.string().or(z.null()).optional(),
  logo: z.string().or(z.null()).optional(),
  videos: z.array(MetaVideoSchema).or(z.null()).optional(),
  runtime: z.coerce.string().or(z.null()).optional(),
  language: z.string().or(z.null()).optional(),
  country: z.string().or(z.null()).optional(),
  awards: z.string().or(z.null()).optional(),
  website: z.string().url().or(z.null()).optional(),
  behaviorHints: z
    .object({
      defaultVideoId: z.string().or(z.null()).optional(),
      hasScheduledVideo: z.boolean().nullable().optional(),
      hasScheduledVideos: z.boolean().nullable().optional(),
    })
    .passthrough()
    .optional(),
}).passthrough();

export const ParsedMetaSchema = MetaSchema.extend({
  videos: z.array(MetaParsedVideoSchema).optional().nullable(),
});
export type ParsedMeta = z.infer<typeof ParsedMetaSchema>;

export const MetaResponseSchema = z.object({
  meta: MetaSchema,
});
export const CatalogResponseSchema = z.object({
  metas: z.array(MetaPreviewSchema),
});
export type MetaResponse = z.infer<typeof MetaResponseSchema>;
export type CatalogResponse = z.infer<typeof CatalogResponseSchema>;
export type Meta = z.infer<typeof MetaSchema>;
export type MetaPreview = z.infer<typeof MetaPreviewSchema>;

export const AddonCatalogSchema = z
  .object({
    transportName: z.literal('http'),
    transportUrl: z.string().url(),
    manifest: ManifestSchema,
  })
  .passthrough();
export const AddonCatalogResponseSchema = z.object({
  addons: z.array(AddonCatalogSchema),
});
export type AddonCatalogResponse = z.infer<typeof AddonCatalogResponseSchema>;
export type AddonCatalog = z.infer<typeof AddonCatalogSchema>;

export const ExtrasSchema = z
  .object({
    skip: z.coerce.number().optional(),
    genre: z.string().optional(),
    search: z.string().optional(),
    date: z.string().optional(),
    filename: z.string().optional(),
    videoHash: z.string().optional(),
    videoSize: z.coerce.number().optional(),
  })
  .passthrough();
export type Extras = z.infer<typeof ExtrasSchema>;

export const AIOStream = StreamSchema.extend({
  streamData: z
    .object({
      error: z
        .object({
          title: z.string().min(1),
          description: z.string().min(1),
        })
        .optional(),
      proxied: z.boolean().optional(),
      addon: z.string().optional(),
      filename: z.string().optional(),
      folderName: z.string().optional(),
      service: z
        .object({
          id: ServiceIds,
          cached: z.boolean(),
        })
        .optional(),
      parsedFile: ParsedFileSchema.optional(),
      message: z.string().max(1000).optional(),
      regexMatched: z
        .object({
          name: z.string().optional(),
          pattern: z.string().min(1).optional(),
          index: z.number(),
        })
        .optional(),
      rankedRegexesMatched: z.array(z.string()).optional(),
      regexScore: z.number().optional(),
      keywordMatched: z.boolean().optional(),
      streamExpressionMatched: z
        .object({
          name: z.string().optional(),
          index: z.number(),
        })
        .or(z.number())
        .optional(),
      rankedStreamExpressionsMatched: z
        .array(z.string().min(1).optional())
        .optional(),
      streamExpressionScore: z.number().optional(),
      seadex: z
        .object({
          isBest: z.boolean(),
          isSeadex: z.boolean(),
          method: z.enum(['hash', 'group']).optional(),
        })
        .optional(),
      size: z.number().optional(),
      folderSize: z.number().optional(),
      type: StreamTypes.optional(),
      indexer: z.string().optional(),
      age: z.number().or(z.string()).optional(), // Age in hours since upload
      nzbUrl: z.string().or(z.null()).optional(),
      releaseKey: ReleaseKeySchema,
      torrent: z
        .object({
          infoHash: z.string().min(1).optional(),
          fileIdx: z.number().optional(),
          seeders: z.number().optional(),
          sources: z.array(z.string().min(1)).optional(),
          private: z.boolean().optional(),
        })
        .optional(),
      duration: z.number().optional(),
      library: z.boolean().optional(),
      id: z.string().min(1).optional(),
    })
    .optional(),
});

export type AIOStream = z.infer<typeof AIOStream>;

const AIOStreamResponseSchema = z.object({
  streams: z.array(AIOStream),
});
export type AIOStreamResponse = z.infer<typeof AIOStreamResponseSchema>;

const PresetMinimalMetadataSchema = z.object({
  ID: z.string(),
  NAME: z.string(),
  LOGO: z.string().optional(),
  DESCRIPTION: z.string(),
  DISABLED: z
    .object({
      reason: z.string(),
      removed: z.boolean().optional(),
      disabled: z.boolean(),
    })
    .optional(),
  SUPPORTED_RESOURCES: z.array(ResourceSchema),
  SUPPORTED_STREAM_TYPES: z.array(StreamTypes),
  SUPPORTED_SERVICES: z.array(z.string()),
  OPTIONS: z.array(OptionDefinition),
  BUILTIN: z.boolean().optional(),
  CATEGORY: z.enum(constants.PRESET_CATEGORIES).optional(),
});

const PresetMetadataSchema = PresetMinimalMetadataSchema.extend({
  URL: z.array(z.string()),
  TIMEOUT: z.number(),
  USER_AGENT: z.string(),
});

const StatusResponseSchema = z.object({
  version: z.string(),
  tag: z.string(),
  channel: z.enum(['stable', 'nightly', 'dev']),
  commit: z.string(),
  buildTime: z.string(),
  commitTime: z.string(),
  users: z.number().or(z.null()),
  settings: z.object({
    baseUrl: z.string().url().optional(),
    addonName: z.string(),
    customHtml: z.string().optional(),
    featuredTemplateIds: z.array(z.string()).optional(),
    jellyfin: z
      .object({
        enabled: z.boolean(),
        /** Cap on versions per item; a configuration may ask for fewer. */
        maxVersions: z.number(),
        maxAppVersions: z.number(),
        /** `user` leaves the per-configuration switch free; the others force it. */
        resolveOnOpen: z.enum(['always', 'never', 'user']),
        /** How deep a client may page into one library. 0 = uncapped. */
        maxCatalogItems: z.number(),
        /** Catalogs shown as libraries, in the configuration's order. 0 = uncapped. */
        maxLibraries: z.number(),
        /** Profiles a configuration may add beyond its owner. */
        maxProfiles: z.number(),
        /** Whether a user's PIN alone signs it in on a picker address. */
        pinSignIn: z.boolean().optional(),
        /** Trackers one user syncs with at most. */
        maxTrackers: z.number(),
        /** The default wait for tracks on play; absent when nothing is probed. */
        playWait: z.number().optional(),
        segments: z.object({
          enabled: z.boolean(),
          /** In the operator's order; `configuration` needs the configuration's own key. */
          providers: z.array(
            z.object({
              id: z.enum(constants.SEGMENT_PROVIDERS),
              name: z.string(),
              key: z.enum(['none', 'instance', 'configuration']),
            })
          ),
        }),
      })
      .optional(),
    alternateDesign: z.boolean(),
    protected: z.boolean(),
    community: z.object({
      url: z.string().nullable(),
    }),
    /** Read by the community site to confirm who runs a listed instance. */
    communityListing: z.string().optional(),
    oidc: z.object({
      enabled: z.boolean(),
      buttonLabel: z.string(),
      autoRedirect: z.boolean(),
      localLoginEnabled: z.boolean(),
    }),
    regexAccess: z.object({
      level: z.enum(['none', 'trusted', 'all']),
      patterns: z.array(z.string()),
      urls: z.array(z.string()),
      description: z.string().optional(),
    }),
    selSyncAccess: z.object({
      level: z.enum(['all', 'trusted']),
      trustedUrls: z.array(z.string()).optional(),
    }),
    variants: z.object({
      access: z.enum(['none', 'trusted', 'all']),
      max: z.number(),
      maxWork: z.number(),
    }),
    healthChecks: z.object({
      access: z.enum(['none', 'trusted', 'all']),
      max: z.number(),
      minTtl: z.number(),
      maxTimeout: z.number(),
      maxBytes: z.number(),
    }),
    loggingSensitiveInfo: z.boolean(),
    searchApiDisabled: z.boolean(),
    nabApiDisabled: z.boolean(),
    seanimeExtensionVersion: z.string().nullable(),
    metadata: z.object({
      tmdb: z.object({ accessToken: z.boolean(), apiKey: z.boolean() }),
      tvdb: z.object({ apiKey: z.boolean() }),
    }),
    remuxdb: z.object({ enabled: z.boolean() }),
    /** Global analytics master switch (false = no events written anywhere). */
    analyticsEnabled: z.boolean(),
    /** Per-user analytics (configure-page Stats tab) enabled state. */
    userAnalyticsEnabled: z.boolean(),
    /** Whether "stay signed in" is offered when loading a configuration. */
    configSessionsEnabled: z.boolean(),
    forced: z.object({
      proxy: z.object({
        enabled: z.boolean().or(z.null()),
        id: z.string().or(z.null()),
        url: z.string().or(z.null()),
        publicUrl: z.string().or(z.null()),
        publicIp: z.string().or(z.null()),
        credentials: z.string().or(z.null()),
        disableProxiedAddons: z.boolean(),
        proxiedServices: z.array(z.string()).or(z.null()),
      }),
    }),
    defaults: z.object({
      proxy: z.object({
        enabled: z.boolean().or(z.null()),
        id: z.string().or(z.null()),
        url: z.string().or(z.null()),
        publicUrl: z.string().or(z.null()),
        publicIp: z.string().or(z.null()),
        credentials: z.string().or(z.null()),
        proxiedServices: z.array(z.string()).or(z.null()),
      }),
      timeout: z.number().or(z.null()),
    }),
    presets: z.array(PresetMinimalMetadataSchema),
    services: z.partialRecord(
      z.enum(constants.SERVICES),
      z.object({
        id: z.enum(constants.SERVICES),
        name: z.string(),
        shortName: z.string(),
        capabilities: z.array(z.enum(constants.SERVICE_CAPABILITIES)),
        knownNames: z.array(z.string()),
        signUpText: z.string(),
        disabled: z.string().optional(),
        credentials: z.array(OptionDefinition),
      })
    ),
    limits: z.object({
      maxMergedCatalogSources: z.number(),
      maxStreamExpressions: z.number(),
      maxStreamExpressionsTotalCharacters: z.number(),
      maxAddons: z.number(),
      maxFailoverAttempts: z.number(),
      maxParallelAttempts: z.number(),
      maxBackgroundPings: z.number(),
      maxLinkedAccounts: z.number(),
    }),
  }),
});

export type StatusResponse = z.infer<typeof StatusResponseSchema>;
export type PresetMetadata = z.infer<typeof PresetMetadataSchema>;
export type PresetMinimalMetadata = z.infer<typeof PresetMinimalMetadataSchema>;

export const RPDBIsValidResponse = z.object({
  valid: z.boolean(),
});
export type RPDBIsValidResponse = z.infer<typeof RPDBIsValidResponse>;

export const OpenPosterDBIsValidResponse = z.object({
  valid: z.boolean(),
});
export type OpenPosterDBIsValidResponse = z.infer<
  typeof OpenPosterDBIsValidResponse
>;

export const TopPosterIsValidResponse = z.object({
  valid: z.boolean(),
});
export type TopPosterIsValidResponse = z.infer<typeof TopPosterIsValidResponse>;

export const AIOratingsIsValidResponse = z.object({
  valid: z.boolean(),
});
export type AIOratingsIsValidResponse = z.infer<
  typeof AIOratingsIsValidResponse
>;

export const TemplateSchema = z.object({
  metadata: z.object({
    id: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .transform((val) => val ?? crypto.randomUUID()),
    name: z.string().min(1).max(100), // name of the template
    description: z.string().min(1).max(1000), // description of the template
    author: z.string().min(1).max(20), // author of the template
    source: z
      .enum(['builtin', 'custom', 'external', 'community'])
      .optional()
      .default('builtin'),
    version: z
      .stringFormat('semver', /^[0-9]+\.[0-9]+\.[0-9]+$/)
      .optional()
      .default('1.0.0'),
    category: z.string().min(1).max(20), // category of the template
    tags: z.array(z.string().min(1).max(20)).max(5).optional(), // multi-tag; `category` stays as the single-tag fallback
    services: z.array(ServiceIds).optional(),
    serviceRequired: z.boolean().optional(), // whether a service is required for this template or not.
    setToSaveInstallMenu: z.boolean().optional().default(true), // whether to set the menu to save-install after importing the template
    sourceUrl: z.url().optional(), // URL from which the template was imported (for auto-updates)
    inputs: z.array(OptionDefinition).optional(), // template-creator-defined options shown to the user before loading
    changelog: z
      .array(
        z.object({
          date: z.string(),
          version: z.string(),
          content: z.string(),
        })
      )
      .optional(), // version history entries for tracking updates applied by users
    changelogUrl: z.url().optional(), // URL to a remote CHANGELOG.md file (alternative to inline changelog)
  }),
  config: z.any(),
});

export type Template = z.infer<typeof TemplateSchema>;
