import { rm } from 'node:fs/promises';
import path from 'node:path';
import {
  appConfig,
  Cache,
  DiskBackedCache,
  getCacheFolder,
} from '../../utils/index.js';
import type { TorrentMeta } from './fetch.js';

/** How long a private torrent's file, which carries a passkey, stays in memory. */
const PRIVATE_FOR = 10 * 60_000;
const LASTING_FAILURE = 3600;
const BRIEF_FAILURE = 60;

// Shared between replicas: a play can land on another one than its search.
const known = () =>
  Cache.getInstance<string, TorrentMeta>(
    'torrent:known',
    100_000,
    appConfig.bootstrap.redisUri ? 'redis' : 'sql'
  );
const failed = () =>
  Cache.getInstance<string, true>(
    'torrent:fetch-failed',
    10_000,
    appConfig.bootstrap.redisUri ? 'redis' : 'sql'
  );

let files: DiskBackedCache<Buffer> | undefined;
const privateFiles = new Map<string, { file: Buffer; until: number }>();

function fileCache(): DiskBackedCache<Buffer> {
  if (!files) {
    // Parsed metadata from before the shared cache above held it.
    void rm(path.join(getCacheFolder(), 'grab-torrent'), {
      recursive: true,
      force: true,
    }).catch(() => {});
  }
  files ??= new DiskBackedCache<Buffer>({
    name: 'torrent-files',
    dir: getCacheFolder(),
    maxMemBytes: appConfig.builtins.torrent.fileCacheBytes,
    maxDiskBytes: appConfig.builtins.torrent.fileDiskCacheBytes,
    serialize: (b) => b,
    deserialize: (b) => b,
    sizeOf: (b) => b.length,
  });
  return files;
}

export function knownMeta(
  keys: string[]
): Promise<(TorrentMeta | undefined)[]> {
  return keys.length ? known().getMany(keys) : Promise.resolve([]);
}

/** A private torrent's trackers carry a passkey, so they aren't kept. */
export async function rememberMeta(
  key: string,
  meta: TorrentMeta
): Promise<void> {
  const kept = meta.private ? { ...meta, sources: [] } : meta;
  await known().set(key, kept, appConfig.builtins.torrent.metadataCacheTtl);
}

export async function failedLately(key: string): Promise<boolean> {
  return (await failed().get(key)) === true;
}

export async function rememberFailure(
  key: string,
  lasting: boolean
): Promise<void> {
  await failed().set(key, true, lasting ? LASTING_FAILURE : BRIEF_FAILURE);
}

export async function storedFile(hash: string): Promise<Buffer | undefined> {
  const held = privateFiles.get(hash);
  if (held) {
    if (held.until > Date.now()) return held.file;
    privateFiles.delete(hash);
  }
  return fileCache().getAsync(hash);
}

export function storeFile(
  hash: string,
  file: Buffer,
  isPrivate: boolean
): void {
  if (!isPrivate) {
    fileCache().set(hash, file);
    return;
  }
  const now = Date.now();
  for (const [key, held] of privateFiles) {
    if (held.until <= now) privateFiles.delete(key);
  }
  privateFiles.set(hash, { file, until: now + PRIVATE_FOR });
}
