import { t } from '@lingui/core/macro';
import { formatBytes, formatSpeed } from '@aiostreams/ui/core/format';
import type { StatsRow } from '@/lib/playback/engine';
import type { SourceInfo } from '@/lib/jellyfin/types';
import { settings, NZB_USER_AGENT } from '@/lib/settings';

/** How a stream an engine serves is doing, the same for any engine behind it. */
export interface StreamStats {
  /** The engine: `torrent` or `usenet`. */
  kind: string;
  state: 'starting' | 'buffering' | 'streaming' | 'struggling' | 'failed';
  waiting: 'sources' | 'connecting' | 'details' | 'sending' | 'data' | null;
  /** Why it looks unable to start or go on, as a code; the engine keeps trying. */
  problem: string | null;
  /** Bytes a second. */
  bitrate: number | null;
  buffered: { bytes: number; seconds: number | null };
  /** Bytes a second. */
  rate: { down: number; up: number };
  /**
   * Peers for a torrent. For usenet, connections: allowed, signed in, and
   * working.
   */
  sources: { known: number; connected: number; sending: number };
  detail: Record<string, unknown>;
}

export interface TorrentRef {
  infoHash: string;
  fileIdx?: number;
  filename?: string;
  sources?: string[];
}

/** A version's torrent, for an engine in the app; none for a version with an address. */
export function torrentRef(source: SourceInfo): TorrentRef | undefined {
  const torrent = source.aiostreams?.torrent;
  if (!torrent) return undefined;
  return {
    infoHash: torrent.infoHash,
    fileIdx: torrent.fileIdx,
    filename: source.aiostreams?.filename,
    sources: torrent.sources,
  };
}

export interface UsenetRef {
  nzbUrl: string;
  servers: string[];
  /** Sent when fetching the NZB. */
  userAgent?: string;
}

export function usenetRef(source: SourceInfo): UsenetRef | undefined {
  const usenet = source.aiostreams?.usenet;
  if (!usenet) return undefined;
  const userAgent = settings.usenet.userAgent.read().trim() || NZB_USER_AGENT;
  return { ...usenet, userAgent };
}

export type EngineSource = { torrent: TorrentRef } | { usenet: UsenetRef };

export function engineSource(source: SourceInfo): EngineSource | undefined {
  const torrent = torrentRef(source);
  if (torrent) return { torrent };
  const usenet = usenetRef(source);
  return usenet ? { usenet } : undefined;
}

export interface FileChoice {
  selector: string;
  name: string;
  size: number;
}

export interface TorrentHealth {
  seeders: number | null;
  leechers: number | null;
  /** How it last went on this device. */
  last?: string;
}

export interface EngineStream {
  /** Where a player reads it once its first bytes are in; rejects when it can't start. */
  ready: Promise<string>;
  /** Stats while listened to. */
  stats(listen: (stats: StreamStats) => void): () => void;
  /** Bytes already read were wrong, so whatever played them should load again. */
  onCorrupt(listen: () => void): () => void;
  close(): void;
}

export interface EngineStreams {
  torrent: boolean;
  usenet: boolean;
  /** `choose` answers a file's selector when the engine can't tell which to play. */
  open(
    source: EngineSource,
    opts: {
      bitrate?: number;
      choose?: (files: FileChoice[]) => Promise<string>;
    }
  ): EngineStream;
  scrape(torrents: TorrentRef[]): Promise<Record<string, TorrentHealth>>;
  /** What the disk cache holds and may hold, emptied first with `clear`. */
  cache(clear: boolean): Promise<{ used: number; limit: number }>;
  /** The network adapters the engines' traffic can be bound to. */
  networks?(): Promise<Network[]>;
  /** Asks for an address's first byte, which an addon's link serves once it has resolved it. */
  probe(url: string, headers?: Record<string, string>): Promise<Probed>;
}

export interface Network {
  name: string;
  addresses: string[];
}

/** The status and whole size of what an address served, else why it failed. */
export interface Probed {
  status: number | null;
  size: number | null;
  error: string | null;
}

/** What the loading screen says a stream waits for. */
export function waitingText(stats: StreamStats | null): string | undefined {
  if (!stats || stats.state !== 'starting') return undefined;
  const usenet = stats.kind === 'usenet';
  switch (stats.waiting) {
    case 'sources':
      return t`Finding peers…`;
    case 'connecting':
      return usenet
        ? t`Connecting to the usenet servers…`
        : t`Connecting to peers…`;
    case 'details':
      return usenet
        ? t`Reading the release…`
        : t`Getting the torrent's details…`;
    case 'sending':
      return t`Waiting for peers to send…`;
    case 'data':
      return t`Downloading the start…`;
    default:
      return undefined;
  }
}

const count = (value: unknown) => (typeof value === 'number' ? value : 0);
const percent = (share: unknown) =>
  typeof share === 'number' ? `${(share * 100).toFixed(1)}%` : '—';

function stateText(stats: StreamStats): string {
  switch (stats.state) {
    case 'starting':
      return waitingText(stats) ?? t`Starting`;
    case 'buffering':
      return t`Buffering`;
    case 'streaming':
      return t`Streaming`;
    case 'struggling':
      return t`Running short of data`;
    case 'failed':
      return t`Failed`;
  }
}

function problemText(problem: string): string {
  switch (problem) {
    case 'noPeers':
      return t`No peers found`;
    case 'noMetadata':
      return t`No peer sent the torrent's details`;
    case 'unavailable':
      return t`No peer has the part being played`;
    case 'noFile':
      return t`The torrent has no such file`;
    case 'corrupt':
      return t`Bytes already played were wrong`;
    case 'closed':
      return t`The stream was closed`;
    case 'refused':
      return t`The usenet servers refused the sign-in`;
    case 'unreachable':
      return t`No usenet server could be reached`;
    case 'damaged':
      return t`Articles the file can't play without are missing`;
    default:
      return problem;
  }
}

/** The player's stats page for a stream an engine serves. */
export function streamRows(stats: StreamStats): StatsRow[] {
  const bytes = formatBytes(stats.buffered.bytes);
  const seconds = Math.round(stats.buffered.seconds ?? 0);
  const rows: StatsRow[] = [{ label: t`State`, value: stateText(stats) }];
  if (stats.problem)
    rows.push({ label: t`Problem`, value: problemText(stats.problem) });
  rows.push(
    ...(stats.kind === 'usenet' ? usenetRows(stats) : torrentRows(stats)),
    {
      label: t`Ahead`,
      value:
        stats.buffered.seconds === null ? bytes : t`${seconds} s (${bytes})`,
    }
  );
  if (stats.bitrate)
    rows.push({ label: t`Bitrate`, value: formatSpeed(stats.bitrate) });
  return rows.concat(
    stats.kind === 'usenet' ? usenetDetail(stats) : torrentDetail(stats)
  );
}

function torrentRows({ sources, rate, detail }: StreamStats): StatsRow[] {
  const { connected, sending, known } = sources;
  const down = formatSpeed(rate.down);
  const downloaded = formatBytes(count(detail.downloaded));
  const up = formatSpeed(rate.up);
  const uploaded = formatBytes(count(detail.uploaded));
  return [
    {
      label: t`Peers`,
      value: t`${connected} connected, ${sending} sending, ${known} known`,
    },
    {
      label: t`Seeds`,
      value: typeof detail.seeds === 'number' ? String(detail.seeds) : '—',
    },
    { label: t`Download`, value: t`${down} (${downloaded} in all)` },
    { label: t`Upload`, value: t`${up} (${uploaded} in all)` },
  ];
}

function torrentDetail({ detail }: StreamStats): StatsRow[] {
  const pieceSize =
    typeof detail.pieceSize === 'number' ? detail.pieceSize : null;
  return [
    { label: t`Piece size`, value: formatBytes(pieceSize) },
    { label: t`Held`, value: percent(detail.held) },
    { label: t`Wasted`, value: percent(detail.wasted) },
    { label: t`Hash failures`, value: String(count(detail.hashFailures)) },
  ];
}

function usenetRows({ sources, rate, detail }: StreamStats): StatsRow[] {
  const { connected, sending, known } = sources;
  const down = formatSpeed(rate.down);
  const received = formatBytes(count(detail.received));
  return [
    {
      label: t`Connections`,
      value: t`${sending} working, ${connected} open, ${known} allowed`,
    },
    { label: t`Download`, value: t`${down} (${received} in all)` },
  ];
}

interface UsenetProvider {
  id: string;
  ready: number;
  allowed: number;
  articles: number;
  missing: number;
  firstByteMs: number | null;
}

function usenetDetail({ detail }: StreamStats): StatsRow[] {
  const rows: StatsRow[] = [];
  if (typeof detail.inFlight === 'number') {
    const inFlight = detail.inFlight;
    const most = count(detail.window);
    rows.push({
      label: t`Read-ahead`,
      value: t`${inFlight} of ${most} articles on the way`,
    });
  }
  rows.push(
    { label: t`Articles`, value: String(count(detail.articles)) },
    { label: t`From the cache`, value: percent(detail.cacheHits) },
    { label: t`Missing data`, value: formatBytes(count(detail.padded)) }
  );
  const providers = Array.isArray(detail.providers)
    ? (detail.providers as UsenetProvider[])
    : [];
  for (const p of providers) {
    const { ready, allowed, articles, missing, firstByteMs } = p;
    const firstByte = firstByteMs === null ? '—' : t`${firstByteMs} ms`;
    rows.push({
      label: p.id,
      value: t`${ready}/${allowed} connected, ${articles} articles, ${missing} missing, first byte ${firstByte}`,
    });
  }
  return rows;
}
