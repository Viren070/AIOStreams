import { promisify } from 'node:util';
import { zstdCompress, zstdDecompress } from 'node:zlib';
import { Cache } from '../../utils/cache.js';
import {
  createLogger,
  DistributedLock,
  requestLockType,
} from '../../utils/index.js';

const logger = createLogger('livetv');
const compress = promisify(zstdCompress);
const decompress = promisify(zstdDecompress);

/** How long a value the database also holds stays in memory unread. */
export const IDLE_SECONDS = 30 * 60;

/** JSON, compressed, as base64. */
export const pack = async (value: unknown) =>
  (await compress(Buffer.from(JSON.stringify(value)))).toString('base64');

export const unpack = async <T>(data: string) =>
  JSON.parse(
    (await decompress(Buffer.from(data, 'base64'))).toString('utf8')
  ) as T;

interface Held<V> {
  value: V;
  until: number;
  /** Whether the database holds it too. */
  stored: boolean;
}

const secondsTo = (time: number) => Math.floor((time - Date.now()) / 1000);

const ttlOf = ({ until, stored }: Held<unknown>) =>
  stored ? Math.min(secondsTo(until), IDLE_SECONDS) : secondsTo(until);

/**
 * Values in memory, backed by the database, which other replicas and restarts
 * read. Not Redis: values run to megabytes, and Redis holds them in memory.
 * The database keeps JSON as it is, so values go in compressed.
 */
export class TieredStore<V, S> {
  private readonly memory: Cache<string, Held<V>>;
  /** The value compressed, and when it expires, which saves the store a lookup. */
  private readonly shared: Cache<string, { until: number; data: string }>;
  private readonly revalidating = new Set<string>();
  private readonly loading = new Map<string, Promise<V>>();
  private readonly reading = new Map<
    string,
    Promise<[V, number] | undefined>
  >();
  private readonly encode: (value: V) => S;
  private readonly decode: (stored: S) => V;

  constructor(
    private readonly name: string,
    opts: {
      memoryBytes: () => number;
      sizeOf: (value: V) => number;
      encode: (value: V) => S;
      decode: (stored: S) => V;
    }
  ) {
    this.memory = Cache.getInstance<string, Held<V>>(
      name,
      opts.memoryBytes,
      'memory',
      { clone: false, sizeOf: (held: Held<V>) => opts.sizeOf(held.value) }
    );
    this.shared = Cache.getInstance<string, { until: number; data: string }>(
      `${name}-shared`,
      undefined,
      'sql'
    );
    this.encode = opts.encode;
    this.decode = opts.decode;
  }

  /** The value and its seconds left, read into memory from the shared store if need be. */
  peek(key: string): Promise<[V, number] | undefined> {
    let pending = this.reading.get(key);
    if (!pending) {
      pending = this.read(key).finally(() => this.reading.delete(key));
      this.reading.set(key, pending);
    }
    return pending;
  }

  private async read(key: string): Promise<[V, number] | undefined> {
    const held = await this.memory.get(key);
    if (held) {
      if (held.stored) await this.memory.get(key, ttlOf(held));
      return [held.value, secondsTo(held.until)];
    }
    const found = await this.shared.get(key).catch(() => undefined);
    const left = found ? secondsTo(found.until) : 0;
    if (!found || !(left > 0)) return undefined;
    let value: V;
    try {
      value = this.decode(await unpack<S>(found.data));
    } catch {
      // Written by another version, so fetched again as if missing.
      return undefined;
    }
    await this.hold(key, { value, until: found.until, stored: true });
    return [value, left];
  }

  private hold(key: string, held: Held<V>): Promise<void> {
    return this.memory.set(key, held, ttlOf(held));
  }

  /** Written through, as replicas waiting on {@link load} read it next. */
  async set(key: string, value: V, ttl: number): Promise<void> {
    const held = { value, until: Date.now() + ttl * 1000, stored: false };
    await this.hold(key, held);
    try {
      await this.shared.set(
        key,
        { until: held.until, data: await pack(this.encode(value)) },
        ttl,
        true
      );
      // The cache leaves out a value past its size limit.
      const stored = (await this.shared.getTTL(key)) > 0;
      if (stored) await this.hold(key, { ...held, stored });
    } catch (err) {
      logger.warn(
        { cache: this.name, err: err instanceof Error ? err.message : err },
        'live TV shared store write failed'
      );
    }
  }

  /** Kept in this replica only, as for a failure's marker. */
  async setLocal(key: string, value: V, ttl: number): Promise<void> {
    const until = Date.now() + ttl * 1000;
    await this.hold(key, { value, until, stored: false });
  }

  /**
   * Fetches into both tiers once across replicas: the others wait for the
   * lock and read what it stored, or fetch for themselves if it couldn't be.
   */
  load(
    key: string,
    fetch: () => Promise<{ value: V; ttl: number }>,
    lockMs: number
  ): Promise<V> {
    let pending = this.loading.get(key);
    if (!pending) {
      pending = (async () => {
        await DistributedLock.getInstance().withLock(
          `${this.name}:${key}`,
          async () => {
            const { value, ttl } = await fetch();
            await this.set(key, value, ttl);
            return true;
          },
          { timeout: lockMs, ttl: lockMs, type: requestLockType() }
        );
        // Not a read already under way, which may have missed what was stored.
        const stored = (await this.read(key))?.[0];
        if (stored !== undefined) return stored;
        const { value, ttl } = await fetch();
        await this.setLocal(key, value, ttl);
        return value;
      })().finally(() => this.loading.delete(key));
      this.loading.set(key, pending);
    }
    return pending;
  }

  /** The value, refreshed behind it once fewer than `staleTtl` seconds are left. */
  async getOrRevalidate(
    key: string,
    load: () => Promise<V>,
    refresh: () => Promise<void>,
    staleTtl: number
  ): Promise<V> {
    const found = await this.peek(key);
    if (!found) return load();
    const [value, left] = found;
    if (left < staleTtl && !this.revalidating.has(key)) {
      this.revalidating.add(key);
      void refresh()
        .catch(() => undefined)
        .finally(() => this.revalidating.delete(key));
    }
    return value;
  }
}

/** Successive differences, which compress to little where values climb steadily. */
export const deltas = (values: ArrayLike<number>) => {
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++)
    out[i] = values[i] - (i ? values[i - 1] : 0);
  return out;
};

export function sums<T extends Float64Array | Int32Array | Uint32Array>(
  values: number[],
  Type: { new (length: number): T }
): T {
  const out = new Type(values.length);
  for (let i = 0; i < values.length; i++)
    out[i] = values[i] + (i ? out[i - 1] : 0);
  return out;
}
