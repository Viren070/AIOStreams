import { config as appConfig } from '../config/index.js';
import { getDb } from '../db/db.js';
import { sql } from '../db/sql.js';
import { RedisClientType } from 'redis';
import { Cache, REDIS_PREFIX } from './index.js';
import { createLogger } from '../logging/logger.js';
import { Time } from './time.js';
import {
  registerLockErrorClass,
  resolveErrorCtor,
} from './lock-error-registry.js';
import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';

export { registerLockErrorClass, resolveErrorCtor };

const logger = createLogger('distributed-lock');
const lockPrefix = `${REDIS_PREFIX}lock:`;

// Larger results are stored under a side key and only a pointer is published.
const INLINE_PUBLISH_THRESHOLD_BYTES = 4096;
// Waiters read the side key within milliseconds of the publish.
const RESULT_KEY_TTL_SECONDS = 10;
const MEMORY_SWEEP_INTERVAL_MS = 30 * Time.Second;

const RELEASE_LOCK_LUA =
  'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end';

export interface LockOptions {
  timeout?: number;
  ttl?: number;
  retryInterval?: number;
  type?: 'memory' | 'sql' | 'redis' | 'file';
  lockDir?: string; // Required for file-based locks
}

export interface LockResult<T> {
  result: T;
  cached: boolean;
}

interface StoredResult<T> {
  value?: T;
  error?: Error;
}

interface RedisWaitState {
  maxDeadline: number;
  activeWaiters: number;
  rescheduleTimeout?: () => void;
  cancelRemoteWait?: () => void;
}

interface RedisInflightEntry extends RedisWaitState {
  promise: Promise<LockResult<unknown>>;
  /** After this the lease may have expired, so new callers try to acquire it. */
  sharedUntil: number;
}

function lockTimeoutError(key: string): Error {
  return new Error(`Timed out waiting for redis lock on key: ${key}`);
}

/**
 * Deep-clones a result for same-process joiners. structuredClone alone would
 * turn custom Error classes into plain Errors and Buffers into Uint8Arrays.
 */
function cloneLockValue<T>(value: T, seen?: WeakMap<object, unknown>): T {
  if (value === null || typeof value !== 'object' || value instanceof Error) {
    return value;
  }
  if (Buffer.isBuffer(value)) return Buffer.from(value) as T;
  if (seen?.has(value)) return seen.get(value) as T;
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) {
    try {
      return structuredClone(value);
    } catch {
      return value;
    }
  }
  const isArray = Array.isArray(value);
  const out = isArray ? new Array(value.length) : Object.create(proto);
  (seen ??= new WeakMap()).set(value, out);
  // keys() visits holes as undefined, like the leader's own reads.
  for (const key of isArray ? value.keys() : Object.keys(value)) {
    out[key] = cloneLockValue((value as Record<string, unknown>)[key], seen);
  }
  return out;
}

const warnedUnregisteredClasses = new Set<string>();

// message/name are non-enumerable, so flatten Errors into a revivable,
// class-tagged object before JSON.stringify drops them.
export function flattenError(err: Error) {
  const className = err.constructor?.name;
  if (
    className &&
    className !== 'Error' &&
    !resolveErrorCtor(className) &&
    !warnedUnregisteredClasses.has(className)
  ) {
    warnedUnregisteredClasses.add(className);
    logger.warn(
      `Error class '${className}' crossed a distributed lock without being registered via registerLockErrorClass - a waiter reviving it will get a plain Error instead, so any 'instanceof ${className}' check downstream will silently fail for concurrent duplicate requests.`
    );
  }
  const flat: Record<string, unknown> = {
    __lockError: true,
    className,
    name: err.name,
    message: err.message,
  };
  for (const [k, v] of Object.entries(err)) {
    // cause may hold a non-JSON-safe SDK error (circular refs) - drop it,
    // and never let a field clobber a protocol key.
    if (k !== 'cause' && k !== '__lockError' && k !== 'className') {
      flat[k] = v;
    }
  }
  return flat;
}

export function stringifyLockResult(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, val) =>
      val instanceof Error ? flattenError(val) : val
    );
  } catch (e: any) {
    // e.g. an unanticipated circular field - must not crash the lock.
    logger.error(
      `Failed to serialize lock result, falling back to a minimal error: ${e.message}`
    );
    return JSON.stringify({
      error: flattenError(new Error('Unserializable lock result')),
    });
  }
}

export function parseLockResult<T>(json: string): T {
  // The reviver only rebuilds flattened errors; skip it when none are present.
  if (!json.includes('"__lockError"')) return JSON.parse(json);
  return JSON.parse(json, (_key, val) => {
    if (!val || typeof val !== 'object' || !val.__lockError) return val;
    const ctor = resolveErrorCtor(val.className);
    // DOMException's getters throw unless read off a real instance.
    const err = (
      ctor === DOMException
        ? new DOMException(val.message, val.name)
        : ctor
          ? Object.create(ctor.prototype)
          : new Error()
    ) as Error;
    for (const [k, v] of Object.entries(val)) {
      if (k === '__lockError' || k === 'className') continue;
      // avoids throwing on getter-only accessors, e.g. DOMException.prototype.name
      Object.defineProperty(err, k, {
        value: v,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return err;
  });
}

export function requestLockType(): 'redis' | 'memory' {
  return appConfig.bootstrap.redisUri ? 'redis' : 'memory';
}

export class DistributedLock {
  private static instance: DistributedLock;
  private redis: RedisClientType | null = null;
  private subRedis: RedisClientType | null = null;
  private initialised = false;
  private initialisePromise: Promise<void> | null = null;

  // Same-process callers share one Redis acquire, wait and decode per key.
  private redisInflight = new Map<string, RedisInflightEntry>();

  // In-memory lock storage
  private lastMemorySweep = 0;
  private memoryLocks: Map<
    string,
    {
      owner: string;
      expiresAt: number;
      hasResult?: boolean;
      result?: any;
      error?: Error;
      waiters: Array<{
        resolve: (result: any) => void;
        reject: (error: Error) => void;
      }>;
    }
  > = new Map();

  private constructor() {}

  static getInstance(): DistributedLock {
    if (!this.instance) {
      this.instance = new DistributedLock();
    }
    return this.instance;
  }

  async initialise(): Promise<void> {
    if (this.initialised) return;
    if (this.initialisePromise) {
      await this.initialisePromise;
      return;
    }
    this.initialisePromise = (async () => {
      if (appConfig.bootstrap.redisUri) {
        this.redis = Cache.getRedisClient();
        this.subRedis = this.redis.duplicate();

        this.subRedis.on('error', (err: any) => {
          logger.error(`Redis subscriber client error: ${err.message || err}`);
        });

        this.subRedis.on('reconnecting', () => {
          logger.warn('Redis subscriber client reconnecting');
        });

        this.subRedis.on('end', () => {
          logger.warn('Redis subscriber connection closed');
        });

        await this.subRedis.connect();
        logger.debug('DistributedLock initialised with Redis backend.');
      } else {
        logger.debug('DistributedLock initialised with SQL backend.');
      }
      this.initialised = true;
    })();
    await this.initialisePromise;
  }

  async withLock<T>(
    key: string,
    fn: () => Promise<T>,
    options: LockOptions = {}
  ): Promise<LockResult<T>> {
    await this.initialise();

    if (options.type === 'memory') {
      return this.withMemoryLock(key, fn, options);
    }

    if (options.type === 'file') {
      return this.withFileLock(key, fn, options);
    }

    return this.redis && options.type !== 'sql'
      ? this.withRedisLock(key, fn, options)
      : this.withSqlLock(key, fn, options);
  }

  /** Whether anyone is subscribed to a lock's completion channel. */
  private async hasWaiters(channel: string): Promise<boolean> {
    try {
      const counts = await this.redis!.pubSubNumSub(channel);
      return Number(Object.values(counts ?? {})[0] ?? 0) > 0;
    } catch {
      // Unknown means publish: a missed result is worse than a wasted one.
      return true;
    }
  }

  private async publishResult<T>(
    redisKey: string,
    owner: string,
    doneChannel: string,
    storedResult: StoredResult<T>
  ): Promise<void> {
    const serialized = stringifyLockResult(storedResult);
    if (
      Buffer.byteLength(serialized, 'utf8') > INLINE_PUBLISH_THRESHOLD_BYTES
    ) {
      const resultKey = `${redisKey}:result:${owner}`;
      try {
        await this.redis!.set(resultKey, serialized, {
          EX: RESULT_KEY_TTL_SECONDS,
        });
        // Older replicas ignore __lockResultKey; this error makes them treat
        // the message as a lock timeout, not an empty result.
        await this.redis!.publish(
          doneChannel,
          JSON.stringify({
            error: flattenError(lockTimeoutError(redisKey)),
            __lockResultKey: resultKey,
          })
        );
        return;
      } catch (err: any) {
        logger.warn(
          `Failed to offload large lock result for key ${redisKey}, falling back to inline publish: ${err.message}`
        );
      }
    }
    await this.redis!.publish(doneChannel, serialized);
  }

  private async withRedisLock<T>(
    key: string,
    fn: () => Promise<T>,
    options: LockOptions
  ): Promise<LockResult<T>> {
    const { timeout = 30 * Time.Second, ttl = Time.Minute } = options;

    const existing = this.redisInflight.get(key);
    if (existing && Date.now() < existing.sharedUntil) {
      return this.joinRedisInflight<T>(key, existing, timeout);
    }

    const state: RedisWaitState = {
      maxDeadline: Date.now() + timeout,
      activeWaiters: 1,
    };
    const sharedUntil = Date.now() + ttl;

    let isLocalHolder = false;
    let disarmTimeout: (() => void) | undefined;
    const onBecomeHolder = () => {
      isLocalHolder = true;
      disarmTimeout?.();
    };

    const promise = (async (): Promise<LockResult<T>> => {
      try {
        return await this.executeRedisLock<T>(
          key,
          fn,
          ttl,
          state,
          onBecomeHolder
        );
      } finally {
        // A caller after the lease expired may have replaced this entry.
        if (this.redisInflight.get(key) === state) {
          this.redisInflight.delete(key);
        }
      }
    })();

    // Every local caller may have timed out by the time this rejects.
    promise.catch(() => undefined);
    const entry: RedisInflightEntry = Object.assign(state, {
      promise,
      sharedUntil,
    });
    this.redisInflight.set(key, entry);

    const wait = this.followRedisInflight(
      key,
      entry,
      timeout,
      (res) => res as LockResult<T>
    );
    disarmTimeout = wait.disarmTimeout;
    if (isLocalHolder) disarmTimeout();
    return wait.promise;
  }

  private joinRedisInflight<T>(
    key: string,
    entry: RedisInflightEntry,
    timeout: number
  ): Promise<LockResult<T>> {
    entry.activeWaiters += 1;
    const deadline = Date.now() + timeout;
    if (deadline > entry.maxDeadline) {
      entry.maxDeadline = deadline;
      entry.rescheduleTimeout?.();
    }

    return this.followRedisInflight(key, entry, timeout, (res) => ({
      result: cloneLockValue(res.result) as T,
      cached: true,
    })).promise;
  }

  /**
   * Settles one local caller with the shared run, or times it out on its own.
   * The last caller to time out also stops the remote wait.
   */
  private followRedisInflight<T>(
    key: string,
    entry: RedisInflightEntry,
    timeout: number,
    toResult: (res: LockResult<unknown>) => LockResult<T>
  ): { promise: Promise<LockResult<T>>; disarmTimeout: () => void } {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const promise = new Promise<LockResult<T>>((resolve, reject) => {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        entry.activeWaiters = Math.max(0, entry.activeWaiters - 1);
        if (entry.activeWaiters === 0) {
          entry.cancelRemoteWait?.();
        }
        const error = lockTimeoutError(key);
        logger.error(error.message);
        reject(error);
      }, timeout);

      entry.promise.then(
        (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try {
            resolve(toResult(res));
          } catch (err) {
            reject(err);
          }
        },
        (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      );
    });
    return { promise, disarmTimeout: () => clearTimeout(timer) };
  }

  private async executeRedisLock<T>(
    key: string,
    fn: () => Promise<T>,
    ttl: number,
    entry: RedisWaitState,
    onBecomeHolder: () => void
  ): Promise<LockResult<T>> {
    const owner = randomUUID();
    const redisKey = `${lockPrefix}${key}`;
    const doneChannel = `${redisKey}:done`;

    const acquireLock = async (): Promise<boolean> => {
      const result = await this.redis!.set(redisKey, owner, {
        PX: ttl,
        NX: true,
      });
      return result === 'OK';
    };

    const release = async () => {
      try {
        const released = await this.redis!.eval(RELEASE_LOCK_LUA, {
          keys: [redisKey],
          arguments: [owner],
        });
        if (released) {
          logger.debug(`Releasing redis lock for key: ${key}`);
        }
      } catch (err: any) {
        logger.warn(
          `Failed to release redis lock for key ${key}: ${err.message}`
        );
      }
    };

    if (await acquireLock()) {
      if (entry.activeWaiters === 0) {
        await release();
        throw lockTimeoutError(key);
      }
      onBecomeHolder();
      logger.debug(`Redis lock acquired for key: ${key}`);
      let result: T;
      try {
        result = await fn();
      } catch (e: any) {
        await release();
        try {
          if (await this.hasWaiters(doneChannel)) {
            const errorResult: StoredResult<T> = { error: e };
            await this.publishResult(redisKey, owner, doneChannel, errorResult);
          }
        } catch (pubErr: any) {
          logger.warn(
            `Failed to publish error result for key ${key}: ${pubErr.message}`
          );
        }
        throw e;
      }
      await release();
      // Serialising the result is the expensive part, and with nothing waiting it is thrown away.
      try {
        if (await this.hasWaiters(doneChannel)) {
          const storedResult: StoredResult<T> = { value: result };
          await this.publishResult(redisKey, owner, doneChannel, storedResult);
        }
      } catch (pubErr: any) {
        logger.warn(
          `Failed to publish lock result for key ${key}: ${pubErr.message}`
        );
      }
      return { result, cached: false };
    }

    if (entry.activeWaiters === 0) {
      throw lockTimeoutError(key);
    }

    // Waiter logic
    return new Promise((resolve, reject) => {
      let settled = false;
      let subscribed = false;
      let timeoutId: NodeJS.Timeout | undefined;

      const cleanup = () => {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        if (subscribed) {
          subscribed = false;
          // Only this waiter's listener: others in this process may share the channel.
          this.subRedis!.unsubscribe(doneChannel, subscriber).catch((e) =>
            logger.error(`Error during unsubscribe: ${e.message}`)
          );
        }
      };

      const failTimeout = () => {
        if (settled) return;
        settled = true;
        cleanup();
        const error = lockTimeoutError(key);
        logger.error(error.message);
        reject(error);
      };

      const cancelRemoteWait = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(lockTimeoutError(key));
      };

      const scheduleTimeout = () => {
        if (settled) return;
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
        const remaining = Math.max(0, entry.maxDeadline - Date.now());
        timeoutId = setTimeout(failTimeout, remaining);
      };

      entry.rescheduleTimeout = scheduleTimeout;
      entry.cancelRemoteWait = cancelRemoteWait;

      const runHere = () => {
        onBecomeHolder();
        Promise.resolve()
          .then(fn)
          .then((result) => resolve({ result, cached: false }), reject);
      };

      const subscriber = (message: string) => {
        if (settled) return;
        settled = true;
        cleanup();

        void (async () => {
          try {
            const parsed = parseLockResult<
              StoredResult<T> & { __lockResultKey?: string }
            >(message);
            let storedResult: StoredResult<T>;
            if (
              parsed &&
              typeof parsed === 'object' &&
              typeof parsed.__lockResultKey === 'string'
            ) {
              const payload = await this.redis!.get(
                parsed.__lockResultKey
              ).catch(() => null);
              if (payload === null) {
                if (entry.activeWaiters === 0) {
                  reject(lockTimeoutError(key));
                  return;
                }
                logger.debug(
                  `Lock result for key ${key} could not be read; running it here.`
                );
                runHere();
                return;
              }
              storedResult = parseLockResult<StoredResult<T>>(payload);
            } else {
              storedResult = parsed;
            }

            if (storedResult.error) {
              logger.warn(
                `Received error result for key: ${key} from lock holder.`
              );
              reject(storedResult.error);
            } else {
              logger.debug(
                `Received cached result for key: ${key} via pub/sub.`
              );
              resolve({ result: storedResult.value!, cached: true });
            }
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        })();
      };

      this.subRedis!.subscribe(doneChannel, subscriber)
        .then(() => {
          subscribed = true;
          if (settled) {
            cleanup();
            return;
          }
          scheduleTimeout();
          // Double-check the lock's existence to handle race conditions.
          this.redis!.get(redisKey)
            .then((lockValue) => {
              if (settled) return;
              if (lockValue === null) {
                /*
                 * The holder finished between the failed acquire and the
                 * subscription, so nothing was published to wait for. Running
                 * it here duplicates one request; failing loses the addon.
                 */
                settled = true;
                cleanup();
                logger.debug(
                  `Lock for key ${key} was released before subscription completed; running it here.`
                );
                runHere();
              }
            })
            .catch((err) => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(err);
            });
        })
        .catch((err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        });
    });
  }

  private async withMemoryLock<T>(
    key: string,
    fn: () => Promise<T>,
    options: LockOptions
  ): Promise<LockResult<T>> {
    const { timeout = 30 * Time.Second, ttl = Time.Minute } = options;
    const owner = Math.random().toString(36).substring(2);

    // Clean up expired locks
    const now = Date.now();
    if (now - this.lastMemorySweep >= MEMORY_SWEEP_INTERVAL_MS) {
      this.lastMemorySweep = now;
      for (const [lockKey, lock] of this.memoryLocks.entries()) {
        if (lock.expiresAt < now) {
          this.memoryLocks.delete(lockKey);
        }
      }
    }

    const existingLock = this.memoryLocks.get(key);

    // Try to acquire the lock
    if (!existingLock || existingLock.expiresAt < now) {
      logger.debug(`Memory lock acquired for key: ${key}`);

      const lock: {
        owner: string;
        expiresAt: number;
        hasResult?: boolean;
        result?: T;
        error?: Error;
        waiters: Array<{
          resolve: (result: any) => void;
          reject: (error: Error) => void;
        }>;
      } = {
        owner,
        expiresAt: now + ttl,
        waiters: [],
      };
      this.memoryLocks.set(key, lock);

      let result: T;
      try {
        result = await fn();
        lock.result = result;
        lock.hasResult = true;
        lock.waiters.forEach(({ resolve }) =>
          resolve({ result, cached: true })
        );
        lock.waiters = [];
      } catch (e: any) {
        lock.error = e instanceof Error ? e : new Error(String(e));

        lock.waiters.forEach(({ reject }) => reject(lock.error!));
        lock.waiters = [];

        throw e;
      } finally {
        const cleanupTimer = setTimeout(() => {
          if (this.memoryLocks.get(key) === lock) {
            logger.debug(`Releasing memory lock for key: ${key}`);
            this.memoryLocks.delete(key);
          }
        }, 2000);
        cleanupTimer.unref();
      }

      return { result, cached: false };
    }

    // Wait for the lock holder to finish
    return new Promise<LockResult<T>>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        const errorMessage = `Timed out waiting for memory lock on key: ${key}`;
        logger.error(errorMessage);

        // Remove this waiter from the list
        const waiterIndex = existingLock.waiters.findIndex(
          (w) => w.resolve === waiterResolve
        );
        if (waiterIndex > -1) {
          existingLock.waiters.splice(waiterIndex, 1);
        }

        reject(new Error(errorMessage));
      }, timeout);

      const waiterResolve = (lockResult: LockResult<T>) => {
        clearTimeout(timeoutId);
        logger.debug(
          `Received cached result for key: ${key} from memory lock.`
        );
        resolve(lockResult);
      };

      const waiterReject = (error: Error) => {
        clearTimeout(timeoutId);
        logger.warn(
          `Received error result for key: ${key} from memory lock holder.`
        );
        reject(error);
      };

      if (existingLock.hasResult) {
        waiterResolve({ result: existingLock.result, cached: true });
      } else if (existingLock.error) {
        waiterReject(existingLock.error);
      } else {
        existingLock.waiters.push({
          resolve: waiterResolve,
          reject: waiterReject,
        });
      }
    });
  }

  private async withFileLock<T>(
    key: string,
    fn: () => Promise<T>,
    options: LockOptions
  ): Promise<LockResult<T>> {
    const {
      timeout = 30 * Time.Second,
      ttl = 5 * Time.Minute,
      lockDir,
    } = options;

    if (!lockDir) {
      throw new Error('lockDir is required for file-based locks');
    }

    const owner = Math.random().toString(36).substring(2);
    const lockPath = path.join(lockDir, `${key}.lock`);
    const STALE_TIMEOUT = ttl;

    const acquireLock = async (): Promise<boolean> => {
      try {
        // Check if lock file exists
        const lockExists = await fs
          .access(lockPath)
          .then(() => true)
          .catch(() => false);

        if (lockExists) {
          // Check if lock is stale
          const stats = await fs.stat(lockPath);
          const lockAge = Date.now() - stats.mtimeMs;

          if (lockAge > STALE_TIMEOUT) {
            logger.warn(
              `Stale file lock detected for key ${key} (${Math.round(lockAge / 1000)}s old), removing...`
            );
            await fs.unlink(lockPath).catch(() => {});
          } else {
            logger.debug(
              `File lock exists for key ${key} (${Math.round(lockAge / 1000)}s old), another process is syncing`
            );
            return false;
          }
        }

        // Try to create lock file (atomic operation)
        await fs.mkdir(path.dirname(lockPath), { recursive: true });
        await fs.writeFile(
          lockPath,
          JSON.stringify({
            owner,
            pid: process.pid,
            timestamp: Date.now(),
          }),
          { flag: 'wx' } // Fail if file exists
        );

        return true;
      } catch (error: any) {
        if (error.code === 'EEXIST') {
          logger.debug(`File lock for key ${key} created by another process`);
          return false;
        }
        logger.error(`Error acquiring file lock for key ${key}:`, error);
        return false;
      }
    };

    const releaseLock = async () => {
      try {
        await fs.unlink(lockPath);
        logger.debug(`Released file lock for key: ${key}`);
      } catch (error) {
        logger.debug(
          `Error releasing file lock for key ${key} (may already be released):`,
          error
        );
      }
    };

    const runHolder = async (): Promise<LockResult<T>> => {
      logger.debug(`File lock acquired for key: ${key}`);
      try {
        return { result: await fn(), cached: false };
      } finally {
        await releaseLock();
      }
    };

    if (await acquireLock()) return runHolder();

    logger.debug(
      `Waiting for file lock on key ${key} to be released by another process...`
    );

    const retryInterval = options.retryInterval || 500;
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      await new Promise((res) => setTimeout(res, retryInterval));

      const stats = await fs.stat(lockPath).catch(() => null);
      if (!stats) {
        logger.debug(`File lock released for key ${key}`);
        return { result: undefined as T, cached: true };
      }
      // Only an acquirer clears a stale lock, so a waiter that never re-tries
      // waits out the whole timeout behind a holder that died.
      if (Date.now() - stats.mtimeMs > STALE_TIMEOUT && (await acquireLock())) {
        return runHolder();
      }
    }

    const errorMessage = `Timed out waiting for file lock on key: ${key}`;
    logger.error(errorMessage);
    throw new Error(errorMessage);
  }

  private async withSqlLock<T>(
    key: string,
    fn: () => Promise<T>,
    options: LockOptions
  ): Promise<LockResult<T>> {
    const db = getDb();
    const {
      timeout = 30 * Time.Second,
      ttl = Time.Minute,
      retryInterval = 100,
    } = options;
    const owner = Math.random().toString(36).substring(2);
    const expiresAt = Date.now() + ttl;

    const tryAcquireLock = async (): Promise<boolean> => {
      return db.tx(async (tx) => {
        await tx.exec(
          sql`DELETE FROM distributed_locks WHERE expires_at < ${Date.now()}`
        );

        // ON CONFLICT (...) DO NOTHING works on both SQLite (3.24+) and
        // Postgres. The driver's `rowCount` is normalized.
        const result = await tx.exec(
          sql`INSERT INTO distributed_locks (key, owner, expires_at)
              VALUES (${key}, ${owner}, ${expiresAt})
              ON CONFLICT (key) DO NOTHING`
        );
        const acquired = result.rowCount > 0;
        if (acquired) {
          logger.debug(`SQL lock acquired for key: ${key}`);
        }
        return acquired;
      });
    };

    if (await tryAcquireLock()) {
      let result: T;
      try {
        result = await fn();

        await db.exec(
          sql`UPDATE distributed_locks
              SET result = ${stringifyLockResult({ value: result })}
              WHERE key = ${key} AND owner = ${owner}`
        );
      } catch (e: any) {
        try {
          const errorEntry: StoredResult<T> = { error: e };
          await db.exec(
            sql`UPDATE distributed_locks
                SET result = ${stringifyLockResult(errorEntry)}
                WHERE key = ${key} AND owner = ${owner}`
          );
        } catch (err) {
          logger.error(
            `Failed to write error result to lock for key ${key}:`,
            err
          );
        }
        throw e;
      } finally {
        // Delay release so waiters have time to read the result.
        const cleanupTimer = setTimeout(() => {
          logger.debug(`Releasing SQL lock for key: ${key}`);
          db.exec(
            sql`DELETE FROM distributed_locks WHERE key = ${key} AND owner = ${owner}`
          ).catch(() => undefined);
        }, 2000);
        cleanupTimer.unref();
      }
      return { result, cached: false };
    }

    const startTime = Date.now();
    while (Date.now() - startTime < timeout) {
      const lockRow = await db.maybeOne<{ result: string | null }>(
        sql`SELECT result FROM distributed_locks WHERE key = ${key}`
      );
      if (lockRow && lockRow.result) {
        const storedResult: StoredResult<T> = parseLockResult(lockRow.result);
        if (storedResult.error) {
          logger.warn(`Polled error result for key: ${key} from SQL lock.`);
          throw storedResult.error;
        }
        logger.debug(`Polled cached result for key: ${key} from SQL lock.`);
        return { result: storedResult.value!, cached: true };
      }
      await new Promise((res) => setTimeout(res, retryInterval));
    }
    const errorMessage = `Timed out waiting for SQL lock on key: ${key}`;
    logger.error(errorMessage);
    throw new Error(errorMessage);
  }

  async close(): Promise<void> {
    if (this.subRedis) {
      await this.subRedis.quit();
    }
    this.redisInflight.clear();
    this.initialised = false;
    this.initialisePromise = null;
  }
}
