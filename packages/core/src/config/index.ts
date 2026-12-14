import { bootstrap, BootstrapConfig } from './bootstrap.js';
import { TaskManager } from '../tasks/index.js';
import { setLogLevel, setLogFormat } from '../logging/logger.js';
import {
  setParsedTitleCacheMaxEntries,
  setRepostSuffixes,
} from '../parser/title.js';
import {
  SettingsStore,
  type SettingsChangeEvent,
  type SettingsChangeListener,
} from './settings-store.js';
import {
  userLimitsSchema,
  loggingSchema,
  recursionSchema,
  apiSchema,
  tasksSchema,
  brandingSchema,
  templatesSchema,
  httpSchema,
  resourcesSchema,
  proxySchema,
  servicesSchema,
  metadataSchema,
  posterSchema,
  rateLimitsSchema,
  presetsSchema,
  builtinsSchema,
  analyticsSchema,
  usenetSchema,
  streamsSchema,
  releaseBlocklistSchema,
  oidcSchema,
  linkedAccountsSchema,
  communitySchema,
  sharesSchema,
  arrSchema,
  jellyfinSchema,
  watchStateSchema,
  remuxdbSchema,
  mediaInfoSchema,
  partySchema,
  appReportsSchema,
  torrentSchema,
  engineSchema,
} from './schema/index.js';

export const runtimeSchemas = {
  branding: brandingSchema,
  templates: templatesSchema,
  logging: loggingSchema,
  api: apiSchema,
  http: httpSchema,
  resources: resourcesSchema,
  userLimits: userLimitsSchema,
  services: servicesSchema,
  proxy: proxySchema,
  poster: posterSchema,
  rateLimits: rateLimitsSchema,
  recursion: recursionSchema,
  tasks: tasksSchema,
  metadata: metadataSchema,
  presets: presetsSchema,
  builtins: builtinsSchema,
  analytics: analyticsSchema,
  usenet: usenetSchema,
  streams: streamsSchema,
  releaseBlocklist: releaseBlocklistSchema,
  oidc: oidcSchema,
  linkedAccounts: linkedAccountsSchema,
  community: communitySchema,
  shares: sharesSchema,
  arr: arrSchema,
  jellyfin: jellyfinSchema,
  watchState: watchStateSchema,
  remuxdb: remuxdbSchema,
  mediaInfo: mediaInfoSchema,
  party: partySchema,
  appReports: appReportsSchema,
  torrent: torrentSchema,
  engine: engineSchema,
} as const;

export const runtimeKeyAliases: Record<string, string> = {
  'userLimits.maxNzbFailoverCount': 'userLimits.maxFailoverAttempts',
  'usenet.maxDownloadConnections': 'usenet.maxConcurrentDownloads',
  'jellyfin.maxPersonas': 'jellyfin.maxProfiles',
  'builtins.getTorrent.lazily': 'builtins.torrent.lookup',
  'builtins.getTorrent.timeout': 'builtins.torrent.lookupTimeout',
  'builtins.getTorrent.concurrency': 'builtins.torrent.fetchConcurrency',
  'builtins.grab.torrentCacheBytes': 'builtins.torrent.fileCacheBytes',
  'builtins.grab.torrentDiskCacheBytes': 'builtins.torrent.fileDiskCacheBytes',
  'builtins.debrid.useTorrentDownloadUrl': 'builtins.torrent.preferFiles',
  'builtins.torrent.minimumBackgroundRefreshInterval':
    'builtins.scrape.minimumBackgroundRefreshInterval',
  'builtins.grab.nzbCacheBytes': 'proxy.nzb.cacheBytes',
  'builtins.grab.nzbDiskCacheBytes': 'proxy.nzb.diskCacheBytes',
};

export const settingsStore = new SettingsStore(
  runtimeSchemas,
  runtimeKeyAliases
);

export const config = new Proxy(
  { bootstrap, ...settingsStore.current },
  {
    get(target, prop, receiver) {
      if (prop === 'bootstrap') return bootstrap;
      if (typeof prop === 'string' && prop in settingsStore.current) {
        return settingsStore.current[
          prop as keyof typeof settingsStore.current
        ];
      }
      return Reflect.get(target, prop, receiver);
    },
  }
) as { bootstrap: BootstrapConfig } & typeof settingsStore.current;

/**
 * Push the resolved logging config into the logger. The logger is constructed at
 * module load with only `process.env` to go on (it is imported by the settings
 * store itself), so this is where a DB-backed level or format actually takes
 * effect. Wired from here rather than inside the logger because the reverse
 * import would cycle: `config/index` → `settings-store` → `logging/logger`.
 */
function applyLoggingConfig(): void {
  setLogLevel(settingsStore.current.logging.logLevel);
  setLogFormat(settingsStore.current.logging.logFormat);
}

export async function initialiseConfig(): Promise<void> {
  await settingsStore.initialise();
  applyLoggingConfig();
  setRepostSuffixes(settingsStore.current.resources.repostSuffixes);
  setParsedTitleCacheMaxEntries(
    settingsStore.current.resources.cache.parsedTitleMaxEntries
  );
  // Also covers another replica's edit: `settings-sync` below reloads the store,
  // which emits here.
  settingsStore.subscribe(({ changed }) => {
    if (changed.has('logging.logLevel') || changed.has('logging.logFormat')) {
      applyLoggingConfig();
    }
    if (changed.has('resources.repostSuffixes')) {
      setRepostSuffixes(settingsStore.current.resources.repostSuffixes);
    }
    if (changed.has('resources.cache.parsedTitleMaxEntries')) {
      setParsedTitleCacheMaxEntries(
        settingsStore.current.resources.cache.parsedTitleMaxEntries
      );
    }
  });

  const intervalSeconds = bootstrap.settingsRefreshInterval;
  TaskManager.register({
    id: 'settings-sync',
    label: 'Sync runtime settings',
    description:
      'Polls the DB settings version and reloads runtime config when another instance has changed it. Keeps multi-instance deployments consistent.',
    category: 'data-sync',
    kind: 'scheduled',
    intervalMs: intervalSeconds * 1000,
    enabled: intervalSeconds > 0,
    destructive: false,
    multiReplica: 'all',
    run: async () => {
      const changed = await settingsStore.refreshIfChanged();
      return {
        ok: true,
        message: changed ? 'reloaded changed settings' : 'up to date',
      };
    },
  });
}

export async function refreshConfigIfChanged(): Promise<boolean> {
  return settingsStore.refreshIfChanged();
}

/**
 * Subscribe to live config changes. Fires after every set/delete/reload that
 * actually changes the effective value of at least one field. Use this to
 * react to UI-driven setting edits without requiring a process restart.
 */
export function subscribeToConfig(
  listener: SettingsChangeListener<typeof runtimeSchemas>
): () => void {
  return settingsStore.subscribe(listener);
}

export type ConfigChangeEvent = SettingsChangeEvent<typeof runtimeSchemas>;
export type ConfigChangeListener = SettingsChangeListener<
  typeof runtimeSchemas
>;

export type AppConfig = typeof config;
export type { RuntimeConfigMetadata } from './types.js';
export { bootstrap, SettingsStore };
export { ConfigStartupError } from './settings-store.js';
export {
  describeSettings,
  type SettingsUiHint,
  type SettingsUiKind,
} from './describe.js';
