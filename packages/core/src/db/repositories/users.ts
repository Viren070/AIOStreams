import { UserData, isProfileLockHash } from '../schemas.js';
import { getDb } from '../db.js';
import { join, sql } from '../sql.js';
import { config as appConfig } from '../../config/index.js';
import {
  Cache,
  decryptString,
  deriveKey,
  encryptString,
  generateUUID,
  getTextHash,
  getSimpleTextHash,
  createLogger,
  constants,
  Env,
  verifyHash,
  validateConfig,
  applyMigrations,
  mergeConfigs,
  assertConfigAccessKey,
} from '../../utils/index.js';
import { ConfigProfileRepository } from './config-profiles.js';
import { ConfigSessionRepository } from './config-sessions.js';
import { JellyfinAddressRepository } from './jellyfin-addresses.js';
import { LinkedAccountRepository } from './linked-accounts.js';

const APIError = constants.APIError;
const logger = createLogger('users');

interface UserRow {
  uuid: string;
  password_hash: string;
  config: string;
  config_salt: string;
  created_at: string | Date;
  updated_at?: string | Date;
  accessed_at?: string | Date;
  [k: string]: unknown;
}

function dbError(err: unknown, fallback = constants.ErrorCode.DATABASE_ERROR) {
  if (err instanceof constants.APIError) return err;
  return new APIError(fallback);
}

function toDateString(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

type ConfigRow = UserRow & { touch_due: boolean | number };

const versionOf = (row: UserRow) => toDateString(row.updated_at ?? '');

interface LoadedUser {
  config: UserData;
  version: string;
}

interface ConfigKeyEntry {
  /** Row values the entry was derived from; a change to either invalidates it. */
  passwordHash: string;
  configSalt: string;
  /** Hex, so the entry survives serialisation as a plain value. */
  key: string;
}

const CONFIG_KEY_CACHE_TTL = 24 * 60 * 60;

const configKeyCache = Cache.getInstance<string, string>('config-key', 50000);
/** Sign-ins with the same password share one check and derivation, which run on the libuv pool. */
const derivingConfigKeys = new Map<string, Promise<Buffer>>();

// Concurrent requests can read the same stale timestamp; one update is enough.
const recentTouches = new Map<string, number>();
const MAX_RECENT_TOUCHES = 4096;
const TOUCH_WINDOW_MS = 60_000;

let trustedUuidsSource: string | null | undefined;
let trustedUuidPatterns: RegExp[] = [];

/** Recompiles only when the configured list changes, not per request. */
export function isTrustedUuid(uuid: string): boolean {
  const source = appConfig.userLimits.trusted.uuids;
  if (source !== trustedUuidsSource) {
    trustedUuidsSource = source;
    trustedUuidPatterns = source
      ? source.split(',').map((pattern) => new RegExp(pattern))
      : [];
  }
  return trustedUuidPatterns.some((pattern) => pattern.test(uuid));
}

export class UserRepository {
  static async createUser(
    config: UserData,
    password: string
  ): Promise<{ uuid: string; encryptedPassword: string }> {
    if (password.length < 6) {
      throw new APIError(constants.ErrorCode.USER_NEW_PASSWORD_TOO_SHORT);
    }
    assertConfigAccessKey(config);
    config.trusted = false;
    config.ip = undefined;
    config.activeVariants = undefined;
    config.autoVariants = undefined;
    config.healthResults = undefined;
    config.variantSelectorLocation = undefined;

    let configToValidate: UserData = config;
    if (config.parentConfig?.uuid) {
      let parent: UserData;
      try {
        const rawParent = await this.getRawUser(
          config.parentConfig.uuid,
          config.parentConfig.password
        );
        if (!rawParent) throw new Error('Parent config not found');
        parent = rawParent;
      } catch (error) {
        throw new APIError(
          constants.ErrorCode.PARENT_CONFIG_UNAVAILABLE,
          undefined,
          error instanceof APIError ? error.message : String(error)
        );
      }
      const merged = mergeConfigs(parent, config);
      merged.trusted = parent.trusted || config.trusted;
      configToValidate = merged;
    }

    let validatedConfig: UserData;
    try {
      validatedConfig = await validateConfig(configToValidate, {
        skipErrorsFromAddonsOrProxies: false,
        decryptValues: false,
        increasedManifestTimeout: true,
        bypassManifestCache: true,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Invalid config for new user: ${msg}`);
      throw new APIError(
        constants.ErrorCode.USER_INVALID_CONFIG,
        undefined,
        msg
      );
    }

    const uuid = await this.generateUUID();
    const { encryptedConfig, salt: configSalt } = await this.encryptConfig(
      config.parentConfig?.uuid ? config : validatedConfig,
      password
    );
    const hashedPassword = await getTextHash(password);

    const { success, data } = encryptString(password);
    if (!success) {
      throw new APIError(constants.ErrorCode.ENCRYPTION_ERROR);
    }
    const encryptedPassword = data;

    try {
      await getDb().tx(async (tx) => {
        await tx.exec(
          sql`INSERT INTO users (uuid, password_hash, config, config_salt)
              VALUES (${uuid}, ${hashedPassword}, ${encryptedConfig}, ${configSalt})`
        );
        await JellyfinAddressRepository.syncForUuid(
          tx,
          uuid,
          encryptedPassword,
          validatedConfig.profiles ?? []
        );
      });
      logger.info(`Created a new user with UUID: ${uuid}`);
      return { uuid, encryptedPassword };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to create user: ${msg}`);
      throw dbError(error);
    }
  }

  static async checkUserExists(uuid: string): Promise<boolean> {
    try {
      const row = await getDb().maybeOne(
        sql`SELECT uuid FROM users WHERE uuid = ${uuid}`
      );
      return row !== null;
    } catch (error) {
      logger.error(`Error checking user existence: ${error}`);
      throw new APIError(constants.ErrorCode.DATABASE_ERROR);
    }
  }

  static async getRawUser(
    uuid: string,
    password: string
  ): Promise<UserData | null> {
    try {
      const { config } = await this.loadRawUser(uuid, password);
      logger.info(`Retrieved raw configuration for user ${uuid}`);
      return config;
    } catch (error) {
      if (error instanceof APIError) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Error retrieving user ${uuid}: ${msg}`);
      throw new APIError(constants.ErrorCode.DATABASE_ERROR);
    }
  }

  static async getUser(uuid: string, password: string): Promise<UserData> {
    return (await this.getUserWithVersion(uuid, password)).config;
  }

  static async getUserWithVersion(
    uuid: string,
    password: string
  ): Promise<LoadedUser> {
    try {
      let { config, version } = await this.loadRawUser(uuid, password);

      if (config.parentConfig?.uuid) {
        try {
          const parent = await this.loadRawUser(
            config.parentConfig.uuid,
            config.parentConfig.password
          );
          version = `${version}|${parent.version}`;
          config = mergeConfigs(parent.config, config);
          // mergeConfigs starts from the child, so trust has to be carried
          // over by hand, the way both save paths already do it.
          config.trusted = parent.config.trusted || config.trusted;
          logger.info(
            `Merged parent config ${config.parentConfig!.uuid} for user ${uuid}`
          );
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          logger.warn(
            `Could not load parent config ${config.parentConfig!.uuid} for user ${uuid}: ${msg}`
          );
        }
      }

      logger.info(`Retrieved configuration for user ${uuid}`);
      return { config, version };
    } catch (error) {
      if (error instanceof APIError) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Error retrieving user ${uuid}: ${msg}`);
      throw new APIError(constants.ErrorCode.DATABASE_ERROR);
    }
  }

  static async getVersion({
    uuid,
    parentConfig,
  }: Pick<UserData, 'uuid' | 'parentConfig'>): Promise<string> {
    const uuids = [uuid, parentConfig?.uuid].filter((id) => !!id) as string[];
    const rows = await getDb().query<UserRow>(
      sql`SELECT uuid, updated_at FROM users WHERE uuid IN (${join(uuids.map((id) => sql`${id}`))})`
    );
    const versions = new Map(rows.map((row) => [row.uuid, versionOf(row)]));
    return uuids.map((id) => versions.get(id) ?? 'missing').join('|');
  }

  private static async touchUser(uuid: string): Promise<void> {
    const now = Date.now();
    if ((recentTouches.get(uuid) ?? 0) > now) return;
    recentTouches.delete(uuid);
    if (recentTouches.size >= MAX_RECENT_TOUCHES) {
      recentTouches.delete(recentTouches.keys().next().value!);
    }
    recentTouches.set(uuid, now + TOUCH_WINDOW_MS);
    const db = getDb();
    try {
      await db.exec(
        sql`UPDATE users SET accessed_at = CURRENT_TIMESTAMP
             WHERE uuid = ${uuid}
               AND (accessed_at IS NULL OR accessed_at < ${db.intervalAgo(1, 'hours')})`
      );
    } catch (error) {
      recentTouches.delete(uuid);
      throw error;
    }
  }

  private static async loadRawUser(
    uuid: string,
    password: string
  ): Promise<LoadedUser> {
    const db = getDb();
    // Compare on the database clock; the drivers return timestamps differently.
    const row = await db.maybeOne<ConfigRow>(
      sql`SELECT config, config_salt, password_hash, updated_at,
                 (accessed_at IS NULL OR accessed_at < ${db.intervalAgo(1, 'hours')}) AS touch_due
            FROM users WHERE uuid = ${uuid}`
    );

    if (!row || !row.config) {
      throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
    }

    const key = await this.resolveConfigKey(uuid, password, row);

    if (row.touch_due) await this.touchUser(uuid);

    const decryptedConfig = this.decryptConfigWithKey(row.config, key);

    decryptedConfig.trusted = isTrustedUuid(uuid);
    decryptedConfig.uuid = uuid;
    decryptedConfig.ip = undefined;
    decryptedConfig.activeVariants = undefined;
    decryptedConfig.autoVariants = undefined;
    decryptedConfig.healthResults = undefined;
    decryptedConfig.variantSelectorLocation = undefined;
    return {
      config: applyMigrations(decryptedConfig),
      version: versionOf(row),
    };
  }

  /**
   * Verifies the password and returns the key its config is encrypted with.
   */
  private static async resolveConfigKey(
    uuid: string,
    password: string,
    row: UserRow
  ): Promise<Buffer> {
    const cacheKey = `${uuid}:${getSimpleTextHash(
      `${password}:${appConfig.bootstrap.secretKey}`
    )}`;
    const cached = await this.readCachedConfigKey(cacheKey, row);
    if (cached) {
      return cached;
    }

    let pending = derivingConfigKeys.get(cacheKey);
    if (!pending) {
      pending = this.deriveConfigKey(cacheKey, password, row).finally(() =>
        derivingConfigKeys.delete(cacheKey)
      );
      derivingConfigKeys.set(cacheKey, pending);
    }
    return pending;
  }

  private static async deriveConfigKey(
    cacheKey: string,
    password: string,
    row: UserRow
  ): Promise<Buffer> {
    const isValid = await verifyHash(password, row.password_hash);
    if (!isValid) {
      await configKeyCache.delete(cacheKey);
      throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
    }

    const { key } = await deriveKey(
      `${password}:${appConfig.bootstrap.secretKey}`,
      row.config_salt
    );

    const entry: ConfigKeyEntry = {
      passwordHash: row.password_hash,
      configSalt: row.config_salt,
      key: key.toString('hex'),
    };
    const encrypted = encryptString(JSON.stringify(entry));
    if (encrypted.success) {
      await configKeyCache.set(cacheKey, encrypted.data, CONFIG_KEY_CACHE_TTL);
    }

    return key;
  }

  /**
   * Returns the cached key only when it still matches the stored row. Anything
   * unreadable is dropped rather than reported.
   */
  private static async readCachedConfigKey(
    cacheKey: string,
    row: UserRow
  ): Promise<Buffer | undefined> {
    const cached = await configKeyCache.get(cacheKey);
    if (!cached) return undefined;

    try {
      const { success, data } = decryptString(cached);
      if (!success || !data) {
        await configKeyCache.delete(cacheKey);
        return undefined;
      }
      const entry = JSON.parse(data) as ConfigKeyEntry;
      if (
        entry.passwordHash !== row.password_hash ||
        entry.configSalt !== row.config_salt
      ) {
        return undefined;
      }
      return Buffer.from(entry.key, 'hex');
    } catch {
      await configKeyCache.delete(cacheKey);
      return undefined;
    }
  }

  static async verifyUser(
    uuid: string,
    password: string
  ): Promise<{ createdAt: string }> {
    try {
      const row = await getDb().maybeOne<UserRow>(
        sql`SELECT password_hash, created_at FROM users WHERE uuid = ${uuid}`
      );

      if (!row) {
        throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
      }

      const isValid = await verifyHash(password, row.password_hash);
      if (!isValid) {
        throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
      }

      return { createdAt: toDateString(row.created_at) };
    } catch (error) {
      if (error instanceof APIError) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Error verifying user ${uuid}: ${msg}`);
      throw new APIError(constants.ErrorCode.DATABASE_ERROR);
    }
  }

  static async updateUser(
    uuid: string,
    password: string,
    config: UserData
  ): Promise<void> {
    // Do async pre-work (validation, parent fetch, encryption) outside the
    // transaction. The transaction itself is fast and synchronous-ish.

    if (config.parentConfig?.uuid === uuid) {
      throw new APIError(constants.ErrorCode.PARENT_CONFIG_SELF_REFERENCE);
    }
    assertConfigAccessKey(config);
    config.trusted = isTrustedUuid(uuid);
    config.ip = undefined;
    config.activeVariants = undefined;
    config.autoVariants = undefined;
    config.healthResults = undefined;
    config.variantSelectorLocation = undefined;

    const db = getDb();
    const current = await db.maybeOne<UserRow>(
      sql`SELECT config_salt, password_hash FROM users WHERE uuid = ${uuid}`
    );
    if (!current) {
      throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
    }
    const isValid = await verifyHash(password, current.password_hash);
    if (!isValid) {
      throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
    }

    let configToValidate: UserData = config;
    if (config.parentConfig?.uuid) {
      const rawParent = await this.getRawUser(
        config.parentConfig.uuid,
        config.parentConfig.password
      );
      if (!rawParent) {
        throw new APIError(constants.ErrorCode.PARENT_CONFIG_UNAVAILABLE);
      }
      const merged = mergeConfigs(rawParent, config);
      merged.trusted = rawParent.trusted || config.trusted;
      configToValidate = merged;
    }

    let validatedConfig: UserData;
    try {
      validatedConfig = await validateConfig(configToValidate, {
        skipErrorsFromAddonsOrProxies: false,
        decryptValues: false,
        increasedManifestTimeout: true,
        bypassManifestCache: true,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new APIError(
        constants.ErrorCode.USER_INVALID_CONFIG,
        undefined,
        msg
      );
    }

    const { encryptedConfig } = await this.encryptConfig(
      config.parentConfig?.uuid ? config : validatedConfig,
      password,
      current.config_salt
    );

    const encryptedPassword = encryptString(password);
    if (!encryptedPassword.success) {
      throw new APIError(constants.ErrorCode.ENCRYPTION_ERROR);
    }

    try {
      await db.tx(async (tx) => {
        await tx.exec(
          sql`UPDATE users SET config = ${encryptedConfig}, updated_at = CURRENT_TIMESTAMP WHERE uuid = ${uuid}`
        );
        await JellyfinAddressRepository.syncForUuid(
          tx,
          uuid,
          encryptedPassword.data,
          validatedConfig.profiles ?? []
        );
      });
      logger.info(`Updated user ${uuid} with an updated configuration`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to update user ${uuid}: ${msg}`);
      throw dbError(error);
    }
  }

  static async getUserCount(): Promise<number> {
    try {
      return await getDb().count(sql`SELECT COUNT(*) AS count FROM users`);
    } catch (error) {
      logger.error(`Error getting user count: ${error}`);
      throw new APIError(constants.ErrorCode.DATABASE_ERROR);
    }
  }

  static async deleteUser(uuid: string, password: string): Promise<void> {
    const db = getDb();
    try {
      await db.tx(async (tx) => {
        const row = await tx.maybeOne<UserRow>(
          sql`SELECT password_hash FROM users WHERE uuid = ${uuid}`
        );
        if (!row) {
          throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
        }
        const isValid = await verifyHash(password, row.password_hash);
        if (!isValid) {
          throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
        }
        await tx.exec(sql`DELETE FROM users WHERE uuid = ${uuid}`);
      });
      logger.info(`Deleted user ${uuid}`);
    } catch (error) {
      if (error instanceof APIError) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to delete user ${uuid}: ${msg}`);
      throw new APIError(constants.ErrorCode.DATABASE_ERROR);
    }
  }

  static async pruneUsers(maxDays: number = 30): Promise<number> {
    if (maxDays < 0) {
      return 0;
    }
    try {
      const db = getDb();
      const result = await db.exec(
        sql`DELETE FROM users WHERE accessed_at < ${db.intervalAgo(maxDays, 'days')}`
      );
      const deletedCount = result.rowCount;
      logger.info(`Pruned ${deletedCount} users older than ${maxDays} days`);
      return deletedCount;
    } catch (error) {
      logger.error('Failed to prune users:', error);
      throw new APIError(constants.ErrorCode.DATABASE_ERROR);
    }
  }

  static async changePassword(
    uuid: string,
    currentPassword: string,
    newPassword: string
  ): Promise<{ encryptedPassword: string }> {
    if (newPassword.length < 6) {
      throw new APIError(constants.ErrorCode.USER_NEW_PASSWORD_TOO_SHORT);
    }

    const db = getDb();

    // Load + verify + decrypt outside the transaction.
    const row = await db.maybeOne<UserRow>(
      sql`SELECT config, config_salt, password_hash FROM users WHERE uuid = ${uuid}`
    );
    if (!row) {
      throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
    }
    if (!(await verifyHash(currentPassword, row.password_hash))) {
      throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
    }
    if (await verifyHash(newPassword, row.password_hash)) {
      throw new APIError(
        constants.ErrorCode.USER_NEW_PASSWORD_TOO_SIMPLE,
        undefined,
        'New password cannot be the same as the current password'
      );
    }

    const currentConfig = await this.decryptConfig(
      row.config,
      currentPassword,
      row.config_salt
    );

    const { encryptedConfig, salt: newConfigSalt } = await this.encryptConfig(
      currentConfig,
      newPassword
    );
    const newPasswordHash = await getTextHash(newPassword);
    const { success, data: newEncryptedPasswordToken } =
      encryptString(newPassword);
    if (!success) {
      throw new APIError(constants.ErrorCode.ENCRYPTION_ERROR);
    }

    try {
      await db.tx(async (tx) => {
        await tx.exec(
          sql`UPDATE users
              SET password_hash = ${newPasswordHash},
                  config = ${encryptedConfig},
                  config_salt = ${newConfigSalt},
                  updated_at = CURRENT_TIMESTAMP
              WHERE uuid = ${uuid}`
        );
        // Saved configurations hold the same blob as the install URL, so they
        // break on the next password change unless rotated with it.
        await ConfigProfileRepository.reencryptForUuid(
          tx,
          uuid,
          newEncryptedPasswordToken
        );
        await LinkedAccountRepository.rewriteManifestUrlsForUuid(
          tx,
          uuid,
          newEncryptedPasswordToken
        );
        await JellyfinAddressRepository.reencryptForUuid(
          tx,
          uuid,
          newEncryptedPasswordToken
        );
        // Not rotated like the above: a password change ends them everywhere.
        await ConfigSessionRepository.deleteAllForUuid(uuid, tx);
      });
      logger.info(`Changed password for user ${uuid}`);
      return { encryptedPassword: newEncryptedPasswordToken };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to change password for user ${uuid}: ${msg}`);
      throw dbError(error);
    }
  }

  // --- helpers (unchanged from v2) ---

  private static async encryptConfig(
    config: UserData,
    password: string,
    salt?: string
  ): Promise<{ encryptedConfig: string; salt: string }> {
    // Every stored config passes here, so a PIN is never kept plain.
    for (const profile of config.profiles ?? []) {
      if (profile.lock && !isProfileLockHash(profile.lock))
        profile.lock = await getTextHash(profile.lock);
    }
    const { key, salt: saltUsed } = await deriveKey(
      `${password}:${appConfig.bootstrap.secretKey}`,
      salt
    );
    const configString = JSON.stringify(config);
    const { success, data } = encryptString(configString, key);
    if (!success) {
      throw new APIError(constants.ErrorCode.ENCRYPTION_ERROR);
    }
    return { encryptedConfig: data, salt: saltUsed };
  }

  private static async decryptConfig(
    encryptedConfig: string,
    password: string,
    salt: string
  ): Promise<UserData> {
    const { key } = await deriveKey(
      `${password}:${appConfig.bootstrap.secretKey}`,
      salt
    );
    return this.decryptConfigWithKey(encryptedConfig, key);
  }

  private static decryptConfigWithKey(
    encryptedConfig: string,
    key: Buffer
  ): UserData {
    const { success, data: decryptedString } = decryptString(
      encryptedConfig,
      key
    );
    if (!success || !decryptedString) {
      throw new APIError(constants.ErrorCode.ENCRYPTION_ERROR);
    }
    return JSON.parse(decryptedString);
  }

  private static async generateUUID(count = 1): Promise<string> {
    if (count > 10) {
      throw new APIError(
        constants.ErrorCode.DATABASE_ERROR,
        undefined,
        'Failed to generate a unique UUID'
      );
    }
    const uuid = generateUUID();
    const existing = await this.checkUserExists(uuid);
    return existing ? this.generateUUID(count + 1) : uuid;
  }
}
