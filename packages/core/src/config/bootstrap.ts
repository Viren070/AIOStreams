import { Env } from '../utils/env.js';

/**
 * Bootstrap config - env-only values needed *before* the DB-backed
 * `SettingsStore` is initialised.
 */
export const bootstrap = {
  nodeEnv: Env.NODE_ENV,
  port: Env.PORT,
  baseUrl: Env.BASE_URL,
  internalUrl: Env.INTERNAL_URL,
  internalSecret: Env.INTERNAL_SECRET,
  databaseUri: Env.DATABASE_URI,
  diskCacheDir: Env.DISK_CACHE_DIR,
  redisUri: Env.REDIS_URI,
  redisTimeout: Env.REDIS_TIMEOUT,
  databasePoolSize: Env.DATABASE_POOL_SIZE,
  settingsRefreshInterval: Env.SETTINGS_REFRESH_INTERVAL,
  secretKey: Env.SECRET_KEY,
  auth: Env.AIOSTREAMS_AUTH,
  authAdmins: Env.AIOSTREAMS_AUTH_ADMINS,
  authProxy: Env.AIOSTREAMS_AUTH_PROXY,
  authPermissions: Env.AIOSTREAMS_AUTH_PERMISSIONS,
  logBufferMaxBytes: Env.LOG_BUFFER_MAX_BYTES,
  logBufferMaxEntries: Env.LOG_BUFFER_MAX_ENTRIES,
  version: Env.VERSION,
  tag: Env.TAG,
  channel: Env.CHANNEL,
  description: Env.DESCRIPTION,
  gitCommit: Env.GIT_COMMIT,
  buildTime: Env.BUILD_TIME,
  buildCommitTime: Env.BUILD_COMMIT_TIME,
  systemLifecycleEnabled: Env.SYSTEM_LIFECYCLE_ENABLED,
  enableBuiltInRemux: Env.ENABLE_BUILT_IN_REMUX,
  remuxMaxBufferMb: Env.REMUX_MAX_BUFFER_MB,
} as const;

export type BootstrapConfig = typeof bootstrap;
