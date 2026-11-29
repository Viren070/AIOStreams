import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { createLogger } from '../logging/logger.js';

const logger = createLogger('disk-cache');

/**
 * Codecs + budgets for a {@link DiskBackedCache}. Value-generic: the caller
 * supplies (de)serialisers and a weigher so the same module can back hot binary
 * segment payloads today and torrent/NZB download managers later.
 */
export interface DiskBackedCacheOptions<V> {
  /** Namespace → subdirectory + index file name. Must be filesystem-safe. */
  name: string;
  /** Base directory; the cache lives under `${dir}/${name}/`. */
  dir: string;
  /** L1 (in-memory) byte budget. `0` disables the memory tier. */
  maxMemBytes: number;
  /** L2 (on-disk) byte budget. `0` disables the disk tier. */
  maxDiskBytes: number;
  serialize: (value: V) => Buffer;
  deserialize: (buf: Buffer) => V;
  /** Decoded byte weight of a value (drives both budgets). */
  sizeOf: (value: V) => number;
  /**
   * Optional zero-alloc serializer: write the full serialized form of `value`
   * into `dst` (≥ {@link serializedSize} bytes) and return the bytes written.
   * When provided (with {@link serializedSize}), disk writes serialize
   * synchronously in {@link DiskBackedCache.set} through a pooled, recycled
   * write-buffer ring, so a transient/pooled `value` body is captured before it
   * can be reused, with no per-write `Buffer.concat`. Falls back to
   * {@link serialize} when absent.
   */
  serializeInto?: (value: V, dst: Buffer) => number;
  /** Exact serialized byte length of `value`. Required iff {@link serializeInto} is set. */
  serializedSize?: (value: V) => number;
}

interface MemEntry<V> {
  value: V;
  size: number;
}

interface DiskEntry {
  size: number;
}

export interface DiskBackedCacheStats {
  memBytes: number;
  memCount: number;
  diskBytes: number;
  diskCount: number;
  hits: number;
  misses: number;
  /** Subset of hits that were served from the disk tier. */
  diskHits: number;
  hitRate: number;
  /** Persist attempts dropped because the background write queue was saturated. */
  droppedPersists: number;
  /** Persist attempts that failed on disk I/O. */
  failedPersists: number;
  /** Background writes currently in flight. */
  pendingWrites: number;
  /** Approximate bytes held by in-flight background writes. */
  pendingWriteBytes: number;
}

/**
 * A pooled disk-read result (see {@link DiskBackedCache.getAsyncPooled}).
 * `value` may alias recycled memory: copy out everything you need (including
 * any sub-view the codec produced, e.g. a segment body) before calling
 * {@link release}, which returns the read buffer to the pool. Release is
 * idempotent. Values promoted from L1 are already owned and release is a
 * no-op.
 */
export interface PooledRead<V> {
  readonly value: V;
  release(): void;
}

/** Release handle for values that don't borrow pooled memory (L1 / owned). */
const NOOP_RELEASE = (): void => {};

/**
 * Live registry of all {@link DiskBackedCache} instances so the dashboard can
 * surface them alongside the Redis/SQL/memory caches. Instances register on
 * construction and unregister on {@link DiskBackedCache.close}.
 */
const diskCacheRegistry = new Set<DiskBackedCache<unknown>>();

/** Snapshot every live disk-backed cache for the dashboard cache page. */
export function describeDiskCaches(): {
  name: string;
  maxMemBytes: number;
  maxDiskBytes: number;
  stats: DiskBackedCacheStats;
}[] {
  return [...diskCacheRegistry].map((c) => ({
    name: c.name,
    maxMemBytes: c.maxMemBytes,
    maxDiskBytes: c.maxDiskBytes,
    stats: c.stats(),
  }));
}

/** Clear one registered disk cache by name. Returns false if not found. */
export async function clearDiskCacheByName(name: string): Promise<boolean> {
  const cache = [...diskCacheRegistry].find((c) => c.name === name);
  if (!cache) return false;
  await cache.clear();
  return true;
}

/**
 * Drain in-flight writes and persist every registered disk cache's index.
 */
export async function flushAllDiskCaches(): Promise<void> {
  await Promise.allSettled([...diskCacheRegistry].map((c) => c.flush()));
}

/**
 * Two-tier, byte-bounded, restart-surviving cache: a hot in-memory LRU (L1) in
 * front of an on-disk LRU overflow (L2). One file per key under a namespaced
 * directory, plus a persisted index so the disk budget + LRU survive restarts.
 *
 * Modelled on StremThru's `internal/cache/disk_backed.go` but value-generic via
 * injected codecs. Deliberately independent of the Redis/SQL {@link Cache}: the
 * semantics differ (sync hot-path `get`, byte-bounded eviction, binary values).
 *
 * Writes are write-through but non-blocking: `set` updates L1 synchronously and
 * persists to disk in the background, so the hot path never awaits disk I/O.
 */
export class DiskBackedCache<V> {
  private mem = new Map<string, MemEntry<V>>();
  private memBytes = 0;
  /** L2 index, insertion-order = LRU order (re-inserted on access). */
  private disk = new Map<string, DiskEntry>();
  private diskBytes = 0;

  private hits = 0;
  private misses = 0;
  private diskHits = 0;
  /** Persist attempts dropped because the write queue was saturated. */
  private droppedPersists = 0;
  /** Persist attempts that failed on disk I/O. */
  private failedPersists = 0;

  private readonly dir: string;
  private readonly indexPath: string;
  private readonly opts: DiskBackedCacheOptions<V>;

  /** In-flight disk writes keyed by file key, so reads can await consistency. */
  private pendingWrites = new Map<string, Promise<void>>();
  /** Approximate bytes held by in-flight disk writes (serialized payloads). */
  private pendingWriteBytes = 0;
  /** Evictions queued while a write for the same file was in flight (see {@link dropDisk}). */
  private pendingDeletes = new Set<string>();
  /** Epoch ms of the oldest in-flight write (queue-age signal); 0 when idle. */
  private pendingOldestAt = 0;
  /** Rate limit for the write-queue saturation warning. */
  private lastQueueStallWarnAt = 0;
  /** Serialises index persistence. */
  private indexFlush: Promise<void> = Promise.resolve();
  private indexDirty = false;
  /** Pending debounced index-persist timer (see {@link scheduleIndexFlush}). */
  private flushTimer?: NodeJS.Timeout;
  private ready: Promise<void>;
  private closed = false;

  constructor(opts: DiskBackedCacheOptions<V>) {
    this.opts = opts;
    this.dir = path.join(opts.dir, opts.name);
    this.indexPath = path.join(opts.dir, `${opts.name}.index.json`);
    this.ready = this.load();
    diskCacheRegistry.add(this as DiskBackedCache<unknown>);
  }

  /** Namespace of this cache (drives the on-disk subdirectory + index file). */
  get name(): string {
    return this.opts.name;
  }

  /** L1 (memory) byte budget. */
  get maxMemBytes(): number {
    return this.opts.maxMemBytes;
  }

  /** L2 (disk) byte budget. */
  get maxDiskBytes(): number {
    return this.opts.maxDiskBytes;
  }

  /** Resolves once the on-disk index has been loaded + reconciled. */
  whenReady(): Promise<void> {
    return this.ready;
  }

  private diskEnabled(): boolean {
    return this.opts.maxDiskBytes > 0;
  }

  private fileKey(key: string): string {
    return createHash('sha1').update(key).digest('hex');
  }

  private filePath(fileKey: string): string {
    return path.join(this.dir, fileKey);
  }

  /** Load the persisted index, then reconcile index ↔ files (drop orphans). */
  private async load(): Promise<void> {
    if (!this.diskEnabled()) return;
    try {
      await fs.mkdir(this.dir, { recursive: true });
      let entries: Array<[string, DiskEntry]> = [];
      try {
        const raw = await fs.readFile(this.indexPath, 'utf8');
        const parsed = JSON.parse(raw) as Record<string, DiskEntry>;
        entries = Object.entries(parsed);
      } catch {
        // No index yet — first run or it was removed.
      }
      // Index → drop entries whose file is missing.
      const present = new Set(await fs.readdir(this.dir).catch(() => []));
      for (const [fileKey, entry] of entries) {
        if (present.has(fileKey) && typeof entry?.size === 'number') {
          this.disk.set(fileKey, entry);
          this.diskBytes += entry.size;
        }
      }
      // Files → delete any not referenced by the index (StremThru cleanOrphaned).
      for (const fileKey of present) {
        if (!this.disk.has(fileKey)) {
          await fs.rm(this.filePath(fileKey), { force: true }).catch(() => {});
        }
      }
      // The index may have shrunk; trim to budget.
      this.evictDisk();
      logger.debug(
        {
          name: this.opts.name,
          diskCount: this.disk.size,
          diskBytes: this.diskBytes,
        },
        'disk cache loaded'
      );
    } catch (err) {
      logger.warn(
        { name: this.opts.name, err: (err as Error).message },
        'disk cache load failed; continuing memory-only'
      );
    }
  }

  /** Sync L1 lookup for the hot path. Does NOT count a miss (disk may hold it). */
  get(key: string): V | undefined {
    const entry = this.mem.get(key);
    if (!entry) return undefined;
    this.hits++;
    // Refresh LRU recency.
    this.mem.delete(key);
    this.mem.set(key, entry);
    return entry.value;
  }

  /** L1 peek without touching hit/miss counters. */
  private peek(key: string): V | undefined {
    const entry = this.mem.get(key);
    if (!entry) return undefined;
    this.mem.delete(key);
    this.mem.set(key, entry);
    return entry.value;
  }

  /**
   * Refresh disk LRU recency only. The entry keeps the weight {@link set}
   * indexed it at, so `diskBytes` stays consistent with what eviction will
   * subtract: replacing the weight with the serialized file length (body plus
   * header/metadata) drifts the budget low on every touched entry, letting
   * the disk tier overshoot `maxDiskBytes` by the metadata bytes.
   */
  private touchDisk(fileKey: string): void {
    const entry = this.disk.get(fileKey);
    if (!entry) return;
    this.disk.delete(fileKey);
    this.disk.set(fileKey, entry);
  }

  /** L1 → L2 lookup; promotes disk hits back into memory. */
  async getAsync(key: string): Promise<V | undefined> {
    const hot = this.peek(key);
    if (hot !== undefined) {
      this.hits++;
      return hot;
    }
    if (!this.diskEnabled()) {
      this.misses++;
      return undefined;
    }
    await this.ready.catch(() => {});
    const fileKey = this.fileKey(key);
    if (!this.disk.has(fileKey)) {
      this.misses++;
      return undefined;
    }
    // Ensure any in-flight write for this key has settled before reading.
    const pending = this.pendingWrites.get(fileKey);
    if (pending) await pending.catch(() => {});
    try {
      const buf = await fs.readFile(this.filePath(fileKey));
      const value = this.opts.deserialize(buf);
      this.hits++;
      this.diskHits++;
      // Refresh disk recency + promote to L1.
      this.touchDisk(fileKey);
      this.addToMem(key, value, this.opts.sizeOf(value));
      return value;
    } catch (err) {
      // File vanished or is corrupt — drop the index entry.
      logger.debug(
        { name: this.opts.name, key, err: (err as Error)?.message },
        'disk cache entry unreadable; dropped'
      );
      this.dropDisk(fileKey);
      this.misses++;
      return undefined;
    }
  }

  /**
   * Pooled variant of {@link getAsync} for hot paths that consume the value
   * synchronously and copy it out: the read lands in a recycled buffer, so a
   * stream of disk hits does not allocate a fresh full-value buffer per read
   * (whose freed-but-allocator-held pages then grow RSS at the serve rate —
   * the issue #1946 leak).
   *
   * Contract: `value` (and any sub-view the codec produced) is only valid
   * until {@link PooledRead.release}; copy out first, release in a `finally`.
   * L1 hits are already owned and release is a no-op. Pooled results are not
   * promoted to L1 (they alias recycled memory); oversized entries fall back
   * to an owned read.
   */
  async getAsyncPooled(key: string): Promise<PooledRead<V> | undefined> {
    const hot = this.peek(key);
    if (hot !== undefined) {
      this.hits++;
      return { value: hot, release: NOOP_RELEASE };
    }
    if (!this.diskEnabled()) {
      this.misses++;
      return undefined;
    }
    await this.ready.catch(() => {});
    const fileKey = this.fileKey(key);
    if (!this.disk.has(fileKey)) {
      this.misses++;
      return undefined;
    }
    // Ensure any in-flight write for this key has settled before reading.
    const pending = this.pendingWrites.get(fileKey);
    if (pending) await pending.catch(() => {});
    let slot: Buffer | undefined;
    try {
      const path = this.filePath(fileKey);
      const handle = await fs.open(path, 'r');
      try {
        const need = (await handle.stat()).size;
        if (need > DiskBackedCache.MAX_POOLED_READ_BYTES) {
          // Oversized entry: read the classic way into an owned buffer.
          const buf = await fs.readFile(path);
          const value = this.opts.deserialize(buf);
          this.hits++;
          this.diskHits++;
          this.touchDisk(fileKey);
          this.addToMem(key, value, this.opts.sizeOf(value));
          return { value, release: NOOP_RELEASE };
        }
        slot = this.acquireReadBuf(need);
        let filled = 0;
        while (filled < need) {
          const { bytesRead } = await handle.read(
            slot,
            filled,
            need - filled,
            filled
          );
          if (bytesRead <= 0) break;
          filled += bytesRead;
        }
        if (filled !== need) {
          throw new Error(`short read: ${filled} of ${need} bytes`);
        }
        const value = this.opts.deserialize(slot.subarray(0, filled));
        this.hits++;
        this.diskHits++;
        this.touchDisk(fileKey);
        // No L1 promotion here: `value` (and codec sub-views) alias pooled
        // memory that is recycled on release, so retaining it in L1 would
        // hand later readers corrupted bytes. The pooled path is for callers
        // that copy out synchronously; the classic {@link getAsync} promotes.
        const pooled = slot;
        slot = undefined;
        let released = false;
        return {
          value,
          release: (): void => {
            if (released) return;
            released = true;
            this.releaseReadBuf(pooled);
          },
        };
      } finally {
        await handle.close().catch(() => {});
      }
    } catch (err) {
      if (slot) this.releaseReadBuf(slot);
      // File vanished or is corrupt — drop the index entry.
      logger.debug(
        { name: this.opts.name, key, err: (err as Error)?.message },
        'disk cache entry unreadable; dropped'
      );
      this.dropDisk(fileKey);
      this.misses++;
      return undefined;
    }
  }

  /**
   * Insert into L1 and (unless `skipDisk`) write-through to the disk tier in
   * the background. `skipDisk` is for transient payloads (e.g. import-probe
   * article bodies) that benefit from the hot L1 but would only churn the disk.
   * `skipMem` is for values whose backing memory the caller recycles: the
   * disk serialize copies them out synchronously, but the mem tier must not
   * retain the view.
   */
  set(
    key: string,
    value: V,
    opts?: { skipDisk?: boolean; skipMem?: boolean }
  ): void {
    if (this.closed) return;
    const size = this.opts.sizeOf(value);
    if (size <= 0) return;
    const fitsMem = this.opts.maxMemBytes > 0 && size <= this.opts.maxMemBytes;
    const fitsDisk = this.diskEnabled() && size <= this.opts.maxDiskBytes;
    if (!fitsMem && !fitsDisk) return; // larger than every budget

    if (fitsMem && !opts?.skipMem) this.addToMem(key, value, size);
    if (fitsDisk && !opts?.skipDisk) this.persistToDisk(key, value, size);
  }

  private addToMem(key: string, value: V, size: number): void {
    if (this.opts.maxMemBytes <= 0) return;
    const existing = this.mem.get(key);
    if (existing) {
      this.memBytes -= existing.size;
      this.mem.delete(key);
    }
    this.mem.set(key, { value, size });
    this.memBytes += size;
    while (this.memBytes > this.opts.maxMemBytes && this.mem.size > 0) {
      const oldest = this.mem.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      const e = this.mem.get(oldest);
      this.mem.delete(oldest);
      if (e) this.memBytes -= e.size;
    }
  }

  /**
   * Backpressure caps for the background write queue. When a burst of inserts
   * outruns the disk, further persists are *dropped* (the disk tier is
   * best-effort) instead of queueing serialized payloads without bound — an
   * import-sized burst previously held hundreds of MB in `pendingWrites`.
   */
  private static readonly MAX_PENDING_WRITES = 64;
  private static readonly MAX_PENDING_WRITE_BYTES = 128 * 1024 * 1024;

  /**
   * Byte cap for the recycled write-buffer ring: the slot count alone lets
   * large payloads retain unbounded pooled memory (64 × an 8 MB value would
   * bank half a GB).
   */
  private static readonly MAX_WRITE_POOL_BYTES = 32 * 1024 * 1024;

  /**
   * Recycled write-buffer ring for the zero-alloc serialize path. Bounded by
   * slot count and bytes; a slot returns to the pool once its `fs.writeFile`
   * settles.
   */
  private writePool: Buffer[] = [];
  private writePoolBytes = 0;

  private acquireWriteBuf(size: number): Buffer {
    const slot = this.writePool.pop();
    if (slot) {
      this.writePoolBytes -= slot.length;
      if (slot.length >= size) return slot;
    }
    // 64 KiB granularity: payloads that vary by a few bytes share one size.
    return Buffer.allocUnsafe(
      Math.ceil(Math.max(size, 1 << 20) / 65536) * 65536
    );
  }

  private releaseWriteBuf(buf: Buffer): void {
    if (
      this.writePool.length < DiskBackedCache.MAX_PENDING_WRITES &&
      this.writePoolBytes + buf.length <= DiskBackedCache.MAX_WRITE_POOL_BYTES
    ) {
      this.writePool.push(buf);
      this.writePoolBytes += buf.length;
    }
  }

  /**
   * Recycled read-buffer pool for the {@link DiskBackedCache.getAsyncPooled}
   * hot path. Without it, every disk hit allocates a fresh full-value buffer
   * that is copied out and discarded within milliseconds; at segment-serve
   * rates that churn dominates RSS growth, because allocator-held freed pages
   * (mimalloc is preloaded in several distributions) are not returned to the
   * OS — see issue #1946.
   */
  private static readonly MAX_READ_POOL_SLOTS = 8;
  private static readonly MAX_READ_POOL_BYTES = 16 * 1024 * 1024;
  /** Reads larger than this bypass the pool and use a fresh owned buffer. */
  private static readonly MAX_POOLED_READ_BYTES = 8 * 1024 * 1024;

  private readPool: Buffer[] = [];
  private readPoolBytes = 0;

  private acquireReadBuf(size: number): Buffer {
    const slot = this.readPool.pop();
    if (slot) {
      this.readPoolBytes -= slot.length;
      if (slot.length >= size) return slot;
    }
    return Buffer.allocUnsafe(
      Math.ceil(Math.max(size, 1 << 20) / 65536) * 65536
    );
  }

  private releaseReadBuf(buf: Buffer): void {
    if (
      this.readPool.length < DiskBackedCache.MAX_READ_POOL_SLOTS &&
      this.readPoolBytes + buf.length <= DiskBackedCache.MAX_READ_POOL_BYTES
    ) {
      this.readPool.push(buf);
      this.readPoolBytes += buf.length;
    }
  }

  /** Update the disk index synchronously; write the file in the background. */
  private persistToDisk(key: string, value: V, size: number): void {
    if (
      this.pendingWrites.size >= DiskBackedCache.MAX_PENDING_WRITES ||
      this.pendingWriteBytes >= DiskBackedCache.MAX_PENDING_WRITE_BYTES
    ) {
      this.droppedPersists++;
      // A saturated queue that never drains silently disables the disk tier
      // for the rest of the engine's life — make that visible, with the queue
      // age, instead of dropping persists forever without a trace.
      if (Date.now() - this.lastQueueStallWarnAt > 60_000) {
        this.lastQueueStallWarnAt = Date.now();
        logger.warn(
          {
            name: this.opts.name,
            pendingWrites: this.pendingWrites.size,
            pendingWriteBytes: this.pendingWriteBytes,
            pendingOldestMs: this.pendingOldestAt
              ? Date.now() - this.pendingOldestAt
              : 0,
            droppedPersists: this.droppedPersists,
          },
          'disk cache persist queue saturated; dropping persists until it drains'
        );
      }
      return;
    }
    const fileKey = this.fileKey(key);
    const existing = this.disk.get(fileKey);
    if (existing) {
      this.diskBytes -= existing.size;
      this.disk.delete(fileKey);
    }
    this.disk.set(fileKey, { size });
    this.diskBytes += size;
    this.indexDirty = true;
    this.evictDisk();
    this.scheduleIndexFlush();

    // Zero-alloc path: serialize SYNCHRONOUSLY into a pooled slot (capturing a
    // transient/pooled `value` body before it can be reused), then write the
    // slot's bytes and recycle it. Falls back to the allocating `serialize` when
    // the codec doesn't provide the into-form.
    const into = this.opts.serializeInto;
    const sizer = this.opts.serializedSize;
    let slot: Buffer | undefined;
    let payload: Buffer;
    if (into && sizer) {
      slot = this.acquireWriteBuf(sizer(value));
      payload = slot.subarray(0, into(value, slot));
    } else {
      payload = this.opts.serialize(value);
    }

    let write: Promise<void>;
    this.pendingWriteBytes += size;
    const run = async (): Promise<void> => {
      try {
        await fs.writeFile(this.filePath(fileKey), payload);
      } catch (err) {
        this.failedPersists++;
        // Roll back the index entry on write failure.
        this.dropDisk(fileKey);
        logger.debug(
          { name: this.opts.name, err: (err as Error).message },
          'disk cache write failed'
        );
      } finally {
        if (slot) this.releaseWriteBuf(slot);
        this.pendingWriteBytes -= size;
        if (this.pendingWrites.get(fileKey) === write) {
          this.pendingWrites.delete(fileKey);
        }
        // A deferred eviction (queued by dropDisk while a write for this key
        // was in flight) resolves here, once this write has settled:
        //  - a newer persist has re-indexed the file → the eviction is moot,
        //    drop the marker (the file must stay for the new entry);
        //  - another write for this key is still in flight → leave the marker
        //    for it: an evict → re-persist → re-evict interleaving would
        //    otherwise strand the marker on an earlier write and orphan the
        //    file until a restart;
        //  - this was the last write and the entry is still evicted → unlink.
        // Our own map entry was removed above, so "no writes in flight" is
        // accurate at this point.
        if (this.pendingDeletes.has(fileKey)) {
          if (this.disk.has(fileKey)) {
            this.pendingDeletes.delete(fileKey);
          } else if (!this.pendingWrites.has(fileKey)) {
            this.pendingDeletes.delete(fileKey);
            fs.rm(this.filePath(fileKey), { force: true }).catch(() => {});
          }
        }
        if (this.pendingWrites.size === 0) this.pendingOldestAt = 0;
      }
    };
    const wasEmpty = this.pendingWrites.size === 0;
    write = run();
    this.pendingWrites.set(fileKey, write);
    if (wasEmpty) this.pendingOldestAt = Date.now();
  }

  /** Evict least-recently-used disk entries until within budget. */
  private evictDisk(): void {
    while (this.diskBytes > this.opts.maxDiskBytes && this.disk.size > 0) {
      const oldest = this.disk.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.dropDisk(oldest);
    }
  }

  private dropDisk(fileKey: string): void {
    const entry = this.disk.get(fileKey);
    if (!entry) return;
    this.disk.delete(fileKey);
    this.diskBytes -= entry.size;
    this.indexDirty = true;
    this.scheduleIndexFlush();
    if (this.pendingWrites.has(fileKey)) {
      // A write for this file is still in flight: unlinking now would let the
      // write recreate the file after the unlink, leaving an unreferenced
      // orphan that only a restart cleans up. Defer the unlink to the write's
      // completion (its finally re-checks whether a newer persist has since
      // taken over the key and re-indexed the file).
      this.pendingDeletes.add(fileKey);
      return;
    }
    fs.rm(this.filePath(fileKey), { force: true }).catch(() => {});
  }

  stats(): DiskBackedCacheStats {
    const total = this.hits + this.misses;
    return {
      memBytes: this.memBytes,
      memCount: this.mem.size,
      diskBytes: this.diskBytes,
      diskCount: this.disk.size,
      hits: this.hits,
      misses: this.misses,
      diskHits: this.diskHits,
      hitRate: total > 0 ? this.hits / total : 0,
      droppedPersists: this.droppedPersists,
      failedPersists: this.failedPersists,
      pendingWrites: this.pendingWrites.size,
      pendingWriteBytes: this.pendingWriteBytes,
    };
  }

  async delete(key: string): Promise<boolean> {
    let removed = false;
    const memEntry = this.mem.get(key);
    if (memEntry) {
      this.mem.delete(key);
      this.memBytes -= memEntry.size;
      removed = true;
    }
    const fileKey = this.fileKey(key);
    if (this.disk.has(fileKey)) {
      this.dropDisk(fileKey);
      removed = true;
    }
    return removed;
  }

  async clear(): Promise<void> {
    this.mem.clear();
    this.memBytes = 0;
    this.disk.clear();
    this.diskBytes = 0;
    this.indexDirty = true;
    this.pendingDeletes.clear();
    this.writePool = [];
    this.writePoolBytes = 0;
    this.readPool = [];
    this.readPoolBytes = 0;
    if (this.diskEnabled()) {
      await fs.rm(this.dir, { recursive: true, force: true }).catch(() => {});
      await fs.mkdir(this.dir, { recursive: true }).catch(() => {});
      await fs.rm(this.indexPath, { force: true }).catch(() => {});
    }
  }

  /** Adjust budgets (e.g. after a settings change) and evict to fit. */
  resize(maxMemBytes: number, maxDiskBytes?: number): void {
    this.opts.maxMemBytes = maxMemBytes;
    if (maxDiskBytes !== undefined) this.opts.maxDiskBytes = maxDiskBytes;
    while (this.memBytes > this.opts.maxMemBytes && this.mem.size > 0) {
      const oldest = this.mem.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      const e = this.mem.get(oldest);
      this.mem.delete(oldest);
      if (e) this.memBytes -= e.size;
    }
    this.evictDisk();
  }

  /**
   * Debounce window for the self-scheduled index persist.
   */
  private static readonly INDEX_FLUSH_DEBOUNCE_MS = 5_000;

  /**
   * Ensure a dirty index is persisted soon, coalescing a burst of writes into a
   * single flush. Unref'd so the timer never keeps the process alive.
   */
  private scheduleIndexFlush(): void {
    if (this.flushTimer || this.closed || !this.diskEnabled()) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined;
      void this.flushIndex();
    }, DiskBackedCache.INDEX_FLUSH_DEBOUNCE_MS);
    this.flushTimer.unref?.();
  }

  /** Persist the disk index. Coalesces concurrent callers. */
  async flushIndex(): Promise<void> {
    if (!this.diskEnabled() || !this.indexDirty) return;
    this.indexFlush = this.indexFlush.then(async () => {
      if (!this.indexDirty) return;
      this.indexDirty = false;
      const snapshot: Record<string, DiskEntry> = {};
      for (const [k, v] of this.disk) snapshot[k] = v;
      try {
        await fs.writeFile(this.indexPath, JSON.stringify(snapshot));
      } catch (err) {
        this.indexDirty = true;
        logger.debug(
          { name: this.opts.name, err: (err as Error).message },
          'disk cache index flush failed'
        );
      }
    });
    return this.indexFlush;
  }

  /**
   * Drain in-flight writes and persist the index, without closing the cache.
   */
  async flush(): Promise<void> {
    await this.ready.catch(() => {});
    await Promise.allSettled([...this.pendingWrites.values()]);
    await this.flushIndex();
  }

  /** Drain in-flight writes, persist the index, and stop accepting writes. */
  async close(): Promise<void> {
    this.closed = true;
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
    }
    diskCacheRegistry.delete(this as DiskBackedCache<unknown>);
    await this.flush();
  }
}
