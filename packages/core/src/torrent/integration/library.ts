import path from 'node:path';
import {
  TorrentLibraryRepository,
  type TorrentLibraryEntry,
  type TorrentLibraryFile,
  type TorrentLibraryOrigin,
} from '../../db/index.js';
import { DebridError } from '../../debrid/base.js';
import { featureFiles } from '../../debrid/utils.js';
import { torrentEngine } from '../engine/host.js';
import type {
  EngineFile,
  EngineSwarm,
  EngineTorrent,
  TorrentEngine,
} from '../engine/client.js';
import { engineStreamPath } from '../../engine/urls.js';
import { encodeTorrentStreamToken } from './tokens.js';

/** A torrent whose metadata the engine has. */
export type ReadyTorrent = EngineTorrent & { files: EngineFile[] };

export function isReady(torrent: EngineTorrent): torrent is ReadyTorrent {
  return torrent.files !== null;
}

/** How long an export waits for a torrent the engine has to add back. */
const EXPORT_WAIT_MS = 20_000;

/**
 * Puts a torrent whose metadata arrived in the library. Private torrents are
 * always kept, so they download whole and seed to the goals.
 */
export async function saveTorrent(
  engine: TorrentEngine,
  torrent: ReadyTorrent,
  opts: {
    sources: string[];
    /** The `.torrent` it was added from, which a private one restarts from. */
    file?: Buffer;
    owner?: string;
    origin?: TorrentLibraryOrigin;
  }
): Promise<TorrentLibraryEntry> {
  const isPrivate = torrent.private === true;
  await TorrentLibraryRepository.save({
    hash: torrent.hash,
    name: torrent.name ?? torrent.hash,
    size: torrent.length ?? 0,
    files: torrent.files.map((f) => ({
      index: f.index,
      path: f.path,
      size: f.length,
    })),
    sources: opts.sources,
    private: isPrivate,
    kept: isPrivate,
    torrentFile: isPrivate ? opts.file?.toString('base64') : undefined,
    owner: opts.owner,
    origin: opts.origin,
  });
  const entry = (await TorrentLibraryRepository.get(torrent.hash))!;
  if (entry.kept) await engine.keep(entry.hash);
  return entry;
}

/** Adds a library torrent to the engine, from its `.torrent` when it has one. */
export async function addToEngine(
  engine: TorrentEngine,
  entry: TorrentLibraryEntry,
  waitMs: number,
  keep = false
): Promise<EngineTorrent> {
  return entry.torrentFile
    ? engine.addFile(Buffer.from(entry.torrentFile, 'base64'), waitMs, {
        keep,
      })
    : engine.add({ source: entry.hash, sources: entry.sources }, waitMs, {
        keep,
      });
}

/** A torrent's files as the shared file helpers take them. */
export function torrentFiles(files: TorrentLibraryFile[]) {
  return files.map((f) => ({
    index: f.index,
    name: path.posix.basename(f.path),
    path: f.path,
    size: f.size,
  }));
}

export function torrentMagnet(
  entry: Pick<TorrentLibraryEntry, 'hash' | 'name' | 'sources'>
): string {
  const params = [`xt=urn:btih:${entry.hash}`];
  if (entry.name && entry.name !== entry.hash) {
    params.push(`dn=${encodeURIComponent(entry.name)}`);
  }
  for (const source of entry.sources) {
    const url = source.replace(/^tracker:/, '');
    if (url.includes('://')) params.push(`tr=${encodeURIComponent(url)}`);
  }
  return `magnet:?${params.join('&')}`;
}

function failure(
  message: string,
  statusCode: number,
  code: DebridError['code']
): DebridError {
  return new DebridError(message, {
    statusCode,
    statusText: message,
    code,
    headers: {},
    body: null,
    type: 'api_error',
  });
}

/**
 * Downloads a torrent whole and seeds it, or goes back to streaming it, which
 * deletes what was downloaded. One waiting for its metadata is kept once that
 * arrives.
 */
export async function setTorrentKept(
  hash: string,
  keep: boolean
): Promise<void> {
  const entry = await TorrentLibraryRepository.get(hash.toLowerCase());
  if (!entry) {
    throw failure('No torrent in the library has that hash', 404, 'NOT_FOUND');
  }
  if (entry.private && !keep) {
    throw failure(
      'A private torrent is always downloaded whole',
      409,
      'CONFLICT'
    );
  }
  if (entry.kept === keep) return;
  const engine = await torrentEngine();
  if (engine && entry.status === 'ready') {
    if (keep) {
      await addToEngine(engine, entry, 0);
      await engine.keep(entry.hash);
    } else {
      // Gone from the engine with its files; the next stream adds it back.
      await engine.remove(entry.hash, true);
    }
  }
  await TorrentLibraryRepository.setKept(entry.hash, keep);
}

/** The `.torrent` to save: a private one's own, else the engine's metadata. */
export async function exportTorrentFile(
  hash: string
): Promise<{ filename: string; file: Buffer } | undefined> {
  const entry = await TorrentLibraryRepository.get(hash.toLowerCase());
  if (!entry || entry.status !== 'ready') return undefined;
  const filename = `${entry.name.replace(/[\\/]/g, '_')}.torrent`;
  if (entry.torrentFile) {
    return { filename, file: Buffer.from(entry.torrentFile, 'base64') };
  }
  const engine = await torrentEngine();
  if (!engine) return undefined;
  let file = await engine.metainfo(entry.hash);
  if (!file) {
    await addToEngine(engine, entry, EXPORT_WAIT_MS);
    file = await engine.metainfo(entry.hash);
  }
  return file ? { filename, file } : undefined;
}

/**
 * A stream URL for one of a library torrent's files: the one given, or its
 * only feature file. Relative, for the dashboard on the same origin.
 */
export async function torrentFileUrl(
  hash: string,
  opts: { index?: number; owner?: string; download?: boolean }
): Promise<{ url: string; filename: string } | undefined> {
  const entry = await TorrentLibraryRepository.get(hash.toLowerCase());
  if (!entry || entry.status !== 'ready') return undefined;
  const files = torrentFiles(entry.files);
  const features = featureFiles(files);
  const file =
    opts.index !== undefined
      ? files.find((f) => f.index === opts.index)
      : features.length === 1
        ? features[0]
        : undefined;
  if (!file) return undefined;
  const token = encodeTorrentStreamToken({
    hash: entry.hash,
    fileIndex: file.index,
    filename: file.name,
    sources: entry.sources.length ? entry.sources : undefined,
    owner: opts.owner,
  });
  const url = engineStreamPath(token, file.name);
  return {
    url: opts.download ? `${url}?download=1` : url,
    filename: file.name,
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

/** Every unprotected torrent out of the library, and out of the engine with its files. */
export async function clearTorrentLibrary(): Promise<void> {
  const engine = await torrentEngine();
  if (engine) {
    for (const hash of await TorrentLibraryRepository.unprotectedHashes()) {
      await engine.remove(hash, true).catch(() => {});
    }
  }
  await TorrentLibraryRepository.clearUnprotected();
}
