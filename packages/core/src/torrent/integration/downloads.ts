import { appConfig, createLogger, makeRequest } from '../../utils/index.js';
import {
  TorrentLibraryRepository,
  type TorrentLibraryEntry,
} from '../../db/index.js';
import { extractTrackersFromMagnet } from '../../builtins/utils/debrid.js';
import { featureFiles } from '../../debrid/utils.js';
import { engineNotRunning } from '../../engine/index.js';
import {
  probeLibraryFiles,
  probesOn,
  queueTorrentProbe,
} from '../../media-info/play.js';
import { onTorrentEngineStart, torrentEngine } from '../engine/host.js';
import type { TorrentEngine } from '../engine/client.js';
import {
  isReady,
  removeLibraryTorrent,
  saveTorrent,
  torrentFiles,
  type ReadyTorrent,
} from './library.js';
import {
  condemnTorrentDownload,
  onTorrentDownloadReady,
} from './arr-bridge.js';

async function queueTorrentProbes(entry: TorrentLibraryEntry): Promise<void> {
  if (!probesOn('library')) return;
  await probeLibraryFiles(
    featureFiles(torrentFiles(entry.files)),
    (file) =>
      queueTorrentProbe(
        {
          hash: entry.hash,
          fileIndex: file.index,
          filename: file.name,
          sources: entry.sources.length ? entry.sources : undefined,
        },
        'library'
      ),
    async () =>
      (await TorrentLibraryRepository.get(entry.hash).catch(() => undefined))
        ?.status === 'ready'
  );
}

const logger = createLogger('torrent/downloads');

/**
 * Torrents added on the dashboard or handed over by an arr through the
 * qBittorrent API. One is listed as soon as it is added, then waits for a
 * peer to send its metadata; past the deadline it fails, and an arr is asked
 * to replace it. Like every library torrent it is streamed from its swarm,
 * never downloaded, unless it is kept.
 */

/** How long a torrent may wait for its metadata, counted from when it was added. */
const METADATA_DEADLINE_MS = 10 * 60_000;
/** One wait on the engine, which answers as soon as the metadata arrives. */
const METADATA_WAIT_MS = 60_000;
/** Between tries while the engine isn't running. */
const ENGINE_RETRY_MS = 30_000;
const TORRENT_FILE_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

const watching = new Set<string>();

/** The `.torrent` a link serves, or the magnet it redirects to. */
async function fetchTorrentLink(
  url: string
): Promise<{ magnet: string } | { file: Buffer }> {
  for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
    const res = await makeRequest(url, {
      timeout: TORRENT_FILE_TIMEOUT_MS,
      context: 'torrent_grabs',
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) break;
      if (location.startsWith('magnet:')) return { magnet: location };
      url = new URL(location, url).toString();
      continue;
    }
    if (!res.ok) throw new Error(`the .torrent link answered ${res.status}`);
    return { file: Buffer.from(await res.arrayBuffer()) };
  }
  throw new Error('the .torrent link redirected too often');
}

async function engineOrThrow(): Promise<TorrentEngine> {
  const engine = await torrentEngine();
  if (!engine) throw new Error(engineNotRunning('torrent'));
  return engine;
}

/**
 * Adds a torrent: a magnet, an info hash, a `.torrent` link or the file
 * itself. Resolves once it is in the library; its metadata may come later.
 */
export async function addTorrentDownload(input: {
  link?: string;
  file?: Buffer;
  origin: 'dashboard' | 'qbittorrent';
  category?: string;
  owner?: string;
}): Promise<TorrentLibraryEntry> {
  const engine = await engineOrThrow();
  let { link, file } = input;
  if (link && /^https?:/i.test(link)) {
    const fetched = await fetchTorrentLink(link);
    link = 'magnet' in fetched ? fetched.magnet : undefined;
    file = 'file' in fetched ? fetched.file : file;
  }
  if (!link && !file) throw new Error('nothing to add');
  const torrent = file
    ? await engine.addFile(file, 0)
    : await engine.add({ source: link! }, 0);
  await TorrentLibraryRepository.addDownload({
    hash: torrent.hash,
    name: torrent.name ?? torrent.hash,
    sources: link?.startsWith('magnet:') ? extractTrackersFromMagnet(link) : [],
    origin: input.origin,
    category: input.category,
    owner: input.owner,
  });
  if (isReady(torrent)) await ready(engine, torrent, file);
  else void watch(torrent.hash);
  return (await TorrentLibraryRepository.get(torrent.hash))!;
}

/** Its metadata arrived: into the library, unless private ones are off. */
async function ready(
  engine: TorrentEngine,
  torrent: ReadyTorrent,
  file?: Buffer
): Promise<void> {
  const entry = await TorrentLibraryRepository.get(torrent.hash);
  if (!entry) return;
  if (torrent.private && !appConfig.torrent.privateTorrents) {
    await fail(entry, 'private torrents are off');
    return;
  }
  const saved = await saveTorrent(engine, torrent, {
    sources: entry.sources,
    file,
    origin: entry.origin,
  });
  onTorrentDownloadReady(saved);
  if (saved.origin === 'dashboard') void queueTorrentProbes(saved);
}

async function fail(entry: TorrentLibraryEntry, reason: string): Promise<void> {
  logger.info({ hash: entry.hash, name: entry.name, reason }, 'torrent failed');
  await TorrentLibraryRepository.markFailed(entry.hash, reason);
  const engine = await torrentEngine();
  await engine?.remove(entry.hash, true).catch(() => {});
  condemnTorrentDownload(entry.hash);
}

/** Waits for a torrent's metadata until it arrives or the deadline passes. */
async function watch(hash: string): Promise<void> {
  if (watching.has(hash)) return;
  watching.add(hash);
  try {
    for (;;) {
      const entry = await TorrentLibraryRepository.get(hash);
      if (entry?.status !== 'metadata') return;
      const left = entry.addedAt + METADATA_DEADLINE_MS - Date.now();
      if (left <= 0) {
        await fail(entry, "no peers sent the torrent's details");
        return;
      }
      const engine = await torrentEngine();
      if (!engine) {
        await new Promise((r) =>
          setTimeout(r, Math.min(left, ENGINE_RETRY_MS))
        );
        continue;
      }
      const torrent = await engine.add(
        { source: hash, sources: entry.sources },
        Math.min(left, METADATA_WAIT_MS)
      );
      if (isReady(torrent)) {
        await ready(engine, torrent);
        return;
      }
    }
  } catch (err) {
    logger.warn({ hash, err }, 'waiting for torrent metadata failed');
  } finally {
    watching.delete(hash);
  }
}

/**
 * A failed torrent waits for its metadata again; a ready one is probed where
 * its files lack media info.
 */
export async function requeueTorrent(hash: string): Promise<void> {
  const entry = await TorrentLibraryRepository.get(hash);
  if (!entry) throw new Error('No torrent in the library has that hash');
  await engineOrThrow();
  if (entry.status === 'ready') {
    void queueTorrentProbes(entry);
    return;
  }
  await TorrentLibraryRepository.retry(hash);
  void watch(hash);
}

// The program forgets torrents when it starts again; the waits resume.
onTorrentEngineStart(() => {
  void TorrentLibraryRepository.waitingForMetadata()
    .then((entries) => entries.forEach((e) => void watch(e.hash)))
    .catch((err) => logger.warn({ err }, 'failed to resume metadata waits'));
});

/**
 * What a download client's "remove" means for a torrent: a ready one is hidden,
 * as the arr's links point into `by-id/`, unless the arr copied its files out;
 * a protected one is always hidden.
 */
export async function retireTorrentDownload(
  hash: string,
  opts: { deleteFiles: boolean }
): Promise<'deleted' | 'hidden' | 'missing'> {
  const entry = await TorrentLibraryRepository.get(hash);
  if (!entry) return 'missing';
  const copied = appConfig.arr.importMode === 'content' && opts.deleteFiles;
  if ((entry.status !== 'ready' || copied) && !entry.protected) {
    await removeLibraryTorrent(hash);
    return 'deleted';
  }
  await TorrentLibraryRepository.setHidden(hash, true);
  return 'hidden';
}
