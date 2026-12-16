import fs from 'node:fs/promises';
import path from 'node:path';
import { config as appConfig } from '../config/index.js';
import { getCacheFolder, getDataFolder } from '../utils/general.js';
import { downloadsFolder } from '../torrent/engine/settings.js';

/**
 * The settings the program reads when it starts: each engine's route. The
 * rest reach a running engine as its configuration.
 */
const ROUTES = new Set(
  ['usenet', 'torrent'].flatMap((engine) =>
    ['wireguard', 'proxy', 'bind'].map((name) => `${engine}.${name}`)
  )
);

export function restartsEngine(key: string): boolean {
  return key === 'engine.path' || ROUTES.has(key);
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
    ENGINE_TORRENT_WIREGUARD: t.wireguard ?? undefined,
    ENGINE_TORRENT_PROXY: t.proxy ?? undefined,
    ENGINE_TORRENT_BIND: t.bind ?? undefined,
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
