import type { appConfig } from '../../../utils/index.js';

/** A provider as the settings hold it. */
export type ProviderSetting = (typeof appConfig.usenet.providers)[number];

export type ProviderState =
  | 'online'
  | 'connecting'
  | 'offline'
  | 'auth_failed'
  | 'disabled';

/** Live per-provider connection info for the dashboard + ordering. */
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
  queued: number;
  lastDialOkAt?: number;
  lastDialError?: { at: number; kind: string; message: string };
}

export interface PoolInfo {
  providers: ProviderPoolInfo[];
  /** Commands on the wire across providers. */
  globalDownloadsInUse: number;
  globalDownloadMax: number;
  globalDownloadsOnWire: number;
  /** Work waiting for a connection. */
  globalDownloadsWaiting: number;
}

/** Live, recent-window counters for the dashboard "now" tiles. */
export interface LiveTiles {
  /** Usenet streams moving bytes now. */
  activeStreams: number;
  /** Download rate over a short trailing window, bytes/second. */
  currentBytesPerSec: number;
  /** Highest rate seen since the engine started. */
  peakBytesPerSec: number;
  /** Successful article fetches in the last 60s. */
  articlesLastMinute: number;
  /** Errors (transient + missing) in the last 60s. */
  errorsLastMinute: number;
  /** Bytes the engine's memory pool holds, and the most it may; 0 while it isn't running. */
  memoryHeld: number;
  memoryBudget: number;
  /** Bytes downloaded in the last 60s. */
  bytesLastMinute: number;
}

/** One usenet stream for the dashboard's live "Streams" view. */
export interface LiveStreamInfo {
  id: string;
  /** Content hash of the release being streamed (links to the library entry). */
  nzbHash: string;
  filename?: string;
  /** Size of the streamed file in bytes (0 when unknown). */
  size: number;
  /** Byte offset the newest read began at. */
  start: number;
  /** Bytes sent by the newest read. */
  bytesServed: number;
  bytesPerSec: number;
  /** Epoch ms when the stream started. */
  openedAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  /** hits / (hits + misses); 0 when never asked. */
  hitRate: number;
  diskBytes: number;
  diskCount: number;
  /** Subset of hits served from the disk cache. */
  diskHits: number;
}
