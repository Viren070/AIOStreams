import { readFileSync } from 'node:fs';
import path from 'node:path';
import { config as appConfig } from '../../config/index.js';
import { getCacheFolder, getDataFolder } from '../../utils/general.js';

/** Settings that apply without starting the program again. */
export const LIVE_SETTINGS = new Set([
  'torrent.enabled',
  'torrent.seederThreshold',
  'torrent.liveSeeders',
  'torrent.privateTorrents',
]);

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

/**
 * The program's environment. Its `ENGINE_*` settings come only from here, so
 * a variable of ours with the same name can't reach it unconverted.
 */
export function engineEnvironment(): NodeJS.ProcessEnv {
  const t = appConfig.torrent;
  const port = listenPort();
  const env: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('ENGINE_'))
  );
  const set: Record<string, string | undefined> = {
    ENGINE_STATE: path.join(getDataFolder(), 'engine'),
    ENGINE_TORRENT_CACHE: path.join(getCacheFolder(), 'torrent'),
    ENGINE_TORRENT_DOWNLOADS: downloadsFolder(),
    ENGINE_TORRENT_DISK: String(t.cacheSize),
    ENGINE_TORRENT_MEMORY: String(t.memoryLimit),
    ENGINE_TORRENT_UPLOAD: t.uploadLimit > 0 ? String(t.uploadLimit) : 'unlimited',
    ENGINE_TORRENT_SEED_RATIO: String(t.seedRatio),
    ENGINE_TORRENT_SEED_TIME: String(t.seedTime),
    ENGINE_TORRENT_SEED_CACHED: t.seedCached ? '1' : undefined,
    ENGINE_TORRENT_LISTEN: port > 0 ? String(port) : undefined,
    ENGINE_TORRENT_MAP_PORT: t.mapPort ? '1' : undefined,
    ENGINE_TORRENT_WIREGUARD: t.wireguard ?? undefined,
    ENGINE_TORRENT_PROXY: t.proxy ?? undefined,
    ENGINE_TORRENT_BIND: t.bind ?? undefined,
    ENGINE_TORRENT_BLOCKLIST: t.blocklist ?? undefined,
    ENGINE_LOG: 'info',
  };
  for (const [name, value] of Object.entries(set)) {
    if (value !== undefined) env[name] = value;
  }
  return env;
}
