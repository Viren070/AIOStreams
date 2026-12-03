import { readFileSync } from 'node:fs';
import path from 'node:path';
import { config as appConfig } from '../../config/index.js';
import { getDataFolder } from '../../utils/general.js';

/** Sizes in bytes, times in seconds. */
export interface TorrentEngineConfig {
  disk: number;
  memory: number;
  /** No cap when left out. */
  uploadRate?: number;
  seedRatio: number;
  seedTime: number;
  seedCached: boolean;
  /** None when left out. */
  listen?: number;
  mapPort: boolean;
  /** A blocklist file or address. */
  blocklist?: string;
  /** AIOStreams' version. */
  clientVersion?: string;
}

export function torrentEngineConfig(): TorrentEngineConfig {
  const t = appConfig.torrent;
  const port = listenPort();
  const version = appConfig.bootstrap.version;
  return {
    disk: t.cacheSize,
    memory: t.memoryLimit,
    uploadRate: t.uploadLimit > 0 ? t.uploadLimit : undefined,
    seedRatio: t.seedRatio,
    seedTime: t.seedTime,
    seedCached: t.seedCached,
    listen: port > 0 ? port : undefined,
    mapPort: t.mapPort,
    blocklist: t.blocklist ?? undefined,
    clientVersion: version !== 'unknown' ? version : undefined,
  };
}

/** The port in the port file when it holds one, else the setting's. */
export function listenPort(): number {
  const file = appConfig.torrent.portFile;
  if (file) {
    try {
      const port = Number(readFileSync(file, 'utf8').trim());
      if (Number.isInteger(port) && port > 0 && port < 65536) return port;
    } catch {
      // Not written yet; the setting stands in until it is.
    }
  }
  return appConfig.torrent.listenPort;
}

/** Where kept torrents' files are written. */
export function downloadsFolder(): string {
  return path.join(getDataFolder(), 'torrent', 'downloads');
}
