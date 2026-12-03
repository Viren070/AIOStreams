import {
  TorrentMetricsRepository,
  type TorrentTraffic,
  type TorrentTrafficBucket,
} from '../../db/index.js';
import { activityWindow, type ActivityWindow } from '../../engine/windows.js';
import type { EngineCache } from '../engine/client.js';
import { runningTorrentEngine } from '../engine/host.js';

const DAY_MS = 86_400_000;
/** The busiest torrents listed, by rate and then by bytes moved. */
const MAX_ROWS = 100;

export interface TorrentActivityRow {
  hash: string;
  name: string;
  size: number | null;
  downRate: number;
  upRate: number;
  /** All time for downloaded torrents, since the program started for the rest. */
  downloaded: number;
  uploaded: number;
  connected: number;
  seeds: number;
  kept: boolean;
  seeding: boolean;
  parked: boolean;
}

export interface TorrentLive {
  downRate: number;
  upRate: number;
  connected: number;
  active: number;
  torrents: number;
  streams: number;
  cache: EngineCache | null;
  items: TorrentActivityRow[];
}

export interface TorrentActivity {
  window: ActivityWindow;
  generatedAt: number;
  bucketMs: number;
  totals: TorrentTraffic;
  throughput: TorrentTrafficBucket[];
  firstSeenAt?: number;
}

/** What the running engine is doing now; undefined while it isn't running. */
export async function getTorrentLive(): Promise<TorrentLive | undefined> {
  const engine = runningTorrentEngine();
  if (!engine) return undefined;
  const [status, torrents] = await Promise.all([
    engine.status(),
    engine.list(),
  ]);
  const items = torrents
    .filter((t) => t.swarm)
    .map((t) => {
      const s = t.swarm!;
      return {
        hash: t.hash,
        name: t.name ?? t.hash,
        size: t.length,
        downRate: s.downRate,
        upRate: s.upRate,
        downloaded: s.kept?.downloaded ?? s.downloaded,
        uploaded: s.kept?.uploaded ?? s.uploaded,
        connected: s.connected,
        seeds: s.seeds,
        kept: s.kept !== null,
        seeding: s.seeding,
        parked: s.parked,
      };
    })
    .sort(
      (a, b) =>
        b.downRate + b.upRate - (a.downRate + a.upRate) ||
        b.downloaded + b.uploaded - (a.downloaded + a.uploaded)
    )
    .slice(0, MAX_ROWS);
  return {
    downRate: status.downRate,
    upRate: status.upRate,
    connected: status.connected,
    active: status.active,
    torrents: status.torrents,
    streams: status.streams,
    cache: status.cache ?? null,
    items,
  };
}

export async function getTorrentActivity(
  window: ActivityWindow
): Promise<TorrentActivity> {
  const { sinceMs, bucketMs } = activityWindow(window);
  const [totals, throughput, firstSeenAt] = await Promise.all([
    TorrentMetricsRepository.total(sinceMs),
    TorrentMetricsRepository.timeSeries(sinceMs, bucketMs),
    TorrentMetricsRepository.firstHour(),
  ]);
  return {
    window,
    generatedAt: Date.now(),
    bucketMs,
    totals,
    throughput,
    firstSeenAt,
  };
}

/** The engine's counters at the last drain. */
let drained: TorrentTraffic | undefined;

/**
 * Folds what the engine moved since the last drain into the hourly table.
 * Returns whether anything was recorded.
 */
export async function drainTorrentMetrics(): Promise<boolean> {
  const status = await runningTorrentEngine()
    ?.status()
    .catch(() => undefined);
  if (typeof status?.downloaded !== 'number') return false;
  const now: TorrentTraffic = {
    downloaded: status.downloaded,
    uploaded: status.uploaded,
    wasted: status.wasted,
    cacheReads: status.cache?.reads ?? 0,
  };
  // The engine started again: its counters began from zero.
  const restarted =
    drained !== undefined &&
    (now.downloaded < drained.downloaded ||
      now.uploaded < drained.uploaded ||
      now.cacheReads < drained.cacheReads);
  const before = restarted ? undefined : drained;
  drained = now;
  const delta: TorrentTraffic = {
    downloaded: now.downloaded - (before?.downloaded ?? 0),
    uploaded: now.uploaded - (before?.uploaded ?? 0),
    wasted: Math.max(0, now.wasted - (before?.wasted ?? 0)),
    cacheReads: now.cacheReads - (before?.cacheReads ?? 0),
  };
  await TorrentMetricsRepository.add(delta);
  return delta.downloaded + delta.uploaded + delta.cacheReads > 0;
}

/** Deletes rollups older than `retentionDays`. Returns rows removed. */
export function pruneTorrentMetrics(retentionDays: number): Promise<number> {
  return TorrentMetricsRepository.pruneOlderThan(
    Date.now() - retentionDays * DAY_MS
  );
}
