import { appConfig } from '../../utils/index.js';
import { TorrentLibraryRepository } from '../../db/index.js';
import { runningTorrentEngine } from '../engine/host.js';
import type { EngineStatus } from '../engine/client.js';
import { listenPort } from '../engine/settings.js';

/** The torrent engine as a whole: what it is doing and where peers reach it. */
export interface TorrentOverview {
  enabled: boolean;
  /** Null while the engine isn't running. */
  status: EngineStatus | null;
  /** 0 when it doesn't listen. */
  listenPort: number;
  /** Library torrents downloaded whole, and how many of them seed now. */
  kept: number;
  seeding: number;
}

/** Read from the engine while it runs; never starts it. */
export async function torrentOverview(): Promise<TorrentOverview> {
  const t = appConfig.torrent;
  const engine = runningTorrentEngine();
  const [status, listed, kept] = await Promise.all([
    engine?.status().catch(() => null) ?? null,
    engine?.list().catch(() => []) ?? [],
    TorrentLibraryRepository.kept(),
  ]);
  return {
    enabled: t.enabled,
    status,
    listenPort: t.listenPort > 0 || t.portFile ? listenPort() : 0,
    kept: kept.length,
    seeding: listed.filter((torrent) => torrent.swarm?.seeding).length,
  };
}
