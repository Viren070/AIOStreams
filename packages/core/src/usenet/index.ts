import type { SlotBank } from './pool/slot-bank.js';
import { readdir, rm } from 'fs/promises';
import { join } from 'path';
import type { Readable } from 'node:stream';
import { createLogger } from '../logging/logger.js';
import { getCacheFolder } from '../utils/general.js';
import { appConfig } from '../utils/index.js';
import { MultiProviderPool } from './pool/multi-provider-pool.js';
import { PrioritySemaphore } from './pool/priority-semaphore.js';
import { SegmentCache, CacheStats } from './pool/segment-cache.js';
import { StatsAccumulator } from './stats/accumulator.js';
import { isMediaCategory } from './pool/file-type.js';
import { FileStream, SeekableStream, SegmentMemo } from './pool/file-stream.js';
import { trackSeekableStream, reapIdleStreams } from './pool/tracked-stream.js';
import {
  inspectNzb,
  selectBestMedia,
  startCensus,
  StatTrustCache,
  CENSUS_CONCURRENCY,
  NzbContent,
  NzbContentFile,
  InspectOptions,
  type CensusRun,
  type CensusSnapshot,
} from './pool/inspect/index.js';
import {
  classifyHoles,
  classifyProjectedHoles,
  type HoleVerdict,
  type HoleHooks,
  type HoleKind,
} from './holes.js';
import {
  inspectArchiveSets,
  groupArchiveSets,
  openArchiveInner,
  rebuildArchiveStream,
  deserializeArchiveLayout,
  hasPendingFragments,
  FileOpener,
  ArchiveStreamLayout,
  type ArchiveInnerEntry,
  type ArchiveSetSpec,
  type ContentFileRef,
} from './pool/archive/open/index.js';
import { type LazyResolveHooks } from './pool/archive/lazy-resolver.js';
import {
  groupNumericSplitSets,
  type ArchiveKind,
  type NumericSplitGroup,
} from './pool/archive/archive-volume.js';
import {
  groupByVolumeIdentity,
  identifyRarVolume,
  type IdentifiedFile,
} from './pool/archive/volume-identity.js';
import { NotStreamableError } from './pool/archive/errors.js';
import { idleGc } from '../utils/idle-gc.js';
import { parseNzb } from './nzb/parse.js';
import { Nzb, NzbFile } from './nzb/model.js';
import {
  CommandPriority,
  DEFAULT_ENGINE_OPTIONS,
  EngineOptions,
  NzbSegmentRef,
  PoolInfo,
  ProviderConfig,
  SegmentData,
  providerSetFingerprint,
} from './types.js';
import {
  LiveStreamInfo,
  LiveTiles,
  ProviderMetricDelta,
  ProviderStatsSnapshot,
} from './stats/types.js';

const logger = createLogger('usenet/engine');

/**
 * Cap on inspect probe concurrency. Import has no playback competing for the
 * pool, so it probes with much of the connection budget (not the per-stream
 * cap), bounded so a cold-handshake herd doesn't hit the provider.
 */
const INSPECT_MAX_CONCURRENCY = 64;

/**
 * Parallelism for archive OPEN-time work: volume-size probes, per-volume
 * header parses (incl. nested sets) and the lazy middle-volume resolver. A
 * modest fixed width so header reads neither serialise nor hammer the
 * provider, independent of the playback window parallelism (which scales
 * with `prefetchSegments`).
 */
const ARCHIVE_OPEN_CONCURRENCY = 16;

/**
 * Wall-clock budget for the whole archive-inspection phase. A pathological set
 * (thousands of volumes against a degraded provider) aborts and classifies
 * honestly instead of grinding connections for the rest of the resolve.
 */
const ARCHIVE_INSPECT_TIMEOUT_MS = 120_000;

/**
 * Pinned segment-arena budget bounds. Slot demand tracks concurrent decodes
 * (pins on already-resident entries consume no new slots), so the budget
 * scales with the connection budget, floored to cover the archive window
 * path's re-touch set (prefetchSegments of ~1 MiB articles plus the in-flight
 * overlap) and capped because a large pinned live-set has its own major-GC
 * marking cost.
 *
 * The floor matters: with read-ahead 32 and ~30 download slots a 64 MiB arena
 * evicts at the full fetch rate, discarding exactly the boundary segments
 * the next window re-touches and pushing every re-touch onto the disk tier.
 * Measured with the 64 MiB floor the arena ran at constant eviction churn;
 * 192 MiB keeps the re-touch set resident (issue #1946 diagnostics).
 */
const SEGMENT_ARENA_MIN_BYTES = 192 * 1024 * 1024;
const SEGMENT_ARENA_MAX_BYTES = 512 * 1024 * 1024;
const SEGMENT_ARENA_PER_DOWNLOAD_BYTES = 6 * 1024 * 1024;

function segmentArenaBytes(maxConcurrentDownloads: number): number {
  return Math.min(
    SEGMENT_ARENA_MAX_BYTES,
    Math.max(
      SEGMENT_ARENA_MIN_BYTES,
      Math.floor(maxConcurrentDownloads * SEGMENT_ARENA_PER_DOWNLOAD_BYTES)
    )
  );
}

/**
 * Archive read-window granularity. Each window is one `readAtInto` through
 * the inner-stream / CBC / volume-set / file-stream chain, so the per-window
 * fixed costs amortize over this size.
 */
const ARCHIVE_WINDOW_BYTES = 1 << 20;

export * from './types.js';
export * from './holes.js';
export {
  MatroskaHoleFillTransform,
  wrapMatroskaHoleFill,
} from './ebml/hole-fill-transform.js';
export * from './nzb/model.js';
export { isProbablyObfuscated } from './nzb/obfuscation.js';
export * from './stats/types.js';
export { parseNzb } from './nzb/parse.js';
export {
  NntpError,
  ArticleNotFoundError,
  isProviderUnavailableError,
  definitiveLossKind,
} from './nntp/errors.js';
export type { NzbContent, NzbContentFile } from './pool/inspect/index.js';
export {
  isSampleName,
  isEligibleTarget,
  contentTotalSize,
} from './pool/inspect/index.js';
export type { CacheStats } from './pool/segment-cache.js';
export { FileStream } from './pool/file-stream.js';
export type { SeekableStream } from './pool/file-stream.js';
export { NotStreamableError } from './pool/archive/errors.js';
export type { ArchiveErrorCode } from './pool/archive/errors.js';
export type {
  ArchiveInnerEntry,
  ArchiveStreamLayout,
} from './pool/archive/open/index.js';
export type { LazyResolveHooks } from './pool/archive/lazy-resolver.js';
export {
  serializeArchiveLayout,
  deserializeArchiveLayout,
  hasPendingFragments,
} from './pool/archive/open/index.js';
export type { DataFragment } from './pool/archive/types.js';

/** Unified live snapshot for the dashboard. */
export interface EngineLiveStats {
  fingerprint: string;
  tiles: LiveTiles;
  pool: PoolInfo;
  cache: CacheStats;
  /** In-flight read streams (live "Streams" view). */
  streams: LiveStreamInfo[];
}

export interface SelectCriteria {
  /** Explicit file index to open. */
  fileIndex?: number;
  /** When no index given, pick the largest streamable media file (default). */
  auto?: boolean;
}

export interface FileStreamHandle {
  stream: SeekableStream;
  file: NzbContentFile;
}

/**
 * Pure, HTTP-agnostic usenet engine: given provider configs + an NZB it
 * produces file lists, seekable streams, and stats. No UserData, no Express.
 */
export class UsenetEngine {
  private pool: MultiProviderPool;
  private cache: SegmentCache;
  private stats: StatsAccumulator;
  readonly options: EngineOptions;
  private purgeTimer?: NodeJS.Timeout;
  /** Engine-lifetime per-provider STAT trust (census calibration results). */
  private statTrust = new StatTrustCache();
  /** Live census runs, so close() can cancel their workers promptly. */
  private liveCensus = new Set<CensusRun>();
  /**
   * Every read stream opened through {@link track}, keyed by its stats stream
   * id, so close() can destroy in-flight readers and the idle reaper / the
   * dashboard stop action can destroy one by id.
   */
  private liveReaders = new Map<number, Readable>();
  /**
   * Shared probe budget for ALL live censuses (blocking + shadows): N
   * concurrent censuses contend for these slots instead of multiplying
   * pressure. Blocking phases acquire High and strictly preempt shadows.
   */
  private censusGate: PrioritySemaphore;
  /** Epoch ms of the last activity, for idle eviction by the registry. */
  lastUsedAt = Date.now();

  constructor(
    private providers: ProviderConfig[],
    options: Partial<EngineOptions> = {}
  ) {
    this.options = { ...DEFAULT_ENGINE_OPTIONS, ...options };
    this.censusGate = new PrioritySemaphore(
      Math.min(
        CENSUS_CONCURRENCY,
        Math.max(4, this.options.maxConcurrentDownloads)
      )
    );
    // Segment cache tiers:
    // - The pinned in-RAM arena (see SegmentArena) absorbs the archive path's
    //   constant re-touches: window boundaries land mid-segment, and
    //   CBC-encrypted entries read the IV block just before each window.
    // - The disk tier copies each body out synchronously at `set()` time, so
    //   re-reads/seeks/multi-client hit it regardless of decode target.
    // Per-stream decode-slot bodies (direct path) enter neither tier's memory
    // (see SegmentCache.set).
    //
    // Entries are keyed by message-id (a globally-unique article id whose body is
    // byte-identical across providers), so the cache is provider-independent and
    // uses one stable namespace; the registry guarantees a single writer.
    this.cache = new SegmentCache({
      arenaBytes: segmentArenaBytes(this.options.maxConcurrentDownloads),
      diskBytes: this.options.segmentDiskCachePath
        ? this.options.segmentDiskCacheBytes
        : 0,
      diskPath: this.options.segmentDiskCachePath,
      namespace: 'segments',
    });
    this.stats = new StatsAccumulator();
    this.pool = new MultiProviderPool(
      providers,
      this.options,
      this.cache,
      this.stats
    );
    this.purgeTimer = setInterval(
      () => {
        this.pool.purgeStaleIdles();
        this.reapIdleReaders();
      },
      Math.max(10_000, this.options.idleConnectionMs)
    );
    this.purgeTimer.unref?.();
    logger.info(
      {
        fingerprint: this.fingerprint,
        providers: providers.filter((p) => p.enabled !== false).length,
        maxConcurrentDownloads: this.options.maxConcurrentDownloads,
      },
      'usenet engine created'
    );
  }

  /** Fast file list + streamability verdict. */
  async inspect(nzb: Nzb, opts: InspectOptions = {}): Promise<NzbContent> {
    this.touch();
    const inspectConcurrency =
      opts.concurrency ??
      Math.min(
        Math.max(8, this.options.maxConcurrentDownloads),
        INSPECT_MAX_CONCURRENCY
      );
    const verifyMode = opts.verifyMode ?? this.options.verifyMode;

    // The census runs from t=0, concurrently with the probe/parse phases
    // below (Low-priority STATs, no download budget). Its blocking share ends
    // when the inspect does (+ the optional verifyBudgetMs tail); the
    // remainder keeps running as the post-resolve "shadow", adopted by the
    // integration layer via `content.census`.
    //
    // The merged controller lets a catastrophic census verdict (dead release)
    // abort the in-flight probes; probing a dead post is wasted work.
    const ac = new AbortController();
    const onExternalAbort = (): void => ac.abort();
    if (opts.signal) {
      if (opts.signal.aborted) ac.abort();
      else
        opts.signal.addEventListener('abort', onExternalAbort, {
          once: true,
        });
    }
    const census =
      verifyMode === 'census' && nzb.files.length > 0
        ? this.census(nzb, { signal: ac.signal })
        : undefined;
    if (census) {
      census.onCatastrophic(() => ac.abort());
    }

    try {
      const content = await inspectNzb(nzb, this.pool, {
        ...opts,
        signal: ac.signal,
        concurrency: inspectConcurrency,
        lazyArchives: opts.lazyArchives ?? this.options.lazyRarResolution,
        strictArchiveMembership:
          opts.strictArchiveMembership ?? this.options.strictArchiveMembership,
        hasConfirmedMiss: census && (() => census.hasConfirmedMiss()),
      });
      // External abort (e.g. a parallel-failover loser) must surface as a throw.
      opts.signal?.throwIfAborted();
      // Catastrophic census abort: the release is dead on every trusted
      // provider; report availability and skip archive parsing (probes could
      // only re-prove it). The library fails this as missing_on_providers.
      if (census && ac.signal.aborted) {
        const snap = census.snapshot();
        census.cancel();
        content.heads = undefined;
        content.streamable = false;
        content.availability = { sampled: snap.sampled, missing: snap.missing };
        return content;
      }
      // A definitive availability verdict from the probe dead-abort means the
      // import fails as missing_on_providers; archive parsing would only
      // spend fetches re-proving it.
      if ((content.availability?.missing ?? 0) > 0) {
        census?.cancel();
        content.heads = undefined;
        return content;
      }
      await this.inspectArchives(
        nzb,
        content,
        inspectConcurrency,
        ac.signal,
        census?.hasConfirmedMiss() ?? false
      );
      // The probe heads exist solely as a hand-off to the archive parse, so
      // free them before verdicts/persisting.
      content.heads = undefined;
      if (census) {
        const snap = await census.endBlockingPhase(
          opts.verifyBudgetMs ?? this.options.verifyBudgetMs
        );
        this.applyCensusVerdict(nzb, content, census, snap);
      }
      opts.signal?.throwIfAborted();
      return content;
    } catch (err) {
      census?.cancel();
      throw err;
    } finally {
      if (opts.signal) {
        opts.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  /**
   * Blocking-phase census verdict for the import, applied to `content`:
   *
   * - fail the import (via `content.availability`, the same funnel the
   *   probe dead-abort uses) when the PRIMARY playback target's confirmed
   *   damage already exceeds the playback padding caps, or when a projection
   *   from the uniform sample clearly exceeds them and the primary target is
   *   confirmed damaged;
   * - otherwise adopt the still-running census (`content.census`) so the
   *   integration layer finishes it in the background, recording any small
   *   confirmed damage as `content.provisionalHoles` (entry persists as
   *   degraded).
   */
  private applyCensusVerdict(
    nzb: Nzb,
    content: NzbContent,
    census: CensusRun,
    snap: CensusSnapshot
  ): void {
    const primary = selectBestMedia(content);
    if (!primary || !content.streamable) {
      // Nothing playable: the no-streamable verdict path owns this import.
      census.cancel();
      return;
    }
    const backing = new Set(this.backingIndices(nzb, content, primary.index));
    const runs = snap.holes.runsForFiles(backing);
    let backingSegs = 0;
    let backingBytes = 0;
    for (const i of backing) {
      backingSegs += nzb.files[i]?.segments.length ?? 0;
      backingBytes += nzb.files[i]?.encodedSize ?? 0;
    }
    const segBytes = backingSegs > 0 ? backingBytes / backingSegs : 750_000;
    const observed: HoleVerdict = classifyHoles(
      runs,
      backingBytes > 0 ? backingBytes : undefined,
      segBytes
    );
    const projected = classifyProjectedHoles(
      snap.missing,
      snap.sampled,
      snap.total,
      snap.longestRun
    );
    const primaryDamaged = runs.length > 0;
    const failed =
      observed === 'failed' || (projected === 'failed' && primaryDamaged);
    logger.debug(
      {
        nzbHash: nzb.hash,
        sampled: snap.sampled,
        total: snap.total,
        missing: snap.missing,
        longestRun: snap.longestRun,
        observed,
        projected,
        complete: snap.complete,
        failed,
      },
      'census blocking verdict'
    );
    if (failed) {
      content.availability = {
        sampled: snap.sampled,
        missing: Math.max(1, snap.missing),
      };
      census.cancel();
      return;
    }
    content.census = census;
    if (primaryDamaged) content.provisionalHoles = snap.holes.runs();
  }

  /**
   * NZB file indices backing a playback target: the archive set's volumes for
   * an inner file, else the file itself.
   */
  backingIndices(nzb: Nzb, content: NzbContent, fileIndex: number): number[] {
    for (const f of content.files) {
      for (const inner of f.archiveInner ?? []) {
        const members = inner.layout?.memberIndices;
        if (members?.includes(fileIndex)) return members;
      }
    }
    const refs: ContentFileRef[] = content.files.map((f) => ({
      index: f.index,
      filename: f.filename,
      segments: nzb.files[f.index]?.segments.length,
      firstSegmentNumber: nzb.files[f.index]?.segments[0]?.number,
    }));
    const set = groupArchiveSets(refs).find(
      (s) => s.memberIndices.includes(fileIndex) || s.index === fileIndex
    );
    return set?.memberIndices ?? [fileIndex];
  }

  /**
   * Start a standalone availability census over an already-parsed NZB: STAT
   * the release against every provider without inspecting, probing or parsing
   * archives. Used by the periodic library recheck; `maxSamples` turns it into
   * a spot check (the emission order makes any prefix a uniform sample).
   */
  census(
    nzb: Nzb,
    opts: {
      signal?: AbortSignal;
      maxSamples?: number;
      maxLifetimeMs?: number;
    } = {}
  ): CensusRun {
    this.lastUsedAt = Date.now();
    const run = startCensus(nzb, this.pool, {
      signal: opts.signal,
      trust: this.statTrust,
      concurrency: this.censusGate.capacity,
      shadowConcurrency: this.options.censusShadowConcurrency,
      gate: this.censusGate,
      maxLifetimeMs: opts.maxLifetimeMs ?? this.options.censusMaxLifetimeMs,
      maxSamples: opts.maxSamples,
    });
    this.registerCensus(run);
    return run;
  }

  /**
   * Whether any provider could answer right now. A verdict reached while
   * every provider is down would be about our connectivity, not the release.
   */
  providersReachable(): boolean {
    return this.pool
      .poolInfo()
      .providers.some(
        (p) =>
          !p.tripped &&
          p.state !== 'offline' &&
          p.state !== 'auth_failed' &&
          p.state !== 'disabled'
      );
  }

  /** Track a live census so {@link close} can cancel its workers promptly. */
  private registerCensus(census: CensusRun): void {
    this.liveCensus.add(census);
    void census.done.finally(() => this.liveCensus.delete(census));
  }

  /**
   * Sets rebuilt from volume headers for the archive files name-based grouping
   * left unplaced (see {@link ./pool/archive/volume-identity.js}). Costs no
   * fetches: the probe heads are already in hand.
   */
  private async identitySets(
    nzb: Nzb,
    content: NzbContent,
    refs: ContentFileRef[],
    joined: ArchiveSetSpec[]
  ): Promise<ArchiveSetSpec[]> {
    if (!content.heads?.size) return [];
    const claimed = new Set<number>();
    for (const set of [...groupArchiveSets(refs), ...joined]) {
      for (const i of set.memberIndices) claimed.add(i);
    }
    const candidates: IdentifiedFile[] = [];
    for (const f of content.files) {
      if (claimed.has(f.index)) continue;
      if (f.error || f.category !== 'archive' || f.format !== 'rar') continue;
      const head = content.heads.get(f.index);
      if (!head) continue;
      const identity = await identifyRarVolume(head);
      if (identity) candidates.push({ index: f.index, identity });
    }
    if (candidates.length === 0) return [];
    const sets = groupByVolumeIdentity(candidates);
    logger.debug(
      {
        nzbHash: nzb.hash,
        candidates: candidates.length,
        sets: sets.map((s) => ({
          volumes: s.memberIndices.length,
          inner: candidates.find((c) => c.index === s.index)?.identity
            .innerName,
        })),
      },
      'grouped unnamed rar volumes by header identity'
    );
    return sets;
  }

  /**
   * Augment inspect results with stored inner-file listings for archive sets.
   * Returns whether any set was parsed in lazy mode (probe-skipped middles).
   */
  private async inspectArchives(
    nzb: Nzb,
    content: NzbContent,
    parseConcurrency: number,
    signal?: AbortSignal,
    confirmedMiss = false
  ): Promise<boolean> {
    // Raw numeric splits (`x.001..x.NNN`, names recovered by now): what the
    // joined bytes are is decided by the first chunk's probed magic: a video
    // becomes a join-layout plain target, an archive becomes a single-range
    // archive set parsed alongside the regular ones.
    const joinedArchiveSets: ArchiveSetSpec[] = [];
    for (const g of groupNumericSplitSets(
      content.files.filter((f) => !f.error)
    )) {
      const first = content.files[g.members[0].index];
      if (!first) continue;
      if (
        first.category === 'archive' &&
        (first.format === 'rar' || first.format === '7z')
      ) {
        joinedArchiveSets.push({
          kind: first.format as ArchiveKind,
          index: g.members[0].index,
          memberIndices: g.members.map((m) => m.index),
          joined: true,
        });
      } else if (isMediaCategory(first.category) && first.streamable) {
        this.addJoinedMedia(nzb, content, g);
      }
    }

    const updateStreamable = () => {
      content.streamable = content.files.some(
        (f) =>
          f.streamable ||
          (f.archiveInner?.some(
            (i) => i.streamable && isMediaCategory(i.category)
          ) ??
            false)
      );
    };

    const hasArchive = content.files.some(
      (f) => f.category === 'archive' && !f.error
    );
    if (!hasArchive && joinedArchiveSets.length === 0) {
      logger.debug(
        { nzbHash: nzb.hash },
        'no archive files detected; skipping archive inspection'
      );
      updateStreamable();
      return false;
    }

    let anyChased = false;
    // Bound the whole archive phase with ARCHIVE_INSPECT_TIMEOUT_MS, chained to
    // the caller's signal.
    const ac = new AbortController();
    const onAbort = () => ac.abort();
    if (signal) {
      if (signal.aborted) ac.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(() => {
      logger.warn(
        { nzbHash: nzb.hash, timeoutMs: ARCHIVE_INSPECT_TIMEOUT_MS },
        'archive inspection timed out; aborting remaining work'
      );
      ac.abort();
    }, ARCHIVE_INSPECT_TIMEOUT_MS);
    timer.unref?.();

    const opener: FileOpener = (index, knownSize, memo, exact) =>
      this.openFile(
        nzb,
        nzb.files[index],
        ac.signal,
        knownSize,
        memo,
        undefined,
        exact
      );
    try {
      // Only EXACT sizes may seed archive volume offsets: a placeholder
      // (encoded-size) value shifts every later volume's mapping and the
      // header reads land on garbage. Unknown sizes are probed in parallel by
      // VolumeSet.open instead.
      const refs: ContentFileRef[] = content.files.map((f) => ({
        index: f.index,
        filename: f.filename,
        size: f.sizeExact ? f.size : undefined,
        inferred: f.sizeInferred || undefined,
        segments: nzb.files[f.index]?.segments.length,
        firstSegmentNumber: nzb.files[f.index]?.segments[0]?.number,
        headMissing: f.error === 'article_not_found' || undefined,
      }));
      // Split-7z middle volumes skipped at probe time inherit volume 1's exact
      // size (fixed-size slicing). Marked `inferred` so a failed parse can fall
      // back to probing them for real (inspectArchiveSets retries).
      for (const set of groupArchiveSets(refs)) {
        if (set.kind !== '7z' || set.memberIndices.length < 4) continue;
        const first = content.files[set.memberIndices[0]];
        if (!first?.sizeExact) continue;
        for (const i of set.memberIndices.slice(1, -1)) {
          if (!content.files[i]?.sizeExact) {
            refs[i] = { ...refs[i], size: first.size, inferred: true };
          }
        }
      }
      const extraSets = [
        ...joinedArchiveSets,
        ...(await this.identitySets(nzb, content, refs, joinedArchiveSets)),
      ];
      const sets = await inspectArchiveSets(refs, opener, {
        password: nzb.meta.password,
        // Modest fixed volume-size probing parallelism (bounded by the global
        // budget); the header walk itself reads mostly from probe heads and
        // otherwise rides the warm import budget.
        concurrency: Math.min(
          ARCHIVE_OPEN_CONCURRENCY,
          this.options.maxConcurrentDownloads
        ),
        parseConcurrency,
        heads: content.heads,
        extraSets,
        // A census-confirmed miss disables the lazy parse: skipped middles
        // would reduce exactly the evidence that maps the damage.
        allowLazy: !confirmedMiss && this.options.lazyRarResolution,
        signal: ac.signal,
      });
      anyChased = sets.some((s) => s.chased);
      for (const set of sets) {
        const rep = content.files.find((f) => f.index === set.index);
        if (!rep) continue;
        if (set.inner.length > 0) rep.archiveInner = set.inner;
        // A parse that failed on missing articles IS missing content: feed the
        // honest verdict (missing_on_providers) instead of the generic
        // "no streamable files".
        if (set.failure === 'article_not_found') {
          const fileAt = (i: number) =>
            content.files.find((f) => f.index === i);
          const culprits = new Set(set.failedMemberIndices);
          if (set.failureMessageId) {
            const owner = set.memberIndices.find((i) =>
              nzb.files[i]?.segments.some(
                (s) => s.messageId === set.failureMessageId
              )
            );
            if (owner !== undefined) culprits.add(owner);
          }
          for (const i of culprits) {
            const f = fileAt(i);
            if (f && !f.error) f.error = 'article_not_found';
          }
          if (
            !rep.error &&
            !set.memberIndices.some(
              (i) => fileAt(i)?.error === 'article_not_found'
            )
          ) {
            rep.error = 'article_not_found';
          }
        }
      }
      logger.debug(
        {
          nzbHash: nzb.hash,
          sets: sets.map((s) => ({
            kind: s.kind,
            volumes: s.memberIndices.length,
            inner: s.inner.length,
            streamableInner: s.inner.filter((i) => i.streamable).length,
            media: s.inner.filter((i) => isMediaCategory(i.category)).length,
            failure: s.failure,
            failedMembers: s.failedMemberIndices,
            failureMessageId: s.failureMessageId,
            chased: s.chased,
          })),
        },
        'inspected archive sets'
      );
    } catch (err) {
      logger.warn(
        { nzbHash: nzb.hash, err: (err as Error).message },
        'archive inspection failed'
      );
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
    updateStreamable();
    return anyChased;
  }

  /**
   * Surface a raw numeric split whose first chunk probed as MEDIA as one
   * joined plain file: an archive-inner entry whose layout concatenates the
   * member files (`kind: 'join'`), streamed through the existing layout/session
   * machinery. Requires exact member sizes (the fragment math depends on them).
   */
  private addJoinedMedia(
    nzb: Nzb,
    content: NzbContent,
    g: NumericSplitGroup
  ): void {
    const sizes = g.members.map((m) => {
      const f = content.files[m.index];
      return f?.sizeExact ? f.size : undefined;
    });
    if (sizes.some((s) => s === undefined)) return;
    const total = sizes.reduce((a: number, b) => a + (b as number), 0);
    const first = content.files[g.members[0].index];
    if (!first) return;
    const inner: ArchiveInnerEntry = {
      path: g.baseName,
      size: total,
      category: first.category,
      format: first.format,
      streamable: true,
      layout: {
        kind: 'join',
        memberIndices: g.members.map((m) => m.index),
        memberSizes: sizes,
        nestedLevels: [],
        target: {
          name: g.baseName,
          size: total,
          fragments: [{ offset: 0, length: total }],
        },
      },
    };
    first.archiveInner = [...(first.archiveInner ?? []), inner];
    logger.debug(
      {
        nzbHash: nzb.hash,
        base: g.baseName,
        members: g.members.length,
        size: total,
      },
      'joined raw numeric split as plain media'
    );
  }

  /**
   * Open a seekable stream for a previously-selected file. Archive-inner files
   * carry an `innerPath` and are located by it (their `fileIndex` is an absolute
   * selector offset beyond `nzb.files`, not a position). Plain files carry their
   * NZB-file index in `fileIndex` and open by position (robust even when PAR2
   * recovery renamed the file), with `filename` as a last-resort fallback.
   */
  async openFileStream(
    nzb: Nzb,
    selector: { fileIndex?: number; innerPath?: string; filename?: string },
    signal?: AbortSignal,
    holeHooks?: HoleHooks
  ): Promise<SeekableStream> {
    this.touch();
    if (selector.innerPath) {
      return this.track(
        nzb,
        await this.openArchiveFileByPath(
          nzb,
          selector.innerPath,
          signal,
          holeHooks
        )
      );
    }
    let file =
      selector.fileIndex !== undefined
        ? nzb.files[selector.fileIndex]
        : undefined;
    if (!file && selector.filename !== undefined) {
      file = nzb.files.find((f) => (f.filename ?? '') === selector.filename);
    }
    if (!file) {
      throw new Error(
        `file not found (filename=${selector.filename ?? '-'}, index=${selector.fileIndex ?? '-'})`
      );
    }
    const fileIndex = nzb.files.indexOf(file);
    return this.track(
      nzb,
      await this.openFile(nzb, file, signal, undefined, undefined, {
        holeHooks,
        fileIndex,
      })
    );
  }

  /**
   * Fetch the article a cold open of `target` waits on, through the open's
   * own locate (a season-pack episode starts mid-volume). Fire-and-forget.
   */
  warmTarget(nzb: Nzb, target: { index?: number; layout?: unknown }): void {
    const start = this.locateTargetStart(nzb, target);
    if (!start) return;
    this.touch();
    void this.openFile(nzb, start.file, undefined, start.knownSize)
      .then((stream) => stream.readAt(start.offset, 1))
      .catch(() => undefined);
  }

  /**
   * A playback target's first decoded bytes, or undefined when reading them
   * needs an archive parse.
   */
  async readTargetHead(
    nzb: Nzb,
    target: { index?: number; layout?: unknown },
    length: number,
    signal?: AbortSignal
  ): Promise<Buffer | undefined> {
    if (target.layout !== undefined) {
      const layout = deserializeArchiveLayout(target.layout);
      if (!layout) return undefined;
      // A lazy rebuild resolves every volume. Lazy layouts are never AES or
      // nested, so their head reads raw.
      if (!hasPendingFragments(layout.target)) {
        const stream = await this.openArchiveStreamFromLayout(
          nzb,
          layout,
          signal
        );
        return stream.readAt(0, Math.min(length, stream.size()));
      }
    }
    const start = this.locateTargetStart(nzb, target);
    if (!start) return undefined;
    this.touch();
    const stream = await this.openFile(
      nzb,
      start.file,
      signal,
      start.knownSize
    );
    return stream.readAt(start.offset, Math.min(length, start.length));
  }

  /** Where a target's first byte sits in its backing NZB file. */
  private locateTargetStart(
    nzb: Nzb,
    target: { index?: number; layout?: unknown }
  ):
    | { file: NzbFile; offset: number; length: number; knownSize?: number }
    | undefined {
    let fileIndex = target.index;
    let offset = 0;
    let length = Number.POSITIVE_INFINITY;
    let knownSize: number | undefined;
    if (target.layout !== undefined) {
      let layout: ArchiveStreamLayout | undefined;
      try {
        layout = deserializeArchiveLayout(target.layout);
      } catch {
        return undefined;
      }
      // Nested sets and 7z entries carry no outer fragment to locate.
      if (!layout || layout.nestedLevels.length > 0) return undefined;
      const first = layout.target.fragments?.[0];
      if (!first || first.pending !== undefined) return undefined;
      let off = first.offset;
      let vol = 0;
      for (; vol < layout.memberSizes.length; vol++) {
        const size = layout.memberSizes[vol];
        if (size === undefined) return undefined;
        if (off < size) break;
        off -= size;
      }
      if (vol >= layout.memberIndices.length) return undefined;
      fileIndex = layout.memberIndices[vol];
      offset = off;
      length = Math.min(first.length, layout.target.size);
      knownSize = layout.memberSizes[vol];
    }
    if (fileIndex === undefined) return undefined;
    const file = nzb.files[fileIndex];
    if (!file || file.segments.length === 0) return undefined;
    return { file, offset, length, knownSize };
  }

  /**
   * Fetch + decode one article straight from the multi-provider pool; the caller
   * discards the bytes. The capability primitive the dashboard speed test fans
   * out across the whole pool (an out-of-order BODY blast), unlike
   * {@link openFileStream}, which delivers a file in playback (in-order) order
   * and so reports the lower single-stream rate.
   */
  fetchArticle(
    segment: NzbSegmentRef,
    nzbHash: string,
    signal?: AbortSignal
  ): Promise<SegmentData> {
    this.touch();
    return this.pool.fetchSegment(
      segment,
      nzbHash,
      signal,
      CommandPriority.High
    );
  }

  /**
   * Grouping refs over the raw NZB files. Segment info rides along so volume
   * grouping can resolve reposted/fill duplicates the same way everywhere.
   */
  private fileRefs(nzb: Nzb) {
    return nzb.files.map((f, i) => ({
      index: i,
      filename: f.filename,
      segments: f.segments.length,
      firstSegmentNumber: f.segments[0]?.number,
    }));
  }

  /**
   * Open a stored inner file, locating the archive set that contains it. The
   * common case is a single archive set (opened directly); when an NZB carries
   * several independent sets, each is tried until the inner path resolves.
   */
  private async openArchiveFileByPath(
    nzb: Nzb,
    innerPath: string,
    signal?: AbortSignal,
    holeHooks?: HoleHooks
  ): Promise<SeekableStream> {
    const sets = groupArchiveSets(this.fileRefs(nzb));
    if (sets.length === 0) {
      throw new Error(`no archive set in nzb for inner file (${innerPath})`);
    }
    if (sets.length === 1) {
      return this.openArchiveFile(
        nzb,
        sets[0].index,
        innerPath,
        signal,
        undefined,
        holeHooks
      );
    }
    let lastErr: unknown;
    for (const set of sets) {
      try {
        return await this.openArchiveFile(
          nzb,
          set.index,
          innerPath,
          signal,
          undefined,
          holeHooks
        );
      } catch (err) {
        // Inner path absent from this set: try the next one. Any other failure
        // (encrypted/compressed/transport) is real and propagates immediately.
        if (
          err instanceof NotStreamableError &&
          err.code === 'archive_no_video'
        ) {
          lastErr = err;
          continue;
        }
        throw err;
      }
    }
    throw (
      lastErr ??
      new Error(`inner file not found in any archive set (${innerPath})`)
    );
  }

  /** Inspect, pick a file by criteria, and open it. */
  async selectAndOpen(
    nzb: Nzb,
    criteria: SelectCriteria = { auto: true },
    signal?: AbortSignal,
    holeHooks?: HoleHooks
  ): Promise<FileStreamHandle> {
    this.touch();
    const content = await this.inspect(nzb, { mode: 'quick', signal });

    let chosen: NzbContentFile | undefined;
    if (criteria.fileIndex !== undefined) {
      chosen = content.files.find((f) => f.index === criteria.fileIndex);
    }
    if (!chosen) {
      chosen = selectBestMedia(content);
    }
    if (!chosen) {
      throw new Error('no streamable file found in NZB');
    }

    const fileSizes = new Map(
      content.files
        .filter((f) => f.sizeExact)
        .map((f) => [f.index, f.size] as [number, number])
    );
    const stream = chosen.innerPath
      ? await this.openArchiveFile(
          nzb,
          chosen.index,
          chosen.innerPath,
          signal,
          fileSizes,
          holeHooks
        )
      : await this.openFile(
          nzb,
          nzb.files[chosen.index],
          signal,
          undefined,
          undefined,
          {
            holeHooks,
            fileIndex: chosen.index,
          }
        );
    return { stream: this.track(nzb, stream), file: chosen };
  }

  /** Open a stored file inside an archive set (by representative index + path). */
  private async openArchiveFile(
    nzb: Nzb,
    archiveIndex: number,
    innerPath: string,
    signal?: AbortSignal,
    fileSizes?: Map<number, number>,
    holeHooks?: HoleHooks
  ): Promise<SeekableStream> {
    const set = groupArchiveSets(this.fileRefs(nzb)).find(
      (s) => s.index === archiveIndex || s.memberIndices.includes(archiveIndex)
    );
    if (!set) {
      throw new Error(`no archive set for file index ${archiveIndex}`);
    }
    const opener: FileOpener = (index, knownSize, memo) =>
      this.openFile(nzb, nzb.files[index], signal, knownSize, memo);
    const knownSizes = fileSizes
      ? set.memberIndices.map((i) => fileSizes.get(i))
      : undefined;
    const opened = await openArchiveInner(set, opener, innerPath, {
      knownSizes,
      password: nzb.meta.password,
      ...this.archiveStreamOpts(holeHooks, set.index),
    });
    return opened.stream;
  }

  /**
   * Rebuild an archive inner-file stream from a layout captured at inspection,
   * skipping the archive header fetch + parse (incl. the encrypted-7z AES/LZMA
   * decode) entirely. Falls back to {@link openFileStream} at the call site when
   * no layout is cached. The selector's `innerPath` is implicit in the layout.
   */
  async openArchiveStreamFromLayout(
    nzb: Nzb,
    layout: ArchiveStreamLayout,
    signal?: AbortSignal,
    lazyHooks?: LazyResolveHooks,
    holeHooks?: HoleHooks
  ): Promise<SeekableStream> {
    this.touch();
    const opener: FileOpener = (index, knownSize, memo) =>
      this.openFile(nzb, nzb.files[index], signal, knownSize, memo);
    const stream = await rebuildArchiveStream(layout, opener, {
      password: nzb.meta.password,
      ...this.archiveStreamOpts(holeHooks, layout.memberIndices[0]),
      lazyHooks,
    });
    return this.track(nzb, stream);
  }

  /**
   * Playback tuning for archive inner streams (both the fresh-open and the
   * layout-rebuild paths). `prefetchSegments` is defined in ~1 MiB units, so
   * the read-ahead depth in windows is scaled to hold read-ahead bytes
   * constant across window-granularity changes.
   */
  private archiveStreamOpts(
    holeHooks?: HoleHooks,
    /**
     * NZB file index the hole hooks account windows against. Windows span
     * volume boundaries, so exact per-volume attribution is not meaningful;
     * the set's representative index is a stable per-target key.
     */
    repFileIndex?: number
  ): {
    openConcurrency: number;
    concurrency: number;
    windowBytes: number;
    prefetchWindows: number;
    slotBank: SlotBank;
    onHole?: (info: {
      windowOffset: number;
      windowLength: number;
      kind: HoleKind;
    }) => 'pad' | 'fail';
  } {
    const prefetchWindows = Math.max(
      4,
      Math.ceil(
        (this.options.prefetchSegments * (1 << 20)) / ARCHIVE_WINDOW_BYTES
      )
    );
    return {
      openConcurrency: Math.max(
        1,
        Math.min(ARCHIVE_OPEN_CONCURRENCY, this.options.maxConcurrentDownloads)
      ),
      // As on the plain-file path, the read-ahead window is also the
      // per-stream dispatch parallelism; the global download semaphore
      // governs what actually runs. Clamped to the budget so excess window
      // slots don't sit pre-allocated in the semaphore queue.
      concurrency: Math.max(
        1,
        Math.min(prefetchWindows, this.options.maxConcurrentDownloads)
      ),
      windowBytes: ARCHIVE_WINDOW_BYTES,
      prefetchWindows,
      slotBank: this.pool.slotBank,
      onHole:
        holeHooks && repFileIndex !== undefined
          ? (info) =>
              holeHooks.onHole({
                nzbFileIndex: repFileIndex,
                windowOffset: info.windowOffset,
                bytes: info.windowLength,
                kind: info.kind,
              })
          : undefined,
    };
  }

  private async openFile(
    nzb: Nzb,
    file: NzbFile,
    signal?: AbortSignal,
    knownSize?: number,
    memo?: SegmentMemo,
    /**
     * Hole handling for PLAIN playback targets only. Internal per-volume
     * streams of the archive path never pad here; the window level owns
     * archive padding.
     */
    holes?: { holeHooks?: HoleHooks; fileIndex: number },
    exactSize?: boolean
  ): Promise<FileStream> {
    const stream = new FileStream(
      this.pool,
      {
        segments: file.segments,
        filename: file.filename,
        knownSize,
        exactSize,
      },
      nzb.hash,
      this.options,
      memo,
      holes?.holeHooks
        ? { hooks: holes.holeHooks, fileIndex: holes.fileIndex }
        : undefined
    );
    await stream.open(signal);
    return stream;
  }

  /**
   * Register the streams opened on a handed-out {@link SeekableStream} with
   * this engine's stats (live dashboard gauge + per-stream view). Applied to
   * every stream returned from the public open methods (plain and archive
   * paths alike), while internal per-volume streams stay untracked.
   */
  private track(nzb: Nzb, stream: SeekableStream): SeekableStream {
    return trackSeekableStream(stream, this.stats, nzb.hash, this.liveReaders);
  }

  poolInfo(): PoolInfo {
    return this.pool.poolInfo();
  }

  statsSnapshot(): ProviderStatsSnapshot[] {
    return this.stats.snapshot();
  }

  cacheStats(): CacheStats {
    return this.cache.stats();
  }

  /**
   * True while this engine is doing real work: a read stream is open (even a
   * stalled one, since a paused player fetches nothing), article transfers
   * are on the wire (imports, inspections), or a census is still auditing a
   * release. Counting censuses keeps the registry from evicting an engine
   * mid-shadow; the census max-lifetime cap bounds how long that can pin one.
   * On-wire (not permits held) is deliberate: abandoned fetches parked in a
   * pool queue must not pin the engine open forever; idle eviction is the
   * backstop that clears them.
   */
  isBusy(): boolean {
    return (
      this.stats.activeStreams > 0 ||
      this.pool.downloadsOnWire > 0 ||
      this.liveCensus.size > 0
    );
  }

  /** Whether a read stream is currently open for the given NZB. */
  hasLiveStream(nzbHash: string): boolean {
    return this.stats.hasStreamForHash(nzbHash);
  }

  /**
   * Destroy readers that pushed no bytes for `streamIdleTimeoutMs`.
   */
  private reapIdleReaders(): void {
    if (this.options.streamIdleTimeoutMs <= 0) return;
    reapIdleStreams(
      this.stats,
      this.liveReaders,
      this.options.streamIdleTimeoutMs
    );
  }

  /**
   * Unified live snapshot (tiles + pool + cache + streams).
   */
  liveStats(): EngineLiveStats {
    return {
      fingerprint: this.fingerprint,
      tiles: this.stats.live(),
      pool: this.pool.poolInfo(),
      cache: this.cache.stats(),
      streams: this.stats.liveStreams(),
    };
  }

  /** Drain per-provider deltas since the last call (for DB rollups). */
  drainMetrics(): ProviderMetricDelta[] {
    return this.stats.drain();
  }

  get fingerprint(): string {
    return providerSetFingerprint(
      this.providers,
      appConfig.bootstrap.secretKey
    );
  }

  private touch(): void {
    this.lastUsedAt = Date.now();
  }

  close(): void {
    if (this.purgeTimer) clearInterval(this.purgeTimer);
    // Cancel any shadow census first so its workers stop submitting to the
    // pool being closed (they self-resolve with `complete: false`).
    for (const census of this.liveCensus) census.cancel();
    this.liveCensus.clear();
    // Destroy in-flight readers before  closing the pool so their HTTP
    // pipelines terminate
    const readers = this.liveReaders.size;
    if (readers > 0) {
      logger.debug({ readers }, 'destroying live readers on engine close');
      for (const reader of [...this.liveReaders.values()]) {
        reader.destroy(new Error('usenet engine closed'));
      }
    }
    this.pool.close();
    // Persist the disk index + drain pending writes; keep on-disk files so the
    // cache survives the eviction/restart (do NOT clear()).
    void this.cache.close();
    logger.debug({ fingerprint: this.fingerprint }, 'usenet engine closed');
  }
}

/**
 * One-time cleanup of legacy per-provider segment caches. Earlier builds keyed
 * the cache directory by a provider-set hash (`segments-<hash>/` +
 * `segments-<hash>.index.json`); the cache is now a single stable `segments`
 * namespace, so any `segments-*` leftover is dead weight. Best-effort and
 * silent on a missing cache folder.
 */
async function pruneLegacySegmentCaches(): Promise<void> {
  const root = getCacheFolder();
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    return; // no cache folder yet, nothing to prune
  }
  await Promise.all(
    entries
      .filter(
        (name) =>
          name.startsWith('segments-') &&
          (name.endsWith('.index.json') || !name.includes('.'))
      )
      .map(async (name) => {
        try {
          await rm(join(root, name), { recursive: true, force: true });
          logger.debug({ name }, 'pruned legacy segment cache');
        } catch {
          // ignore: a concurrent process or permissions hiccup
        }
      })
  );
}

/**
 * Caches one {@link UsenetEngine} per provider-set fingerprint so connection
 * pools stay warm across requests, with idle eviction.
 */
export class UsenetEngineRegistry {
  private engines = new Map<string, UsenetEngine>();
  private evictionTimer?: NodeJS.Timeout;

  constructor(private idleEvictMs = 5 * 60_000) {
    this.evictionTimer = setInterval(() => this.evictIdle(), 60_000);
    this.evictionTimer.unref?.();
    void pruneLegacySegmentCaches();
  }

  /** Get-or-create an engine for the given providers + options. */
  get(
    providers: ProviderConfig[],
    options?: Partial<EngineOptions>
  ): UsenetEngine {
    const key = providerSetFingerprint(
      providers,
      appConfig.bootstrap.secretKey
    );
    let engine = this.engines.get(key);
    if (!engine) {
      // NNTP providers are a single global admin config, so any engine under a
      // different fingerprint is stale (e.g. providers were just edited). Close
      // it now instead of waiting for idle eviction, so the shared, stable
      // segment-cache directory only ever has one live writer.
      for (const [k, e] of this.engines) {
        if (k !== key) {
          logger.debug(
            { fingerprint: k },
            'closing stale usenet engine after provider change'
          );
          e.close();
          this.engines.delete(k);
        }
      }
      engine = new UsenetEngine(providers, options);
      this.engines.set(key, engine);
    }
    engine.lastUsedAt = Date.now();
    return engine;
  }

  /**
   * The warm engine for a provider set, or undefined when none is. Unlike
   * {@link get} this neither creates an engine nor refreshes its idle clock.
   */
  peek(providers: ProviderConfig[]): UsenetEngine | undefined {
    return this.engines.get(
      providerSetFingerprint(providers, appConfig.bootstrap.secretKey)
    );
  }

  get size(): number {
    return this.engines.size;
  }

  /** All currently-warm engines (for cross-engine drains/inspection). */
  all(): UsenetEngine[] {
    return [...this.engines.values()];
  }

  private evictIdle(): void {
    const now = Date.now();
    let evicted = 0;
    let anyBusy = false;
    for (const [key, engine] of this.engines) {
      if (engine.isBusy()) {
        engine.lastUsedAt = now;
        anyBusy = true;
        continue;
      }
      if (now - engine.lastUsedAt > this.idleEvictMs) {
        logger.debug(
          { fingerprint: key, idleMs: now - engine.lastUsedAt },
          'evicting idle usenet engine'
        );
        engine.close();
        this.engines.delete(key);
        evicted++;
      }
    }
    // Free the Buffers from the dropped the arena, pools and any lingering session state.
    if (evicted > 0 && !anyBusy) idleGc('engine-evicted');
  }

  /**
   * Close and drop every warm engine WITHOUT stopping the eviction timer (unlike
   * {@link closeAll}, which is for shutdown).
   */
  invalidate(): void {
    for (const engine of this.engines.values()) engine.close();
    this.engines.clear();
  }

  closeAll(): void {
    if (this.evictionTimer) clearInterval(this.evictionTimer);
    for (const engine of this.engines.values()) engine.close();
    this.engines.clear();
  }
}
