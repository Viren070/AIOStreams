import fs from 'node:fs/promises';
import path from 'node:path';
import { config as appConfig } from '../config/index.js';
import { getCacheFolder, getDataFolder } from '../utils/general.js';
import {
  downloadsFolder,
  listenPort,
  LIVE_SETTINGS,
} from '../torrent/engine/settings.js';

/** Usenet settings the program reads from its environment. */
const USENET_ROUTE = new Set([
  'usenet.wireguard',
  'usenet.proxy',
  'usenet.bind',
]);

/** Whether changing `key` needs the program started again, as it reads it at start. */
export function restartsEngine(key: string): boolean {
  if (key === 'engine.path' || USENET_ROUTE.has(key)) return true;
  return key.startsWith('torrent.') && !LIVE_SETTINGS.has(key);
}

/** Ours, which the program has but for `fatal`. */
export function engineLogLevel(): string {
  const level = appConfig.logging.logLevel;
  return level === 'fatal' ? 'error' : level;
}

/**
 * The program's environment. Its `ENGINE_*` settings come only from here, so
 * a variable of ours with the same name can't reach it unconverted.
 */
export function engineEnvironment(): NodeJS.ProcessEnv {
  const t = appConfig.torrent;
  const u = appConfig.usenet;
  const port = listenPort();
  const env: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('ENGINE_'))
  );
  const set: Record<string, string | undefined> = {
    ENGINE_STATE: path.join(getDataFolder(), 'engine'),
    ENGINE_LOG: engineLogLevel(),
    ENGINE_USENET_CACHE: path.join(getCacheFolder(), 'usenet'),
    ENGINE_USENET_WIREGUARD: u.wireguard ?? undefined,
    ENGINE_USENET_PROXY: u.proxy ?? undefined,
    ENGINE_USENET_BIND: u.bind ?? undefined,
    ENGINE_TORRENT_CACHE: path.join(getCacheFolder(), 'torrent'),
    ENGINE_TORRENT_DOWNLOADS: downloadsFolder(),
    ENGINE_TORRENT_DISK: String(t.cacheSize),
    ENGINE_TORRENT_MEMORY: String(t.memoryLimit),
    ENGINE_TORRENT_UPLOAD:
      t.uploadLimit > 0 ? String(t.uploadLimit) : 'unlimited',
    ENGINE_TORRENT_SEED_RATIO: String(t.seedRatio),
    ENGINE_TORRENT_SEED_TIME: String(t.seedTime),
    ENGINE_TORRENT_SEED_CACHED: t.seedCached ? '1' : undefined,
    ENGINE_TORRENT_LISTEN: port > 0 ? String(port) : undefined,
    ENGINE_TORRENT_MAP_PORT: t.mapPort ? '1' : undefined,
    ENGINE_TORRENT_WIREGUARD: t.wireguard ?? undefined,
    ENGINE_TORRENT_PROXY: t.proxy ?? undefined,
    ENGINE_TORRENT_BIND: t.bind ?? undefined,
    ENGINE_TORRENT_BLOCKLIST: t.blocklist ?? undefined,
  };
  for (const [name, value] of Object.entries(set)) {
    if (value !== undefined) env[name] = value;
  }
  return env;
}

/** Deletes the segment cache the in-process usenet engine kept, which nothing reads now. */
export async function removeOldSegmentCache(): Promise<void> {
  const root = getCacheFolder();
  const names = await fs.readdir(root).catch(() => []);
  await Promise.all(
    names
      .filter(
        (name) =>
          name === 'segments' ||
          name.startsWith('segments-') ||
          name === 'segments.index.json'
      )
      .map((name) =>
        fs.rm(path.join(root, name), { recursive: true, force: true })
      )
  );
}
