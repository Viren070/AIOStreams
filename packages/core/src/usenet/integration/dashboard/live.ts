import { settingsStore } from '../../../config/index.js';
import {
  UsenetMetricsRepository,
  type UsenetMetricDelta,
} from '../../../db/index.js';
import { streamRegistry } from '../../../stream-sessions/index.js';
import {
  runningUsenetEngine,
  type EngineProviderStatus,
  type UsenetEngineStats,
} from '../../engine/index.js';
import type {
  CacheStats,
  LiveStreamInfo,
  LiveTiles,
  PoolInfo,
  ProviderSetting,
} from './types.js';

/** How old the snapshot may be before a read starts a fresh one. */
const FRESH_MS = 1_000;
/** The span the current rate is measured over. */
const RATE_WINDOW_MS = 3_000;
const MINUTE_MS = 60_000;

interface Sample {
  at: number;
  bytes: number;
  articles: number;
  errors: number;
}

let snapshot:
  { live: LiveTiles; pool: PoolInfo; cache: CacheStats } | undefined;
let refreshedAt = 0;
let refreshing: Promise<void> | undefined;
let samples: Sample[] = [];
let peak = 0;

function configProviders(): ProviderSetting[] {
  return settingsStore.current.usenet?.providers ?? [];
}

/**
 * Live tiles, pool and cache from the running engine, and the usenet streams
 * now. Answers from the last snapshot, starting a fresh one when it is stale,
 * so callers on a timer see figures at most a tick old.
 */
export function getUsenetLiveStats(): {
  live: LiveTiles;
  pool: PoolInfo;
  cache: CacheStats;
  streams: LiveStreamInfo[];
} {
  if (Date.now() - refreshedAt > FRESH_MS) void refresh();
  const current = (snapshot ??= build(undefined));
  const streams = liveStreams();
  return {
    ...current,
    live: { ...current.live, activeStreams: streams.length },
    streams,
  };
}

function refresh(): Promise<void> {
  refreshing ??= (async () => {
    const engine = runningUsenetEngine();
    const stats = await engine?.stats().catch(() => undefined);
    snapshot = build(stats);
    refreshedAt = Date.now();
  })().finally(() => (refreshing = undefined));
  return refreshing;
}

function build(stats: UsenetEngineStats | undefined): {
  live: LiveTiles;
  pool: PoolInfo;
  cache: CacheStats;
} {
  const byId = new Map(stats?.providers.map((p) => [p.id, p]));
  const connections = sum(
    configProviders().filter((c) => c.enabled !== false && !c.isBackup),
    (c) => byId.get(c.id)?.allowed ?? c.maxConnections
  );
  const cap = settingsStore.current.usenet?.maxConcurrentDownloads ?? 0;
  const pool: PoolInfo = {
    providers: configProviders().map((c) => {
      const p = byId.get(c.id);
      const acquired = Math.min(p?.busy ?? 0, p?.ready ?? 0);
      return {
        id: c.id,
        name: c.name,
        state: c.enabled === false ? 'disabled' : (p?.state ?? 'offline'),
        total: p?.open ?? 0,
        idle: (p?.ready ?? 0) - acquired,
        acquired,
        available: Math.max(0, (p?.allowed ?? c.maxConnections) - acquired),
        max: c.maxConnections,
        tripped: p?.tripped ?? false,
        throttled: p !== undefined && p.allowed < c.maxConnections,
        isBackup: c.isBackup ?? false,
        freeSlots: Math.max(
          0,
          (p?.allowed ?? c.maxConnections) - (p?.open ?? 0)
        ),
        // The engine's measure of the last transfers, kept while none run.
        throughput: acquired > 0 ? (p?.rate ?? 0) : 0,
        queued: p?.queued ?? 0,
        lastDialOkAt: ago(p?.signedInMsAgo),
        lastDialError: p?.lastDialError
          ? {
              at: ago(p.dialFailedMsAgo) ?? Date.now(),
              kind: 'dial',
              message: p.lastDialError,
            }
          : undefined,
      };
    }),
    globalDownloadsInUse: sum(stats?.providers, (p) => p.busy),
    globalDownloadMax: cap > 0 ? Math.min(cap, connections) : connections,
    globalDownloadsOnWire: sum(stats?.providers, (p) => p.busy),
    globalDownloadsWaiting: sum(stats?.providers, (p) => p.queued),
  };
  const hits = (stats?.cache.memoryHits ?? 0) + (stats?.cache.diskHits ?? 0);
  const misses = stats?.cache.misses ?? 0;
  const cache: CacheStats = {
    hits,
    misses,
    hitRate: hits + misses > 0 ? hits / (hits + misses) : 0,
    diskBytes: stats?.cache.diskBytes ?? 0,
    diskCount: stats?.cache.diskArticles ?? 0,
    diskHits: stats?.cache.diskHits ?? 0,
  };
  return { live: tiles(stats), pool, cache };
}

/** Rates and last-minute totals from the counters' history. */
function tiles(stats: UsenetEngineStats | undefined): LiveTiles {
  const now = Date.now();
  if (stats) {
    const sample = {
      at: now,
      bytes: sum(stats.providers, (p) => p.bytes),
      articles: sum(stats.providers, (p) => p.articles),
      errors: sum(stats.providers, (p) => p.errors + p.missing),
    };
    // The engine started again: its counters began from zero.
    if (samples.length && sample.bytes < samples[samples.length - 1].bytes) {
      samples = [];
      peak = 0;
    }
    samples.push(sample);
    samples = samples.filter((s) => now - s.at <= MINUTE_MS + FRESH_MS * 5);
  }
  const latest = samples[samples.length - 1];
  const since = (span: number) =>
    samples.find((s) => latest && latest.at - s.at <= span) ?? latest;
  const recent = since(RATE_WINDOW_MS);
  const minute = since(MINUTE_MS);
  const elapsed = latest && recent ? (latest.at - recent.at) / 1000 : 0;
  const rate = elapsed > 0 ? (latest.bytes - recent.bytes) / elapsed : 0;
  peak = Math.max(peak, rate);
  return {
    activeStreams: 0,
    currentBytesPerSec: Math.round(rate),
    peakBytesPerSec: Math.round(peak),
    articlesLastMinute: latest ? latest.articles - minute.articles : 0,
    errorsLastMinute: latest ? latest.errors - minute.errors : 0,
    memoryHeld: stats?.memory.held ?? 0,
    memoryBudget: stats?.memory.budget ?? 0,
    bytesLastMinute: latest ? latest.bytes - minute.bytes : 0,
  };
}

function liveStreams(): LiveStreamInfo[] {
  return streamRegistry
    .snapshot()
    .filter((s) => s.transport === 'usenet' && s.activity === 'streaming')
    .map((s) => ({
      id: s.id,
      nzbHash: s.targetKey.split(':')[1] ?? '',
      filename: s.filename,
      size: s.size,
      start: s.start,
      bytesServed: s.currentBytes,
      bytesPerSec: s.bytesPerSec,
      openedAt: s.startedAt,
    }));
}

function ago(ms: number | null | undefined): number | undefined {
  return ms == null ? undefined : Date.now() - ms;
}

function sum<T>(items: T[] | undefined, value: (item: T) => number): number {
  return items?.reduce((n, item) => n + value(item), 0) ?? 0;
}

/** Counters as of the last drain, per provider; an engine start resets them. */
let drained = new Map<string, EngineProviderStatus>();

/**
 * Fold what each provider did since the last drain into the hourly metrics
 * table. Returns the number of provider deltas persisted.
 */
export async function drainUsenetMetrics(): Promise<number> {
  const stats = await runningUsenetEngine()
    ?.stats()
    .catch(() => undefined);
  if (!stats) return 0;
  const deltas: UsenetMetricDelta[] = [];
  const next = new Map<string, EngineProviderStatus>();
  for (const p of stats.providers) {
    next.set(p.id, p);
    let before = drained.get(p.id);
    if (before && p.articles + p.errors < before.articles + before.errors) {
      before = undefined;
    }
    const delta: UsenetMetricDelta = {
      providerId: p.id,
      articles: p.articles - (before?.articles ?? 0),
      bytes: p.bytes - (before?.bytes ?? 0),
      errors: p.errors - (before?.errors ?? 0),
      missing: p.missing - (before?.missing ?? 0),
      undecodable: p.undecodable - (before?.undecodable ?? 0),
      sumDurationMs: p.fetchMs - (before?.fetchMs ?? 0),
      wallClockMs: p.busyMs - (before?.busyMs ?? 0),
      sumTtfbMs: p.ttfbMs - (before?.ttfbMs ?? 0),
      ttfbSamples: p.ttfbSamples - (before?.ttfbSamples ?? 0),
    };
    if (delta.articles || delta.errors || delta.missing || delta.undecodable) {
      deltas.push(delta);
    }
  }
  drained = next;
  if (deltas.length === 0) return 0;
  await UsenetMetricsRepository.addDeltas(deltas);
  return deltas.length;
}
