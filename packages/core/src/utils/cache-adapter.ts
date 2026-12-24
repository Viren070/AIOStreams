import { config as appConfig } from '../config/index.js';
import { RedisClientType, RESP_TYPES } from 'redis';
import {
  constants as zlib,
  zstdCompress,
  zstdCompressSync,
  zstdDecompress,
  zstdDecompressSync,
} from 'node:zlib';
import { promisify } from 'node:util';
import { REDIS_PREFIX } from './index.js';
import { createLogger } from '../logging/logger.js';
import { getTimeTakenSincePoint } from './time.js';
import { getDb } from '../db/db.js';
import type { DbDriver } from '../db/driver/types.js';
import { sql, join } from '../db/sql.js';
import { withTimeout } from './general.js';

const logger = createLogger('cache');

const REDIS_TIMEOUT = appConfig.bootstrap.redisTimeout;

const compress = promisify(zstdCompress);
const decompress = promisify(zstdDecompress);

/**
 * JSON at or above this many bytes is stored compressed. Below it the saving
 * does not pay for the round trip, and leaving small values as plain strings
 * keeps the format readable by a version that predates compression.
 */
const COMPRESS_THRESHOLD = 4096;
/** zstd frame magic, little-endian: bytes 28 B5 2F FD. */
const ZSTD_MAGIC = 0xfd2fb528;

/** JSON.stringify never emits `(`, so the magic alone identifies the format. */
const isCompressed = (raw: Buffer): boolean =>
  raw.length >= 4 && raw.readUInt32LE(0) === ZSTD_MAGIC;

/** Up to here, handing the work to the thread pool costs more than doing it. */
const SYNC_COMPRESS_MAX = 32 * 1024;
const SYNC_DECOMPRESS_MAX = 8 * 1024;
const SYNC_OUTPUT_MAX = 256 * 1024;

export function encodeValue(value: unknown): string | Buffer | Promise<Buffer> {
  const json = JSON.stringify(value);
  if (json.length < COMPRESS_THRESHOLD) return json;
  const bytes = Buffer.from(json, 'utf8');
  // Told the size, zstd sets up for that much and not for megabytes, which is
  // most of the cost here. The lowest level packs these values about as small.
  const options = {
    params: { [zlib.ZSTD_c_compressionLevel]: 1 },
    pledgedSrcSize: bytes.length,
  };
  return bytes.length <= SYNC_COMPRESS_MAX
    ? zstdCompressSync(bytes, options)
    : compress(bytes, options);
}

/** A small value can still unpack to megabytes. That is left to the thread pool. */
function unpack(raw: Buffer): Buffer | Promise<Buffer> {
  if (raw.length > SYNC_DECOMPRESS_MAX) return decompress(raw);
  try {
    return zstdDecompressSync(raw, { maxOutputLength: SYNC_OUTPUT_MAX });
  } catch (error: any) {
    if (error?.code !== 'ERR_BUFFER_TOO_LARGE') throw error;
    return decompress(raw);
  }
}

export async function decodeValue<V>(raw: Buffer | string): Promise<V> {
  if (typeof raw === 'string') return JSON.parse(raw) as V;
  const json = isCompressed(raw) ? await unpack(raw) : raw;
  return JSON.parse(json.toString('utf8')) as V;
}

const payloadBytes = (payload: string | Buffer): number =>
  typeof payload === 'string'
    ? Buffer.byteLength(payload, 'utf8')
    : payload.length;

/**
 * True when a value is too large to be worth storing. `bytes` is what actually
 * goes to the store, so on Redis that is the compressed size.
 */
function isOversized(bytes: number, prefix: string, key: string): boolean {
  const max = appConfig.resources.cache.maxValueBytes;
  if (!max) return false;
  if (bytes <= max) return false;
  logger.warn(
    { cache: prefix, key, bytes, max },
    'value exceeds the cache size limit, not caching it'
  );
  return true;
}

// Interface that both memory and Redis cache will implement
export interface CacheBackend<K, V> {
  /**
   * `updateTTL` re-arms the entry's expiry. Pass the TTL in seconds: only the
   * memory backend retains the original, so `true` slides nothing elsewhere.
   */
  get(key: K, updateTTL?: boolean | number): Promise<V | undefined>;
  getMany(keys: K[]): Promise<(V | undefined)[]>;
  set(key: K, value: V, ttl: number, forceWrite?: boolean): Promise<void>;
  flush(): Promise<void>;
  delete(key: K): Promise<boolean>;
  update(key: K, value: V): Promise<void>;
  clear(): Promise<void>;
  getTTL(key: K): Promise<number>;
  waitUntilReady(): Promise<void>;
}

// Memory cache implementation
export class MemoryCacheBackend<K, V> implements CacheBackend<K, V> {
  private cache: Map<K, CacheItem<V>>;
  private maxSize: number;
  /** Entries held, or their bytes when weighed by `sizeOf`. */
  private used = 0;
  private sizeOf?: (value: V) => number;

  private static instances: Set<MemoryCacheBackend<any, any>> = new Set();
  private static sweepInterval: NodeJS.Timeout | null = null;
  private static sweepIntervalTime: number = 60_000;
  private static sweepYieldEvery: number = 5000;

  private clone: <T>(value: T) => T;

  constructor(
    maxSize: number,
    options: { clone?: boolean; sizeOf?: (value: V) => number } = {}
  ) {
    this.cache = new Map<K, CacheItem<V>>();
    this.maxSize = maxSize;
    this.sizeOf = options.sizeOf;
    this.clone = options.clone === false ? (value) => value : structuredClone;
    MemoryCacheBackend.instances.add(this);
    MemoryCacheBackend.startSweepInterval();
  }

  private static startSweepInterval() {
    if (MemoryCacheBackend.sweepInterval !== null) return;
    MemoryCacheBackend.sweepInterval = setInterval(() => {
      void MemoryCacheBackend.sweepExpired();
    }, MemoryCacheBackend.sweepIntervalTime);
    MemoryCacheBackend.sweepInterval.unref();
  }

  private static async sweepExpired(): Promise<void> {
    const now = Date.now();
    let visited = 0;
    for (const backend of MemoryCacheBackend.instances) {
      for (const [key, item] of backend.cache) {
        if (now - item.createdAt > item.ttl) backend.remove(key, item);
        if (++visited % MemoryCacheBackend.sweepYieldEvery === 0) {
          await new Promise((resolve) => setImmediate(resolve));
        }
      }
    }
  }

  async get(
    key: K,
    updateTTL: boolean | number = false
  ): Promise<V | undefined> {
    const item = this.cache.get(key);
    if (item) {
      const now = Date.now();
      item.lastAccessed = now;
      if (now - item.createdAt > item.ttl) {
        this.remove(key, item);
        return undefined;
      }
      // Re-inserting keeps Map order as LRU order, so eviction is O(1).
      this.cache.delete(key);
      this.cache.set(key, item);
      if (updateTTL) {
        // A number re-arms with that TTL; `true` reuses the original.
        if (typeof updateTTL === 'number') item.ttl = updateTTL * 1000;
        item.createdAt = now;
      }

      return this.clone(item.value);
    }
    return undefined;
  }

  async getMany(keys: K[]): Promise<(V | undefined)[]> {
    return Promise.all(keys.map((key) => this.get(key)));
  }

  async set(
    key: K,
    value: V,
    ttl: number,
    forceWrite?: boolean
  ): Promise<void> {
    const old = this.cache.get(key);
    if (old) this.remove(key, old);
    const size = this.sizeOf?.(value) ?? 1;
    this.used += size;
    this.cache.set(
      key,
      new CacheItem<V>(
        this.clone(value),
        Date.now(),
        Date.now(),
        ttl * 1000,
        size
      )
    );
    if (this.used > this.maxSize) this.evict();
  }

  async update(key: K, value: V): Promise<void> {
    const item = this.cache.get(key);
    if (item) {
      item.value = value;
      if (this.sizeOf) {
        const size = this.sizeOf(value);
        this.used += size - item.size;
        item.size = size;
      }
    }
  }

  async delete(key: K): Promise<boolean> {
    const item = this.cache.get(key);
    if (item) this.remove(key, item);
    return !!item;
  }

  async clear(): Promise<void> {
    this.cache.clear();
    this.used = 0;
  }

  private remove(key: K, item: CacheItem<V>): void {
    this.cache.delete(key);
    this.used -= item.size;
  }

  async getTTL(key: K): Promise<number> {
    const item = this.cache.get(key);
    if (item) {
      return Math.max(
        0,
        Math.floor((item.createdAt + item.ttl - Date.now()) / 1000)
      );
    }
    return 0;
  }

  /**
   * Drops the least recently used entries, which `get` keeps at the front. A
   * count cache drops a hundredth at a time, as every walk first passes the
   * holes that earlier deletes left there.
   */
  private evict(): void {
    const target = this.sizeOf
      ? this.maxSize
      : this.maxSize - Math.floor(this.maxSize / 100);
    for (const [key, item] of this.cache) {
      if (this.used <= target || this.cache.size <= 1) break;
      this.remove(key, item);
    }
  }

  getSize(): number {
    return this.cache.size;
  }

  getMemoryUsageEstimate(): number {
    let totalSize = 0;
    for (const item of this.cache.values()) {
      try {
        totalSize += Buffer.byteLength(JSON.stringify(item), 'utf8');
      } catch (e) {
        // In case of circular references
      }
    }
    return totalSize;
  }

  async waitUntilReady(): Promise<void> {
    return Promise.resolve();
  }

  async flush(): Promise<void> {
    // Memory writes are synchronous — nothing to flush
  }
}

const FLUSH_INTERVAL = 2000;
const SQL_BATCH_SIZE = 500;

interface BufferedWrite<T> {
  value: T;
  expiresAt: number;
  forceWrite?: boolean;
  bytes: number;
  attempts: number;
}

/** Batches writes to a shared store, one drain at a time. */
class WriteBuffer<T extends string | Buffer> {
  private pending = new Map<string, BufferedWrite<T>>();
  private active = new Map<string, BufferedWrite<T>>();
  /** Forced writes waiting for a drain; a later write or delete cancels one. */
  private deferred = new Map<string, BufferedWrite<T>>();
  private bytes = 0;
  private flushing: Promise<void> | null = null;
  private queued: Promise<void> | null = null;
  private queuedPrefixes: Set<string> | undefined = new Set();
  private queuedKeys = new Set<string>();
  private retryAfter = 0;
  private dropped = 0;
  private static readonly MAX_BYTES = 32 * 1024 * 1024;

  constructor(
    private readonly name: string,
    private readonly maxRetriesQueued: number,
    private readonly write: (
      batch: Map<string, BufferedWrite<T>>
    ) => Promise<boolean>
  ) {}

  set(
    key: string,
    value: T,
    valueBytes: number,
    ttl: number,
    forceWrite?: boolean
  ): Promise<void> | void {
    const bytes = valueBytes + Buffer.byteLength(key);
    this.deferred.delete(key);
    const old = this.pending.get(key);
    if (old) this.bytes -= old.bytes;
    const item = {
      value,
      expiresAt: Math.round(Date.now() + ttl * 1000),
      forceWrite,
      attempts: 0,
      bytes,
    };
    if (!this.append(key, item)) {
      // Its bytes are already deducted, and the old value must not be flushed.
      if (old) this.pending.delete(key);
      // A forced write waits for the running drain instead of being dropped.
      if (forceWrite && this.flushing) return this.admitAfterDrain(key, item);
      // The buffer may be full during retry backoff; drain it to fit the write.
      // Other writes are only dropped while a drain is running and still full.
      const draining =
        !this.flushing && this.pending.size ? this.flush() : undefined;
      if (draining && this.append(key, item))
        return forceWrite ? this.flush() : undefined;
      this.warnDropped(bytes);
      return forceWrite ? draining : undefined;
    }
    if (forceWrite) return this.flush();
    if (
      !this.queued &&
      Date.now() >= this.retryAfter &&
      (this.pending.size >= 100 || this.bytes >= WriteBuffer.MAX_BYTES / 2)
    ) {
      void this.flush();
    }
  }

  /** Readable buffered write; skips forced writes and failed retries. */
  get(key: string): BufferedWrite<T> | undefined {
    const item = this.pending.get(key) ?? this.active.get(key);
    if (
      !item ||
      item.forceWrite ||
      item.attempts ||
      item.expiresAt <= Date.now()
    )
      return;
    return item;
  }

  private async admitAfterDrain(
    key: string,
    item: BufferedWrite<T>
  ): Promise<void> {
    this.deferred.set(key, item);
    for (;;) {
      while (this.flushing) await this.flushing;
      if (this.deferred.get(key) !== item) return;
      if (this.append(key, item)) break;
      if (!this.pending.size) {
        this.deferred.delete(key);
        return this.warnDropped(item.bytes);
      }
      // Nothing is draining, so this moves everything else out of pending.
      void this.flush();
      if (this.append(key, item)) break;
    }
    this.deferred.delete(key);
    return this.flush();
  }

  private warnDropped(bytes: number): void {
    if (this.dropped++ === 0)
      logger.warn(
        { cache: this.name, bytes },
        'cache write buffer full, dropping writes'
      );
  }

  private append(key: string, item: BufferedWrite<T>): boolean {
    if (
      (this.pending.size >= 16_384 && !this.pending.has(key)) ||
      this.bytes + item.bytes > WriteBuffer.MAX_BYTES
    )
      return false;
    this.pending.set(key, item);
    this.bytes += item.bytes;
    return true;
  }

  /** Flushes the key's buffered write; false if it is queued for retry. */
  async flushKey(key: string): Promise<boolean> {
    if (this.pending.has(key)) await this.flush([], new Set([key]));
    else if (this.active.has(key)) await this.flushing;
    return !this.pending.has(key) && !this.active.has(key);
  }

  flush(
    prefixes?: readonly string[],
    keys?: ReadonlySet<string>
  ): Promise<void> {
    if (!this.pending.size) return this.flushing ?? Promise.resolve();
    if (this.flushing) {
      // Merge into the follow-up; an untargeted flush makes it a full drain.
      if (!prefixes) this.queuedPrefixes = undefined;
      else for (const prefix of prefixes) this.queuedPrefixes?.add(prefix);
      if (keys) for (const key of keys) this.queuedKeys.add(key);
      return (this.queued ??= this.flushing.then(() => {
        const next = this.queuedPrefixes;
        const nextKeys = this.queuedKeys;
        this.queuedPrefixes = new Set();
        this.queuedKeys = new Set();
        this.queued = null;
        return this.flush(next && [...next], nextKeys);
      }));
    }
    if (prefixes) {
      const candidates = prefixes.length ? this.pending.keys() : (keys ?? []);
      for (const key of candidates) {
        if (
          !keys?.has(key) &&
          !prefixes.some((prefix) => key.startsWith(prefix))
        )
          continue;
        const item = this.pending.get(key);
        if (!item) continue;
        this.pending.delete(key);
        this.bytes -= item.bytes;
        this.active.set(key, item);
      }
      if (!this.active.size) return Promise.resolve();
    } else {
      this.active = this.pending;
      this.pending = new Map();
      this.bytes = 0;
    }
    this.dropped = 0;
    this.flushing = this.drain().finally(() => {
      this.active.clear();
      this.flushing = null;
    });
    return this.flushing;
  }

  private async drain(): Promise<void> {
    try {
      if (await this.write(this.active)) return;
    } catch (err) {
      logger.error({ err, cache: this.name }, 'failed to flush cache writes');
    }
    // Only unwritten keys are left in active; a newer pending value wins.
    this.retryAfter = Date.now() + FLUSH_INTERVAL;
    let dropped = 0;
    for (const [key, item] of this.active) {
      if (this.pending.has(key) || item.expiresAt <= Date.now()) continue;
      if (
        ++item.attempts >= 3 ||
        this.pending.size >= this.maxRetriesQueued ||
        !this.append(key, item)
      )
        dropped++;
    }
    if (dropped)
      logger.warn(
        { cache: this.name, dropped },
        'dropped cache writes after failed flushes'
      );
  }

  async delete(key: string): Promise<boolean> {
    const deferred = this.deferred.delete(key);
    const item = this.pending.get(key);
    if (item) {
      this.bytes -= item.bytes;
      this.pending.delete(key);
    }
    const writing = this.active.delete(key);
    // Order the backing-store delete after a write already sent to the DB.
    if (writing) await this.flushing;
    return deferred || !!item || writing;
  }

  async clear(prefix: string): Promise<void> {
    for (const key of this.deferred.keys()) {
      if (key.startsWith(prefix)) this.deferred.delete(key);
    }
    for (const [key, item] of this.pending) {
      if (key.startsWith(prefix)) {
        this.pending.delete(key);
        this.bytes -= item.bytes;
      }
    }
    let writing = false;
    for (const key of this.active.keys()) {
      if (key.startsWith(prefix)) {
        this.active.delete(key);
        writing = true;
      }
    }
    if (writing) await this.flushing;
  }
}

// Redis cache implementation with timeout handling
export class RedisCacheBackend<K, V> implements CacheBackend<K, V> {
  private client: RedisClientType;
  /** Same connection, replies as Buffers so compressed values survive. */
  private bufferClient: ReturnType<RedisClientType['withTypeMapping']>;
  private prefix: string;
  private maxSize: number;
  private timeout: number;

  private static readonly writes = new WriteBuffer<string | Buffer>(
    'redis',
    1000,
    (batch) => RedisCacheBackend.drainWriteBuffer(batch)
  );
  private static flushInterval: NodeJS.Timeout | null = null;
  private static clientRef: RedisClientType | null = null;
  private static timeoutRef: number = REDIS_TIMEOUT;
  private static readonly encoding = new Map<string, Promise<void>>();

  constructor(
    redisClient: RedisClientType,
    prefix: string = REDIS_PREFIX,
    maxSize: number = appConfig.resources.cache.defaultMaxSize,
    timeout: number = REDIS_TIMEOUT
  ) {
    this.client = redisClient;
    this.bufferClient = redisClient.withTypeMapping({
      [RESP_TYPES.BLOB_STRING]: Buffer,
    });
    this.prefix = prefix;
    this.maxSize = maxSize;
    this.timeout = timeout;

    // Store client reference for static operations
    RedisCacheBackend.clientRef = redisClient;
    RedisCacheBackend.timeoutRef = timeout;

    RedisCacheBackend.startFlushInterval();
  }

  private getKey(key: K): string {
    return `${REDIS_PREFIX}${this.prefix}${String(key)}`;
  }

  private static async flushKey(key: string): Promise<boolean> {
    const encoding = this.encoding.get(key);
    if (encoding) await encoding;
    return this.writes.flushKey(key);
  }

  private static startFlushInterval() {
    if (RedisCacheBackend.flushInterval !== null) return;
    RedisCacheBackend.flushInterval = setInterval(() => {
      void RedisCacheBackend.writes.flush();
    }, FLUSH_INTERVAL);
    RedisCacheBackend.flushInterval.unref();
  }

  async get(
    key: K,
    updateTTL: boolean | number = false
  ): Promise<V | undefined> {
    const redisKey = this.getKey(key);
    if (typeof updateTTL === 'number' && updateTTL > 0) {
      if (!(await RedisCacheBackend.flushKey(redisKey))) return undefined;
    } else {
      const buffered = RedisCacheBackend.writes.get(redisKey);
      if (buffered) return decodeValue<V>(buffered.value);
    }

    return withTimeout(
      async () => {
        const data = await this.bufferClient.get(redisKey);
        if (!data || data.length === 0) return undefined;

        // Only a caller-supplied TTL can slide this: the stored value
        // carries no TTL of its own.
        if (typeof updateTTL === 'number' && updateTTL > 0) {
          await this.client.expire(redisKey, updateTTL);
        }

        return decodeValue<V>(data as Buffer);
      },
      undefined,
      {
        timeout: this.timeout,
        shouldProceed: () => this.client.isOpen,
        getContext: () => `getting key ${String(key)} from Redis`,
      }
    );
  }

  async getMany(keys: K[]): Promise<(V | undefined)[]> {
    if (keys.length === 0) return [];
    // Chunks bound each reply and its decompression. They share one deadline,
    // and a late chunk is never copied into the returned array.
    const deadline = Date.now() + this.timeout;
    const size = appConfig.bootstrap.redisMgetBatchSize;
    const results = new Array<V | undefined>(keys.length).fill(undefined);
    const missing: number[] = [];
    const remote: string[] = [];
    type Decoded = [index: number, value: V | undefined];
    let local: Promise<Decoded>[] = [];
    // Buffered values decode under the same deadline as the remote reads.
    const settleLocal = async (): Promise<boolean> => {
      const batch = local;
      local = [];
      const remaining = deadline - Date.now();
      const decoded =
        remaining > 0
          ? await withTimeout(() => Promise.all(batch), undefined, {
              timeout: remaining,
              getContext: () =>
                `decoding ${batch.length} buffered Redis values`,
            })
          : undefined;
      if (!decoded) return false;
      for (const [i, value] of decoded) results[i] = value;
      return true;
    };
    for (let i = 0; i < keys.length; i++) {
      const key = this.getKey(keys[i]);
      const item = RedisCacheBackend.writes.get(key);
      if (!item) {
        missing.push(i);
        remote.push(key);
        continue;
      }
      local.push(
        decodeValue<V>(item.value).then(
          (value): Decoded => [i, value],
          (): Decoded => [i, undefined]
        )
      );
      if (local.length === size && !(await settleLocal())) return results;
    }
    if (local.length && !(await settleLocal())) return results;
    for (let offset = 0; offset < remote.length; offset += size) {
      const remaining = deadline - Date.now();
      if (remaining <= 0 || !this.client.isOpen) break;
      const batch = remote.slice(offset, offset + size);
      const values = await withTimeout(
        async () => {
          const raws = (await this.bufferClient.mGet(
            batch
          )) as (Buffer | null)[];
          return Promise.all(
            raws.map((raw) =>
              raw?.length
                ? decodeValue<V>(raw).catch(() => undefined)
                : undefined
            )
          );
        },
        undefined,
        {
          timeout: remaining,
          getContext: () => `getting ${batch.length} keys from Redis`,
        }
      );
      if (!values) break;
      values.forEach((value, i) => (results[missing[offset + i]] = value));
    }
    return results;
  }

  async set(
    key: K,
    value: V,
    ttl: number,
    forceWrite?: boolean
  ): Promise<void> {
    if (ttl === 0) return;
    const redisKey = this.getKey(key);
    const enqueue = (payload: string | Buffer) => {
      const bytes = payloadBytes(payload);
      if (isOversized(bytes, this.prefix, String(key))) return;
      return RedisCacheBackend.writes.set(
        redisKey,
        payload,
        bytes,
        ttl,
        forceWrite
      );
    };
    const payload = encodeValue(value);
    const { encoding } = RedisCacheBackend;
    if (!(payload instanceof Promise)) {
      encoding.delete(redisKey);
      return enqueue(payload);
    }
    // Flushes wait for pending compressions; a superseded one is discarded.
    const pending: Promise<void> = payload
      .then((data) => {
        const latest = encoding.get(redisKey);
        return latest === pending ? enqueue(data) : latest;
      })
      .catch((err) =>
        logger.warn({ err }, 'failed to compress Redis cache value')
      );
    encoding.set(redisKey, pending);
    try {
      await pending;
    } finally {
      if (encoding.get(redisKey) === pending) encoding.delete(redisKey);
    }
  }

  static async flushPrefixes(names?: string[]): Promise<void> {
    const prefixes = names?.map((name) => REDIS_PREFIX + name);
    const pending: Promise<void>[] = [];
    for (const [key, job] of this.encoding) {
      if (!prefixes || prefixes.some((prefix) => key.startsWith(prefix)))
        pending.push(job);
    }
    if (pending.length) await Promise.all(pending);
    await this.writes.flush(prefixes);
  }

  private static async drainWriteBuffer(
    bufferToFlush: Map<string, BufferedWrite<string | Buffer>>
  ): Promise<boolean> {
    if (!RedisCacheBackend.clientRef) return false;

    const start = Date.now();

    let pipeline: ReturnType<RedisClientType['multi']> | undefined;
    for (const [key, item] of bufferToFlush.entries()) {
      const ttl = item.expiresAt - start;
      if (ttl <= 0) continue;
      pipeline ??= RedisCacheBackend.clientRef.multi();
      pipeline.set(key, item.value, { PX: ttl });
    }
    if (!pipeline) return true;

    const flushed = await withTimeout(
      async () => {
        await pipeline.exec();
        return true;
      },
      false,
      {
        timeout: RedisCacheBackend.timeoutRef,
        shouldProceed: () => RedisCacheBackend.clientRef?.isOpen ?? false,
        getContext: () => 'flushing Redis write buffer',
      }
    );
    if (flushed) {
      logger.debug('Flushed Redis write buffer', {
        items: bufferToFlush.size,
        timeTaken: getTimeTakenSincePoint(start),
      });
    }
    return flushed;
  }

  async update(key: K, value: V): Promise<void> {
    const redisKey = this.getKey(key);
    const payload = await encodeValue(value);
    if (isOversized(payloadBytes(payload), this.prefix, String(key))) return;
    if (!(await RedisCacheBackend.flushKey(redisKey))) return;

    await withTimeout(
      async () => {
        // Get current TTL
        const ttl = await this.client.ttl(redisKey);
        if (ttl <= 0) return false; // Key doesn't exist or has no TTL

        // Update value but keep the same TTL
        await this.client.set(redisKey, payload, {
          EX: ttl,
        });
        return true;
      },
      false,
      {
        timeout: this.timeout,
        shouldProceed: () => this.client.isOpen,
        getContext: () => `updating key ${String(key)} in Redis`,
      }
    );
  }

  async delete(key: K): Promise<boolean> {
    const redisKey = this.getKey(key);
    const encoding = RedisCacheBackend.encoding.delete(redisKey);
    const wasBuffered =
      (await RedisCacheBackend.writes.delete(redisKey)) || encoding;

    return withTimeout<boolean>(
      async () => {
        const result = await this.client.del(redisKey);
        return wasBuffered || result > 0;
      },
      false,
      {
        timeout: this.timeout,
        shouldProceed: () => this.client.isOpen,
        getContext: () => `deleting key ${String(key)} from Redis`,
      }
    );
  }

  async clear(): Promise<void> {
    const prefix = `${REDIS_PREFIX}${this.prefix}`;
    for (const key of RedisCacheBackend.encoding.keys()) {
      if (key.startsWith(prefix)) RedisCacheBackend.encoding.delete(key);
    }
    await RedisCacheBackend.writes.clear(prefix);
    await withTimeout(
      async () => {
        // Delete all keys with this cache's prefix. Must include the global
        // `REDIS_PREFIX` because `getKey()` writes both, otherwise nothing
        // matches when REDIS_PREFIX is non-empty (the previous bug).
        //
        // SCAN instead of KEYS so a large keyspace doesn't block the Redis
        // event loop for the duration of the wipe — Redis serves other
        // commands between iterations.
        const pattern = `${REDIS_PREFIX}${this.prefix}*`;
        const batch: string[] = [];
        for await (const key of this.client.scanIterator({
          MATCH: pattern,
          COUNT: 500,
        })) {
          // node-redis v4 yields one key at a time; v5 yields chunks. Both
          // are handled by flattening Array.isArray to support either.
          if (Array.isArray(key)) batch.push(...key);
          else batch.push(key);
          if (batch.length >= 1000) {
            await this.client.del(batch.splice(0, batch.length));
          }
        }
        if (batch.length > 0) {
          await this.client.del(batch);
        }
        return true;
      },
      false,
      {
        timeout: this.timeout,
        shouldProceed: () => this.client.isOpen,
        getContext: () => 'clearing Redis cache',
      }
    );
  }

  async getTTL(key: K): Promise<number> {
    const buffered = RedisCacheBackend.writes.get(this.getKey(key));
    if (buffered)
      return Math.max(0, Math.floor((buffered.expiresAt - Date.now()) / 1000));
    return withTimeout(
      async () => {
        const ttl = await this.client.ttl(this.getKey(key));
        return ttl > 0 ? ttl : 0;
      },
      0,
      {
        timeout: this.timeout,
        shouldProceed: () => this.client.isOpen,
        getContext: () => `getting TTL for key ${String(key)} from Redis`,
      }
    );
  }

  async waitUntilReady(): Promise<void> {
    while (!this.client.isOpen) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async flush(): Promise<void> {
    await RedisCacheBackend.flushPrefixes();
  }
}

// SQL cache implementation
export class SQLCacheBackend<K, V> implements CacheBackend<K, V> {
  private prefix: string;

  private static readonly writes = new WriteBuffer<string>(
    'sql',
    16_384,
    (batch) => SQLCacheBackend.drainWriteBuffer(batch)
  );
  private static flushInterval: NodeJS.Timeout | null = null;

  constructor(prefix: string = '', _: number) {
    this.prefix = prefix;
    SQLCacheBackend.startFlushInterval();
  }

  private get db(): DbDriver {
    return getDb();
  }

  private static startFlushInterval() {
    if (SQLCacheBackend.flushInterval !== null) return;
    SQLCacheBackend.flushInterval = setInterval(() => {
      void SQLCacheBackend.writes
        .flush()
        .then(() => SQLCacheBackend.checkSize())
        .catch((err) => logger.error({ err }, 'SQL cache size check failed'));
    }, FLUSH_INTERVAL);
    SQLCacheBackend.flushInterval.unref();
    setInterval(
      () => {
        void SQLCacheBackend.clearExpired().catch((err) =>
          logger.error({ err }, 'SQL cache expiry cleanup failed')
        );
      },
      60 * 60 * 1000
    ).unref();
  }

  private static sizeEstimate: { rows: number; at: number } | null = null;
  private static writesSinceCheck = 0;
  private static checking = false;
  private static trimming = false;
  // PostgreSQL retains every victim's row lock until the transaction ends.
  private static readonly PG_DELETE_LIMIT = 5000;
  private static readonly SIZE_RECHECK_MS = 30_000;

  static flushPrefixes(prefixes: string[]): Promise<void> {
    return this.writes.flush(prefixes);
  }

  private static async drainWriteBuffer(
    bufferToFlush: Map<string, BufferedWrite<string>>
  ): Promise<boolean> {
    const db = getDb();
    const start = Date.now();
    // Use the same lock order across replicas, independently of locale.
    const keys = [...bufferToFlush.keys()].sort();
    for (let i = 0; i < keys.length; i += SQL_BATCH_SIZE) {
      if (i > 0 && db.dialect === 'sqlite') {
        await new Promise((resolve) => setImmediate(resolve));
      }
      const chunk = keys.slice(i, i + SQL_BATCH_SIZE);
      const values: unknown[] = [];
      const placeholders: string[] = [];
      for (const key of chunk) {
        const item = bufferToFlush.get(key);
        if (!item || item.expiresAt <= Date.now()) continue;
        placeholders.push('(?, ?, ?)');
        values.push(key, item.value, item.expiresAt);
      }
      if (!placeholders.length) continue;

      await db.exec(
        `INSERT INTO cache (key, value, expires_at) VALUES ${placeholders.join(', ')}
           ON CONFLICT (key) DO UPDATE
             SET value = EXCLUDED.value,
                 expires_at = EXCLUDED.expires_at,
                 last_accessed = CURRENT_TIMESTAMP`,
        values
      );
      for (const key of chunk) bufferToFlush.delete(key);
      SQLCacheBackend.writesSinceCheck += placeholders.length;
    }
    logger.debug('Flushed SQL write buffer', {
      items: keys.length,
      timeTaken: getTimeTakenSincePoint(start),
    });
    return true;
  }

  /** Run the count and deletes on the same pinned connection as the lock. */
  private static async withEvictionLock(
    run: (db: DbDriver) => Promise<number>
  ): Promise<number | undefined> {
    const db = getDb();
    if (db.dialect === 'sqlite') return run(db);
    return db.tx(async (tx) => {
      const { locked } = await tx.one<{ locked: boolean }>(
        sql`SELECT pg_try_advisory_xact_lock(hashtext('aiostreams:cache-evict')) AS locked`
      );
      return locked ? run(tx) : undefined;
    });
  }

  private static async deleteBatches(
    db: DbDriver,
    expiredOnly: boolean,
    limit: number
  ): Promise<number> {
    const victims = expiredOnly
      ? sql`WHERE expires_at < ${Date.now()} ORDER BY expires_at`
      : sql`ORDER BY last_accessed, key`;
    const lock =
      db.dialect === 'postgres' ? sql`FOR UPDATE SKIP LOCKED` : sql``;
    let deleted = 0;
    while (deleted < limit) {
      const batch = Math.min(limit - deleted, 1000);
      const { rowCount } = await db.exec(
        sql`DELETE FROM cache WHERE key IN (
          SELECT key FROM cache ${victims} LIMIT ${batch} ${lock}
        )`
      );
      deleted += rowCount;
      if (rowCount < batch) break;
      if (db.dialect === 'sqlite')
        await new Promise((resolve) => setImmediate(resolve));
    }
    return deleted;
  }

  static async clearExpired(): Promise<number> {
    // A Postgres pass is one transaction; SQLite commits every batch, so it
    // takes one batch per pass to count only what was committed.
    const limit = getDb().dialect === 'sqlite' ? 1000 : this.PG_DELETE_LIMIT;
    let deleted = 0;
    try {
      for (;;) {
        // Release the lock between passes so other replicas can take a turn.
        const count = await this.withEvictionLock((db) =>
          this.deleteBatches(db, true, limit)
        );
        if (count === undefined) return deleted;
        deleted += count;
        if (count < limit) return deleted;
      }
    } catch (err) {
      if (!deleted) throw err;
      logger.error({ err, deleted }, 'SQL cache expiry cleanup stopped early');
      return deleted;
    }
  }

  // Upserts only bound growth from above, so evict by a recount, not by the
  // write count. Recount periodically too, to see other replicas' writes.
  private static async checkSize(): Promise<void> {
    const written = this.writesSinceCheck;
    if ((!written && !this.trimming) || this.checking) return;
    const cap = appConfig.resources.cache.sqlMaxSize;
    const known = this.sizeEstimate;
    if (
      !this.trimming &&
      known &&
      Date.now() - known.at < this.SIZE_RECHECK_MS &&
      (known.rows + written <= cap || written < cap * 0.15)
    )
      return;

    this.checking = true;
    try {
      let resume = false;
      const rows = await this.withEvictionLock(async (db) => {
        const count = await db.count(sql`SELECT COUNT(*) AS count FROM cache`);
        const target = Math.max(1, Math.floor(cap * 0.85));
        if (count <= (this.trimming ? target : cap)) return count;
        const limit =
          db.dialect === 'postgres'
            ? Math.min(count - target, this.PG_DELETE_LIMIT)
            : count - target;
        const expired = await this.deleteBatches(db, true, limit);
        const evicted = await this.deleteBatches(db, false, limit - expired);
        const remaining = count - expired - evicted;
        // Continue next tick unless locked rows kept this pass under its limit.
        resume = remaining > target && expired + evicted === limit;
        return remaining;
      });
      if (rows === undefined) return;
      this.trimming = resume;
      this.sizeEstimate = { rows, at: Date.now() };
      // Keep writes that arrived during the check, or retry skipped locks.
      if (rows <= cap) this.writesSinceCheck -= written;
    } finally {
      this.checking = false;
    }
  }

  private async touch(keys: string[]): Promise<void> {
    const db = this.db;
    const lock =
      db.dialect === 'postgres' ? sql`FOR UPDATE SKIP LOCKED` : sql``;
    keys.sort();
    for (let i = 0; i < keys.length; i += SQL_BATCH_SIZE) {
      const batch = keys.slice(i, i + SQL_BATCH_SIZE);
      await db.exec(sql`UPDATE cache SET last_accessed = CURRENT_TIMESTAMP WHERE key IN (
        SELECT key FROM cache WHERE key IN (${join(batch.map((key) => sql`${key}`))})
          AND last_accessed < ${db.intervalAgo(1, 'minutes')}
        ORDER BY key ${lock}
      )`);
    }
  }

  private getKey(key: K): string {
    return `${this.prefix}${String(key)}`;
  }

  async get(
    key: K,
    updateTTL: boolean | number = false
  ): Promise<V | undefined> {
    const sqlKey = this.getKey(key);

    try {
      if (typeof updateTTL === 'number' && updateTTL > 0) {
        if (!(await SQLCacheBackend.writes.flushKey(sqlKey))) return undefined;
      } else {
        const buffered = SQLCacheBackend.writes.get(sqlKey);
        if (buffered) return JSON.parse(buffered.value) as V;
      }
      const now = Date.now();
      const row = await this.db.maybeOne<{
        value: string;
        touch: boolean | number;
      }>(sql`SELECT value, last_accessed < ${this.db.intervalAgo(1, 'minutes')} AS touch
             FROM cache WHERE key = ${sqlKey} AND expires_at >= ${now}`);

      if (!row) return undefined;

      // The stored row carries no TTL, so only a supplied one can move this.
      if (typeof updateTTL === 'number' && updateTTL > 0) {
        await this.db.exec(
          sql`UPDATE cache
              SET expires_at = ${Math.round(now + updateTTL * 1000)},
                  last_accessed = CURRENT_TIMESTAMP
              WHERE key = ${sqlKey}`
        );
      } else if (row.touch) {
        await this.touch([sqlKey]);
      }

      return JSON.parse(row.value) as V;
    } catch (err) {
      logger.error(`Error getting key ${String(key)} from SQL cache: ${err}`);
      return undefined;
    }
  }

  async getMany(keys: K[]): Promise<(V | undefined)[]> {
    if (keys.length === 0) return [];
    const sqlKeys = keys.map((key) => this.getKey(key));
    const found = new Map<string, V>();
    try {
      const missing = sqlKeys.filter((key) => {
        const item = SQLCacheBackend.writes.get(key);
        if (!item) return true;
        found.set(key, JSON.parse(item.value) as V);
        return false;
      });
      if (!missing.length) return sqlKeys.map((key) => found.get(key));
      const touches: string[] = [];
      // Chunked to stay below the bind-parameter limit.
      for (let i = 0; i < missing.length; i += SQL_BATCH_SIZE) {
        const chunk = missing.slice(i, i + SQL_BATCH_SIZE);
        const rows = await this.db.query<{
          key: string;
          value: string;
          touch: boolean | number;
        }>(
          sql`SELECT key, value, last_accessed < ${this.db.intervalAgo(1, 'minutes')} AS touch
              FROM cache WHERE key IN (${join(chunk.map((key) => sql`${key}`))})
                AND expires_at >= ${Date.now()}`
        );
        for (const row of rows) {
          found.set(row.key, JSON.parse(row.value) as V);
          if (row.touch) touches.push(row.key);
        }
      }
      if (touches.length) await this.touch(touches);
    } catch (err) {
      logger.error(`Error getting ${keys.length} keys from SQL cache: ${err}`);
    }
    return sqlKeys.map((key) => found.get(key));
  }

  async set(
    key: K,
    value: V,
    ttl: number,
    forceWrite?: boolean
  ): Promise<void> {
    if (ttl === 0) return;

    const sqlKey = this.getKey(key);
    let json: string | undefined;
    try {
      json = JSON.stringify(value);
    } catch (err) {
      logger.warn(
        { err, cache: this.prefix },
        'cannot serialise SQL cache value'
      );
      return;
    }
    if (json === undefined) return;
    const bytes = payloadBytes(json);
    if (isOversized(bytes, this.prefix, String(key))) return;
    return SQLCacheBackend.writes.set(sqlKey, json, bytes, ttl, forceWrite);
  }

  async update(key: K, value: V): Promise<void> {
    const sqlKey = this.getKey(key);

    try {
      if (!(await SQLCacheBackend.writes.flushKey(sqlKey))) return;
      const row = await this.db.maybeOne<{ expires_at: number | string }>(
        sql`SELECT expires_at FROM cache WHERE key = ${sqlKey}`
      );
      if (!row) return;

      if (Date.now() > Number(row.expires_at)) {
        await this.db.exec(sql`DELETE FROM cache WHERE key = ${sqlKey}`);
        return;
      }

      await this.db.exec(
        sql`UPDATE cache
            SET value = ${JSON.stringify(value)},
                last_accessed = CURRENT_TIMESTAMP
            WHERE key = ${sqlKey}`
      );
    } catch (err) {
      logger.error(`Error updating key ${String(key)} in SQL cache: ${err}`);
    }
  }

  async delete(key: K): Promise<boolean> {
    const sqlKey = this.getKey(key);
    const wasBuffered = await SQLCacheBackend.writes.delete(sqlKey);

    try {
      const result = await this.db.exec(
        sql`DELETE FROM cache WHERE key = ${sqlKey}`
      );
      return wasBuffered || result.rowCount > 0;
    } catch (err) {
      logger.error(`Error deleting key ${String(key)} from SQL cache: ${err}`);
      return false;
    }
  }

  async clear(): Promise<void> {
    await SQLCacheBackend.writes.clear(this.prefix);
    try {
      if (this.prefix) {
        await this.db.exec(
          sql`DELETE FROM cache WHERE key LIKE ${`${this.prefix}%`}`
        );
      } else {
        await this.db.exec(sql`DELETE FROM cache`);
      }
    } catch (err) {
      logger.error(`Error clearing SQL cache: ${err}`);
    }
  }

  async getTTL(key: K): Promise<number> {
    const sqlKey = this.getKey(key);
    const now = Date.now();
    const buffered = SQLCacheBackend.writes.get(sqlKey);
    if (buffered)
      return Math.max(0, Math.floor((buffered.expiresAt - now) / 1000));

    try {
      const row = await this.db.maybeOne<{ expires_at: number | string }>(
        sql`SELECT expires_at FROM cache WHERE key = ${sqlKey}`
      );
      if (!row) return 0;
      return Math.max(0, Math.floor((Number(row.expires_at) - now) / 1000));
    } catch (err) {
      logger.error(
        `Error getting TTL for key ${String(key)} from SQL cache: ${err}`
      );
      return 0;
    }
  }

  async waitUntilReady(): Promise<void> {
    // getDb() throws if not initialised. Calling it here turns that
    // into an early failure for any caller that awaits readiness.
    getDb();
  }

  async flush(): Promise<void> {
    await SQLCacheBackend.writes.flush();
  }
}

class CacheItem<T> {
  constructor(
    public value: T,
    public lastAccessed: number,
    public createdAt: number,
    public ttl: number, // Time-To-Live in milliseconds
    public size = 1
  ) {}
}
