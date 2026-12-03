import { config as appConfig } from '../config/index.js';
import {
  TorrentLibraryRepository,
  UsenetLibraryRepository,
} from '../db/index.js';
import { rescanLinked } from '../arr/link.js';
import type { ArrLink } from '../arr/types.js';
import { runningTorrentEngine } from '../torrent/engine/host.js';
import { removeLibraryTorrent } from '../torrent/integration/library.js';
import { deleteUsenetLibraryEntry } from '../usenet/integration/library.js';

/** Entries of each kind one run deletes at most. */
const BATCH = 200;

/**
 * Deletes the library entries nothing has used within their kind's retention,
 * with what the engines keep of them; torrents still downloading or seeding
 * stay.
 */
export async function pruneLibraries(): Promise<{
  usenet: number;
  torrent: number;
}> {
  const gone: ArrLink[] = [];
  const cutoff = (retention: number) => Date.now() - retention * 1000;

  let usenet = 0;
  const usenetRetention = appConfig.usenet.libraryRetention;
  if (usenetRetention) {
    for (const entry of await UsenetLibraryRepository.unusedSince(
      cutoff(usenetRetention),
      BATCH
    )) {
      await deleteUsenetLibraryEntry(entry.nzbHash);
      if (entry.arrLink) gone.push(entry.arrLink);
      usenet++;
    }
  }

  let torrent = 0;
  const torrentRetention = appConfig.torrent.libraryRetention;
  if (torrentRetention) {
    const engine = runningTorrentEngine();
    for (const entry of await TorrentLibraryRepository.unusedSince(
      cutoff(torrentRetention),
      BATCH
    )) {
      const swarm = (await engine?.get(entry.hash).catch(() => undefined))
        ?.swarm;
      if (swarm?.seeding || (swarm?.kept && !swarm.kept.completed)) continue;
      await removeLibraryTorrent(entry.hash);
      if (entry.arrLink) gone.push(entry.arrLink);
      torrent++;
    }
  }

  await rescanLinked(gone);
  return { usenet, torrent };
}
