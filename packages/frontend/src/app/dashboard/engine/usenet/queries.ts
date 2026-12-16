import React from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';

export type UsenetWindow = '24h' | '7d' | '30d' | 'all';

/** Sentinel sent back in place of an unchanged provider password. */
export const PROVIDER_SECRET_MASK = '__stored__';

export type ProviderState =
  | 'online'
  | 'connecting'
  | 'offline'
  | 'auth_failed'
  | 'disabled';

export interface LiveTiles {
  activeStreams: number;
  currentBytesPerSec: number;
  peakBytesPerSec: number;
  articlesLastMinute: number;
  errorsLastMinute: number;
  memoryHeld: number;
  memoryBudget: number;
  bytesLastMinute: number;
}

export interface ProviderPoolInfo {
  id: string;
  name?: string;
  state: ProviderState;
  total: number;
  idle: number;
  acquired: number;
  available: number;
  max: number;
  tripped: boolean;
  throttled: boolean;
  isBackup: boolean;
  freeSlots: number;
  throughput: number;
  /** Requests waiting in the pool's queues (not yet on a connection). */
  queued: number;
  /** Epoch ms of the last successful dial; undefined if never dialed. */
  lastDialOkAt?: number;
  /** Most recent failed dial attempt (not cleared by later successes). */
  lastDialError?: { at: number; kind: string; message: string };
}

export interface PoolInfo {
  providers: ProviderPoolInfo[];
  globalDownloadsInUse: number;
  globalDownloadMax: number;
  /** In-use permits whose transfer has actually started on a connection. */
  globalDownloadsOnWire: number;
  /** Fetches still waiting for a semaphore permit (e.g. prefetch bursts). */
  globalDownloadsWaiting: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  hitRate: number;
  diskBytes: number;
  diskCount: number;
  diskHits: number;
}

export interface ProviderLiveInfo {
  state: ProviderState;
  active: number;
  idle: number;
  total: number;
  max: number;
  available: number;
  tripped: boolean;
}

export interface UsenetProviderStatRow {
  id: string;
  name?: string;
  host: string;
  enabled: boolean;
  isBackup: boolean;
  priority: number;
  live: ProviderLiveInfo;
  articles: number;
  bytes: number;
  errors: number;
  missing: number;
  undecodable: number;
  avgLatencyMs: number | null;
  avgArticleMs: number;
  avgBytesPerSec: number;
  errorRate: number;
  missRate: number;
  undecodableRate: number;
  articleShare: number;
  removed: boolean;
}

export interface UsenetThroughputPoint {
  bucketMs: number;
  articles: number;
  bytes: number;
  errors: number;
  missing: number;
  undecodable: number;
  avgLatencyMs: number | null;
  avgBytesPerSec: number;
}

/** Per-indexer grab aggregates over the window (import-time outcomes only). */
export interface UsenetIndexerStatRow {
  indexer: string;
  grabs: number;
  ok: number;
  degraded: number;
  failed: number;
  failedMissing: number;
  failedFetch: number;
  fetchAuth: number;
  fetchLimited: number;
  successRate: number;
  grabShare: number;
  avgGrabMs: number | null;
  avgImportMs: number | null;
  lastError?: { status?: number; message: string; atMs: number };
}

export interface UsenetStatsOverview {
  window: UsenetWindow;
  generatedAt: number;
  bucketMs: number;
  live: LiveTiles;
  pool: PoolInfo;
  cache: CacheStats;
  totals: {
    articles: number;
    bytes: number;
    errors: number;
    missing: number;
    undecodable: number;
    avgLatencyMs: number | null;
    avgArticleMs: number;
    avgBytesPerSec: number;
  };
  providers: UsenetProviderStatRow[];
  indexers: UsenetIndexerStatRow[];
  throughput: UsenetThroughputPoint[];
  firstSeenAt?: number;
}

/** One in-flight read stream for the live "Streams" view. */
export interface LiveStreamInfo {
  id: string;
  nzbHash: string;
  filename?: string;
  size: number;
  start: number;
  bytesServed: number;
  bytesPerSec: number;
  openedAt: number;
}

export interface LiveStats {
  live: LiveTiles;
  pool: PoolInfo;
  cache: CacheStats;
  streams: LiveStreamInfo[];
  /**
   * The server's sampling interval, present only on streamed frames.
   */
  tickMs?: number;
}

/** Ease window when no frame has arrived yet. */
export const LIVE_FRAME_FALLBACK_MS = 500;

/** How long the UI should take to ease from the last live frame to this one. */
export function liveFrameMs(d: LiveStats | undefined): number {
  return d?.tickMs ?? LIVE_FRAME_FALLBACK_MS;
}

export interface MaskedProvider {
  id: string;
  name?: string;
  host: string;
  port: number;
  tls: boolean;
  tlsSkipVerify?: boolean;
  username?: string;
  maxConnections: number;
  pipelineDepth?: number;
  priority: number;
  isBackup?: boolean;
  enabled?: boolean;
  hasPassword: boolean;
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
  code?: string;
}

export interface ProviderSpeedTestResult {
  ok: boolean;
  bytesPerSec?: number;
  bytes?: number;
  durationMs?: number;
  segments?: number;
  pipelineDepth?: number;
  connections?: number;
  error?: string;
  code?: string;
}

const ROOT = ['dashboard', 'usenet'] as const;

export type UsenetStatsResetTarget = 'providers' | 'indexers' | 'all';

export interface UsenetStatsResetInput {
  target: UsenetStatsResetTarget;
  /** Provider id or indexer label; omit to reset every row of that kind. */
  id?: string;
  /** Inclusive lower bound on the hour bucket. */
  sinceMs?: number;
  /** Report what would be removed without removing it. */
  dryRun?: boolean;
}

export interface UsenetStatsResetResult {
  dryRun: boolean;
  providerRows: number;
  providerArticles: number;
  providerBytes: number;
  indexerRows: number;
  indexerGrabs: number;
  lastErrorRows: number;
}

export function useUsenetStats(window: UsenetWindow) {
  return useQuery({
    queryKey: [...ROOT, 'stats', window],
    queryFn: () =>
      api<UsenetStatsOverview>(`/dashboard/usenet/stats?window=${window}`),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

const LIVE_QUERY_KEY = [...ROOT, 'live'] as const;

/**
 * The live stream is shared: `useUsenetLive` can mount in more than one place,
 * and browsers cap concurrent connections per host, so refcount a single
 * EventSource instead of opening one per consumer.
 */
let liveSource: EventSource | null = null;
let liveRefs = 0;

function subscribeLive(qc: QueryClient): () => void {
  liveRefs++;
  if (!liveSource) {
    liveSource = new EventSource('/api/v1/dashboard/usenet/live/stream', {
      withCredentials: true,
    });
    // Browsers auto-reconnect SSE on transient errors; nothing to do on error.
    liveSource.onmessage = (e) => {
      try {
        qc.setQueryData(LIVE_QUERY_KEY, JSON.parse(e.data) as LiveStats);
      } catch {
        /* ignore a malformed frame */
      }
    };
  }
  return () => {
    if (--liveRefs > 0) return;
    liveSource?.close();
    liveSource = null;
  };
}

export function useUsenetLive(enabled = true) {
  const qc = useQueryClient();
  React.useEffect(() => {
    if (!enabled) return;
    return subscribeLive(qc);
  }, [qc, enabled]);
  return useQuery({
    queryKey: LIVE_QUERY_KEY,
    queryFn: () => api<LiveStats>('/dashboard/usenet/live'),
    staleTime: Infinity,
    enabled,
  });
}

export function useUsenetGlance() {
  return useQuery({
    queryKey: [...ROOT, 'live', 'glance'] as const,
    queryFn: () => api<LiveStats>('/dashboard/usenet/live'),
    staleTime: 5_000,
    refetchInterval: 10_000,
  });
}

/**
 * Wipe recorded rollups.
 */
export function useResetUsenetStats() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UsenetStatsResetInput) =>
      api<UsenetStatsResetResult>('POST /dashboard/usenet/stats/reset', {
        body: { confirm: true, ...input },
      }),
    onSuccess: (_data, input) => {
      if (!input.dryRun) qc.invalidateQueries({ queryKey: [...ROOT, 'stats'] });
    },
  });
}

export function useUsenetProviders() {
  return useQuery({
    queryKey: [...ROOT, 'providers'],
    queryFn: () =>
      api<{ providers: MaskedProvider[] }>('/dashboard/usenet/providers'),
    staleTime: 10_000,
  });
}

export function useSaveProviders() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (providers: unknown[]) =>
      api<{ providers: MaskedProvider[] }>('PUT /dashboard/usenet/providers', {
        body: { providers },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...ROOT, 'providers'] });
      qc.invalidateQueries({ queryKey: [...ROOT, 'stats'] });
    },
  });
}

export function useTestProvider() {
  return useMutation({
    mutationFn: (provider: Record<string, unknown>) =>
      api<ProviderTestResult>('POST /dashboard/usenet/providers/test', {
        body: provider,
      }),
  });
}

export function useSpeedTestProvider() {
  return useMutation({
    mutationFn: (id: string) =>
      api<ProviderSpeedTestResult>(
        `POST /dashboard/usenet/providers/${encodeURIComponent(id)}/speedtest`
      ),
  });
}
