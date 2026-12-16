import {
  TorrentLibraryRepository,
  UsenetLibraryRepository,
} from '../db/index.js';
import { createLogger } from '../logging/logger.js';

const logger = createLogger('engine/use');

/** Library retention counts days, so one write an hour is plenty. */
const EVERY_MS = 60 * 60_000;

const marked = new Map<string, number>();

/** Marks a library entry used now: a player or the share opened one of its files. */
export function noteLibraryUse(kind: 'usenet' | 'torrent', hash: string): void {
  const key = `${kind}:${hash}`;
  const now = Date.now();
  if (now - (marked.get(key) ?? 0) < EVERY_MS) return;
  marked.set(key, now);
  for (const [k, at] of marked) {
    if (now - at >= EVERY_MS) marked.delete(k);
  }
  const touch =
    kind === 'usenet'
      ? UsenetLibraryRepository.touch(hash)
      : TorrentLibraryRepository.touch(hash);
  touch.catch((err) =>
    logger.debug({ kind, hash, err: (err as Error).message }, 'use not noted')
  );
}
