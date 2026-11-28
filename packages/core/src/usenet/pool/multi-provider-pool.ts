import { SegmentCache } from './segment-cache.js';
import { PrioritySemaphore } from './priority-semaphore.js';
import { StatsAccumulator } from '../stats/accumulator.js';
import {
  SegmentArena,
  SharedSegment,
  ArenaLease,
  ownedShared,
} from './segment-arena.js';
import {
  SegmentFetcher,
  SegmentHeadData,
  StatDetail,
  LocalSegmentFetcher,
  awaitAbortable,
} from '../nntp/segment-fetcher.js';
import {
  ArticleNotFoundError,
  NntpError,
  definitiveLossKind,
} from '../nntp/errors.js';
import { YencDecodeError } from './yenc.js';
import { SlotBank } from './slot-bank.js';
import type { HoleKind } from '../holes.js';
import {
  CommandPriority,
  EngineOptions,
  NzbSegmentRef,
  PoolInfo,
  ProviderConfig,
  SegmentData,
} from '../types.js';

export type { SegmentHeadData } from '../nntp/segment-fetcher.js';
export type { SharedSegment } from './segment-arena.js';

/** One registered waiter of a shared single-flight fetch. */
interface SharedWaiter {
  deliver(h: SharedSegment): void;
  fail(err: unknown): void;
}

/** A shared fetch in flight; aborting waiters deregister themselves. */
interface SharedFlight {
  waiters: Set<SharedWaiter>;
  /**
   * Aborted when the last waiter deregisters: cancels a still-queued
   * semaphore acquire; a granted (on-the-wire) fetch always completes and
   * warms the cache.
   */
  ctl: AbortController;
}

/**
 * TTL for the negative-miss cache
 */
const MISS_TTL_MS = 60_000;
/** Max distinct missing message-ids remembered (insertion-order eviction). */
const MISS_CACHE_MAX = 16_384;

/**
 * Coordinates segment fetches: owns the segment cache, single-flight de-dupe and
 * the global (prioritised) download budget, and delegates the actual
 * connection-owning work (provider failover + yEnc decode) to a
 * {@link SegmentFetcher} (the in-process {@link LocalSegmentFetcher}).
 */
export class MultiProviderPool {
  private fetcher: SegmentFetcher;
  private globalDownloads: PrioritySemaphore;
  /** Single-flight coordinator for shared (arena-backed) segment fetches. */
  private sharedInflight = new Map<string, SharedFlight>();
  /**
   * Single-flight for head-only probe fetches. Fill/repost NZBs list the SAME
   * articles under multiple `<file>` entries, and head fetches don't populate
   * the segment cache; without this, every duplicate probe re-downloads the
   * article.
   */
  private inflightHeads = new Map<string, Promise<SegmentHeadData>>();
  /**
   * Budget permits whose transfer has actually started on a connection.
   */
  private onWireCount = 0;
  /**
   * Sized to one stream's pool (the direct path's cap at 1 MiB per slot) so
   * a seek hands every slot to its successor.
   */
  readonly slotBank: SlotBank;

  /**
   * Negative cache of definitive all-providers verdicts
   */
  private missCache = new Map<string, { exp: number; kind: HoleKind }>();

  /** The pinned decoded-body tier (owned by the segment cache). */
  private get arena(): SegmentArena {
    return this.cache.arena;
  }

  /** Tracks one permit-holding fetch's transition onto the wire. */
  private wireTracker(): { start: () => void; end: () => void } {
    let onWire = false;
    return {
      // Failover may invoke `run` once per candidate; count the fetch once.
      start: () => {
        if (onWire) return;
        onWire = true;
        this.onWireCount++;
      },
      end: () => {
        if (!onWire) return;
        onWire = false;
        this.onWireCount--;
      },
    };
  }

  /** The non-expired cached verdict for `messageId`, if any. */
  private cachedMiss(messageId: string): HoleKind | undefined {
    const hit = this.missCache.get(messageId);
    if (hit === undefined) return undefined;
    if (hit.exp <= Date.now()) {
      this.missCache.delete(messageId);
      return undefined;
    }
    return hit.kind;
  }

  /** Record `messageId` as unservable by every provider (bounded, TTL'd). */
  private recordMiss(messageId: string, kind: HoleKind): void {
    if (
      this.missCache.size >= MISS_CACHE_MAX &&
      !this.missCache.has(messageId)
    ) {
      const oldest = this.missCache.keys().next().value;
      if (oldest !== undefined) this.missCache.delete(oldest);
    }
    this.missCache.set(messageId, { exp: Date.now() + MISS_TTL_MS, kind });
  }

  /** A fresh definitive error replaying a cached verdict. */
  private cachedMissError(messageId: string, kind: HoleKind): Error {
    return kind === 'undecodable'
      ? new YencDecodeError(
          undefined,
          `article undecodable on all providers (cached): ${messageId}`,
          { terminal: true }
        )
      : new ArticleNotFoundError(
          `article not found on any provider (cached): ${messageId}`,
          { messageId, allProviders: true }
        );
  }

  constructor(
    providers: ProviderConfig[],
    opts: EngineOptions,
    private cache: SegmentCache,
    stats: StatsAccumulator
  ) {
    // The fetcher owns the connection pools + failover + decode; the engine's
    // StatsAccumulator is its (in-process) stats sink.
    this.fetcher = new LocalSegmentFetcher(providers, opts, stats);
    this.slotBank = new SlotBank((3 * opts.prefetchSegments + 16) * (1 << 20));

    // The global download budget is a HARD ceiling on concurrent in-flight
    // BODY/ARTICLE downloads. It is auto-sized (in buildUsenetEngineOptions) to
    // Σ maxConnections × depth so the default never throttles pipelining; an
    // explicit `maxConcurrentDownloads` lower than that is honoured as a real
    // cap (the per-provider connection pools still bound sockets per account).
    // The per-stream priority reservation rides on this semaphore.
    this.globalDownloads = new PrioritySemaphore(
      Math.max(1, opts.maxConcurrentDownloads),
      opts.streamingPriority
    );
  }

  /**
   * Fetch + decode one segment, trying providers in priority/availability order
   * with per-segment 430 failover and backup escalation. Throws
   * `ArticleNotFoundError` when every provider reports the article missing, or
   * the last transient `NntpError` when all attempts failed transiently.
   *
   * Thin wrapper over {@link fetchSegmentShared}: the returned body is always
   * owned, so callers may retain it freely.
   */
  async fetchSegment(
    segment: NzbSegmentRef,
    nzbHash: string,
    signal: AbortSignal | undefined,
    priority: CommandPriority = CommandPriority.High
  ): Promise<SegmentData> {
    const h = await this.fetchSegmentShared(segment, nzbHash, signal, priority);
    try {
      return h.owned ? h.data : { ...h.data, body: Buffer.from(h.data.body) };
    } finally {
      h.release();
    }
  }

  /**
   * Fetch + decode one segment as a pinned view into the shared segment arena
   * ({@link SegmentArena} documents the pin/release contract). Single-flighted:
   * concurrent callers of the same message-id share one fetch, each receiving
   * its own pin.
   */
  fetchSegmentShared(
    segment: NzbSegmentRef,
    nzbHash: string,
    signal: AbortSignal | undefined,
    priority: CommandPriority = CommandPriority.High
  ): Promise<SharedSegment> {
    const id = segment.messageId;
    const hit = this.arena.acquire(id);
    if (hit) return Promise.resolve(hit);
    if (signal?.aborted) {
      return Promise.reject(new NntpError('connection', 'aborted'));
    }
    const cached = this.cachedMiss(id);
    if (cached !== undefined) {
      return Promise.reject(this.cachedMissError(id, cached));
    }

    let flight = this.sharedInflight.get(id);
    const isNew = !flight;
    if (!flight) {
      flight = { waiters: new Set(), ctl: new AbortController() };
      this.sharedInflight.set(id, flight);
    }
    const joined = flight;
    const p = new Promise<SharedSegment>((resolve, reject) => {
      // An aborting waiter deregisters itself before delivery, so pins are
      // granted only to waiters that will consume them. While any waiter
      // remains the fetch runs without its signal, so one abandoning caller
      // cannot poison the flight for the others; the last waiter to leave
      // cancels a still-queued acquire via the flight controller. Waiters
      // without a signal never deregister.
      let onAbort: (() => void) | undefined;
      const done = (): void => {
        if (onAbort) signal!.removeEventListener('abort', onAbort);
      };
      const waiter: SharedWaiter = {
        deliver: (h) => {
          done();
          resolve(h);
        },
        fail: (e) => {
          done();
          reject(e);
        },
      };
      joined.waiters.add(waiter);
      if (signal) {
        onAbort = () => {
          joined.waiters.delete(waiter);
          if (joined.waiters.size === 0) {
            // Deregister BEFORE aborting so a new caller starts a fresh
            // flight instead of joining this dying one.
            if (this.sharedInflight.get(id) === joined) {
              this.sharedInflight.delete(id);
            }
            joined.ctl.abort();
          }
          reject(new NntpError('connection', 'aborted'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
    if (isNew) void this.runShared(segment, nzbHash, priority, joined);
    return p;
  }

  /** The single flight behind {@link fetchSegmentShared}. */
  private async runShared(
    segment: NzbSegmentRef,
    nzbHash: string,
    priority: CommandPriority,
    flight: SharedFlight
  ): Promise<void> {
    const id = segment.messageId;
    let lease: ArenaLease | null | undefined;
    try {
      let data: SegmentData | undefined;
      // Pooled disk read: the recycled buffer is released as soon as the body
      // has been copied out, so a stream of disk hits (archive-window boundary
      // re-touches at full serve rate) never allocates a fresh full-segment
      // buffer per hit — the freed-but-allocator-held pages otherwise grow RSS
      // at the stream's bitrate (issue #1946).
      const diskHit = await this.cache.getAsyncPooled(id);
      if (diskHit) {
        try {
          const body = diskHit.value.body;
          // Disk hit: promote into the arena (one memcpy) when a slot is free,
          // so serve-path re-touches stop paying the disk round-trip.
          lease = this.arena.checkout(body.length);
          if (lease) {
            body.copy(lease.slot, 0);
            data = {
              ...diskHit.value,
              body: lease.slot.subarray(0, body.length),
            };
          } else {
            // Arena exhausted: take an owned copy so the pooled read buffer
            // can be recycled immediately (this is rare — nothing stays
            // pinned, so checkouts only fail under budget pressure).
            data = { ...diskHit.value, body: Buffer.from(body) };
          }
        } finally {
          diskHit.release();
        }
      } else {
        const need = Math.max(1 << 20, segment.bytes ?? 0);
        data = await this.runFetch(
          segment,
          nzbHash,
          priority,
          () =>
            (lease ??= this.arena.checkout(need))?.slot ??
            Buffer.allocUnsafe(need),
          flight.ctl.signal
        );
        if (lease && data.body.buffer !== lease.slot.buffer) {
          // Decode fell back to an owned buffer (oversized/undeclared bytes).
          this.arena.abandon(lease);
          lease = null;
        }
      }
      // Deliver in one synchronous block: unregister the flight, commit the
      // slot, and grant one pin per still-registered waiter, so no checkout
      // (hence no eviction) can interleave.
      if (this.sharedInflight.get(id) === flight) {
        this.sharedInflight.delete(id);
      }
      if (lease) {
        this.arena.commit(lease, id, data);
        for (const w of flight.waiters) {
          w.deliver(this.arena.acquireCommitted(id));
        }
      } else {
        const shared = ownedShared(data);
        for (const w of flight.waiters) w.deliver(shared);
      }
    } catch (err) {
      if (lease) this.arena.abandon(lease);
      if (this.sharedInflight.get(id) === flight) {
        this.sharedInflight.delete(id);
      }
      for (const w of flight.waiters) w.fail(err);
    }
  }

  /**
   * Fetch + decode one segment into a caller-owned buffer (a per-stream decode
   * slot). `out` is invoked lazily, only once a body is actually in hand
   * (arena hit, disk hit or decode): no slot is checked out while awaiting
   * the arena, the disk tier or the download semaphore.
   * Deliberately not single-flighted: the body may be a view into the slot,
   * whose recycle policy belongs to this one caller. Concurrent streams of the
   * same file may duplicate a fetch until the disk tier catches up.
   */
  async fetchSegmentInto(
    segment: NzbSegmentRef,
    nzbHash: string,
    signal: AbortSignal | undefined,
    priority: CommandPriority,
    out: () => Buffer
  ): Promise<SegmentData> {
    // Arena hit: copy into the caller's slot to keep the stream's
    // `body.buffer === slot.buffer` bookkeeping intact; oversized bodies fall
    // back to an owned copy.
    const pinned = this.arena.acquire(segment.messageId);
    if (pinned) {
      try {
        const body = pinned.data.body;
        const dst = out();
        if (dst.length >= body.length) {
          body.copy(dst, 0);
          return { ...pinned.data, body: dst.subarray(0, body.length) };
        }
        return { ...pinned.data, body: Buffer.from(body) };
      } finally {
        pinned.release();
      }
    }
    const cached = this.cachedMiss(segment.messageId);
    if (cached !== undefined) {
      throw this.cachedMissError(segment.messageId, cached);
    }
    // Pooled disk hit: read into a recycled buffer and copy straight into the
    // caller's slot (same shape as the arena hit above), so a warm-cache
    // replay never allocates a fresh full-segment buffer per served segment —
    // the freed-but-allocator-held pages otherwise grow RSS at the stream's
    // bitrate (issue #1946). Oversized bodies fall back to an owned copy,
    // which the caller detects (body not in its slot) and handles.
    const diskHit = await this.cache.getAsyncPooled(segment.messageId);
    if (diskHit) {
      try {
        const body = diskHit.value.body;
        const dst = out();
        if (dst.length >= body.length) {
          body.copy(dst, 0);
          return { ...diskHit.value, body: dst.subarray(0, body.length) };
        }
        return { ...diskHit.value, body: Buffer.from(body) };
      } finally {
        diskHit.release();
      }
    }
    return awaitAbortable(
      this.runFetch(segment, nzbHash, priority, out, signal),
      signal
    );
  }

  private async runFetch(
    segment: NzbSegmentRef,
    nzbHash: string,
    priority: CommandPriority,
    out?: () => Buffer,
    /**
     * Cancels the download while it is still queued at the global semaphore,
     * so an abandoned prefetch does not hold its FIFO position ahead of live
     * streams. Once granted, the fetch completes and warms the cache.
     */
    signal?: AbortSignal
  ): Promise<SegmentData> {
    let releaseGlobal: () => void;
    try {
      releaseGlobal = await this.globalDownloads.acquire(priority, signal);
    } catch {
      throw new NntpError('connection', 'aborted');
    }
    const wire = this.wireTracker();
    try {
      const data = await this.fetcher.fetchBody(
        segment,
        nzbHash,
        priority,
        out,
        signal,
        wire.start
      );
      // Write-through for ALL priorities, including import probes that still take
      // the full path (par2, mid-volume header reads). RAM is protected by the
      // bounded pending-write queue, not by skipping the writes. Slot-backed
      // bodies must skip the mem tier (see SegmentCache.set).
      this.cache.set(segment.messageId, data, { skipMem: out !== undefined });
      return data;
    } catch (err) {
      // Negatively cache only a definitive all-providers verdict
      const kind = definitiveLossKind(err);
      if (kind) this.recordMiss(segment.messageId, kind);
      throw err;
    } finally {
      wire.end();
      releaseGlobal();
    }
  }

  /**
   * Head-only probe fetch: stream the article's raw payload, decode just the
   * leading `want` bytes + yEnc header fields, and let the rest drain on the
   * wire; no full-article buffer, no decode of the remainder, no cache write.
   * Same provider failover semantics as {@link fetchSegment}. Single-flighted
   * (fill/repost NZBs probe the same article under multiple files); an
   * already-cached body is reused.
   */
  async fetchSegmentHead(
    segment: NzbSegmentRef,
    nzbHash: string,
    signal: AbortSignal | undefined,
    priority: CommandPriority,
    want: number
  ): Promise<SegmentHeadData> {
    const fromHit = (d: SegmentData): SegmentHeadData => ({
      head: Buffer.from(d.body.subarray(0, want)),
      byteRange: d.byteRange,
      fileSize: d.fileSize,
      totalParts: d.totalParts,
      name: d.name,
      size: d.size,
    });
    const pinned = this.arena.acquire(segment.messageId);
    if (pinned) {
      try {
        return fromHit(pinned.data); // head is copied while pinned
      } finally {
        pinned.release();
      }
    }
    const cached = this.cachedMiss(segment.messageId);
    if (cached !== undefined) {
      throw this.cachedMissError(segment.messageId, cached);
    }

    let shared = this.inflightHeads.get(segment.messageId);
    if (!shared) {
      const promise = (async (): Promise<SegmentHeadData> => {
        const fromDisk = await this.cache.getAsync(segment.messageId);
        if (fromDisk) return fromHit(fromDisk);
        const releaseGlobal = await this.globalDownloads.acquire(
          priority,
          undefined
        );
        const wire = this.wireTracker();
        try {
          return await this.fetcher.fetchHead(
            segment,
            nzbHash,
            priority,
            want,
            wire.start
          );
        } catch (err) {
          const kind = definitiveLossKind(err);
          if (kind) this.recordMiss(segment.messageId, kind);
          throw err;
        } finally {
          wire.end();
          releaseGlobal();
        }
      })();
      shared = promise;
      this.inflightHeads.set(segment.messageId, promise);
      void promise
        .catch(() => undefined)
        .finally(() => {
          if (this.inflightHeads.get(segment.messageId) === promise) {
            this.inflightHeads.delete(segment.messageId);
          }
        });
    }
    return awaitAbortable(shared, signal);
  }

  /**
   * Cheap existence probe (STAT) across providers, used by health checks /
   * inspect. Does NOT consume the global download budget. Returns true if any
   * provider has the article.
   */
  async statSegment(
    messageId: string,
    signal: AbortSignal | undefined,
    nzbHash?: string
  ): Promise<boolean> {
    if (this.arena.has(messageId)) return true;
    return this.fetcher.statSegment(
      messageId,
      nzbHash,
      CommandPriority.Low,
      signal
    );
  }

  /**
   * STAT probe that reports WHICH provider answered and can restrict the
   * candidate set (census evidence with per-provider STAT trust). An arena hit
   * is authoritative present with no `answeredBy` (no provider was asked, so
   * trust calibration must ignore it).
   */
  async statSegmentDetailed(
    messageId: string,
    signal: AbortSignal | undefined,
    nzbHash?: string,
    providerIds?: readonly string[],
    priority: CommandPriority = CommandPriority.Low
  ): Promise<StatDetail> {
    if (this.arena.has(messageId)) return { present: true, answered: true };
    return this.fetcher.statSegmentDetailed(
      messageId,
      nzbHash,
      priority,
      signal,
      providerIds
    );
  }

  /**
   * BODY probe on exactly one provider (STAT-trust calibration): transfer
   * discarded, no failover, no cache. Takes a Low-priority download slot so a
   * calibration burst can never oversubscribe the account's sockets.
   */
  async probeBodyOnProvider(
    segment: NzbSegmentRef,
    providerId: string,
    signal?: AbortSignal,
    priority: CommandPriority = CommandPriority.Low
  ): Promise<'ok' | 'not_found' | 'unreachable'> {
    const releaseGlobal = await this.globalDownloads.acquire(priority, signal);
    const wire = this.wireTracker();
    try {
      return await this.fetcher.probeBodyOnProvider(
        segment,
        providerId,
        signal,
        wire.start,
        priority
      );
    } finally {
      wire.end();
      releaseGlobal();
    }
  }

  /** Configured provider ids, in priority order. */
  providerIds(): string[] {
    return this.fetcher.providerIds();
  }

  /** Download slots currently leased (in-flight article fetches). */
  get downloadsInUse(): number {
    return this.globalDownloads.inUse;
  }

  /** Leased download slots whose transfer has actually started on a connection. */
  get downloadsOnWire(): number {
    return this.onWireCount;
  }

  poolInfo(): PoolInfo {
    return {
      providers: this.fetcher.info(),
      globalDownloadsInUse: this.globalDownloads.inUse,
      globalDownloadMax: this.globalDownloads.capacity,
      globalDownloadsOnWire: this.onWireCount,
      globalDownloadsWaiting: this.globalDownloads.waiting,
    };
  }

  purgeStaleIdles(): void {
    this.fetcher.purgeStaleIdles();
  }

  close(): void {
    this.fetcher.close();
    this.slotBank.clear();
  }
}
