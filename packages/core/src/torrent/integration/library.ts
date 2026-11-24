import { appConfig } from '../../utils/index.js';
import {
  TorrentLibraryRepository,
  type TorrentLibraryEntry,
} from '../../db/index.js';
import { torrentEngine } from '../engine/host.js';
import type { EngineStatus, EngineSwarm } from '../engine/client.js';
import { listenPort } from '../engine/settings.js';

export interface LibraryTorrent extends Omit<
  TorrentLibraryEntry,
  'files' | 'sources' | 'torrentFile'
> {
  files: number;
  /** What the engine reports of it, while it has it. */
  swarm?: EngineSwarm;
}

export interface TorrentOverview {
  enabled: boolean;
  /** Null while the engine isn't running. */
  status: EngineStatus | null;
  /** What its traffic goes through: a proxy's host, an interface, or neither. */
  proxy: string | null;
  bind: string | null;
  listenPort: number;
  torrents: LibraryTorrent[];
}

export async function torrentOverview(): Promise<TorrentOverview> {
  const t = appConfig.torrent;
  const engine = await torrentEngine();
  const [status, listed, entries] = await Promise.all([
    engine?.status().catch(() => null) ?? null,
    engine?.list().catch(() => []) ?? [],
    TorrentLibraryRepository.list(),
  ]);
  const swarms = new Map(listed.map((e) => [e.hash, e.swarm ?? undefined]));
  return {
    enabled: t.enabled,
    status,
    proxy: t.proxy ? new URL(t.proxy).host : null,
    bind: t.bind,
    listenPort: t.listenPort > 0 || t.portFile ? listenPort() : 0,
    torrents: entries.map(
      ({ files, sources: _s, torrentFile: _f, ...entry }) => ({
        ...entry,
        files: files.length,
        swarm: swarms.get(entry.hash),
      })
    ),
  };
}

export interface TorrentDetails extends Omit<
  TorrentLibraryEntry,
  'torrentFile'
> {
  swarm?: EngineSwarm;
}

export async function torrentDetails(
  hash: string
): Promise<TorrentDetails | undefined> {
  const id = hash.toLowerCase();
  const [entry, engine] = await Promise.all([
    TorrentLibraryRepository.get(id),
    torrentEngine(),
  ]);
  if (!entry) return undefined;
  const { torrentFile: _f, ...rest } = entry;
  const swarm = await engine?.get(id).catch(() => undefined);
  return { ...rest, swarm: swarm?.swarm ?? undefined };
}

/** Takes it out of the library and deletes what the engine holds of it. */
export async function removeLibraryTorrent(hash: string): Promise<void> {
  const id = hash.toLowerCase();
  const engine = await torrentEngine();
  await engine?.remove(id, true).catch(() => {});
  await TorrentLibraryRepository.remove(id);
}
