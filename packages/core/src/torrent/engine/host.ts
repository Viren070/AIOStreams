import { spawn } from 'node:child_process';
import { unwatchFile, watchFile } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { config as appConfig, subscribeToConfig } from '../../config/index.js';
import { createLogger } from '../../logging/logger.js';
import { TorrentEngine } from './client.js';
import { engineEnvironment, listenPort, LIVE_SETTINGS } from './settings.js';

const logger = createLogger('torrent');

const START_TIMEOUT = 10_000;
const RETRY_AFTER = 60_000;
const PORT_FILE_CHECK = 30_000;

let current: Promise<TorrentEngine | undefined> | undefined;
let running: TorrentEngine | undefined;
let unavailableUntil = 0;
let watching = false;
let portFile: string | undefined;
const startedListeners = new Set<(engine: TorrentEngine) => void>();

/** Started on first use while the engine is enabled; undefined while it can't run. */
export function torrentEngine(): Promise<TorrentEngine | undefined> {
  if (!appConfig.torrent.enabled) return Promise.resolve(undefined);
  if (current) return current;
  if (Date.now() < unavailableUntil) return Promise.resolve(undefined);
  watchSettings();
  current = start().then((engine) => {
    if (!engine) {
      current = undefined;
      unavailableUntil = Date.now() + RETRY_AFTER;
      return undefined;
    }
    running = engine;
    watchPortFile();
    for (const listener of startedListeners) listener(engine);
    return engine;
  });
  return current;
}

/** Runs each time the program starts, such as to add back kept torrents. */
export function onTorrentEngineStart(
  listener: (engine: TorrentEngine) => void
): void {
  startedListeners.add(listener);
}

export async function stopTorrentEngine(): Promise<void> {
  const engine = await current;
  current = undefined;
  running = undefined;
  if (portFile) unwatchFile(portFile);
  portFile = undefined;
  unavailableUntil = 0;
  await engine?.stop();
}

/** The program reads its settings when it starts, so a change starts it again. */
function watchSettings(): void {
  if (watching) return;
  watching = true;
  subscribeToConfig(({ changed }) => {
    const restart = [...changed].some(
      (key) => key.startsWith('torrent.') && !LIVE_SETTINGS.has(key)
    );
    if (
      restart ||
      (changed.has('torrent.enabled') && !appConfig.torrent.enabled)
    ) {
      void stopTorrentEngine();
    }
  });
}

/** A VPN's forwarded port can change while the engine runs. */
function watchPortFile(): void {
  const file = appConfig.torrent.portFile;
  if (!file) return;
  portFile = file;
  const port = listenPort();
  watchFile(file, { interval: PORT_FILE_CHECK, persistent: false }, () => {
    if (listenPort() === port) return;
    logger.info({ port: listenPort() }, 'forwarded port changed');
    void stopTorrentEngine().then(() => torrentEngine());
  });
}

function start(): Promise<TorrentEngine | undefined> {
  const program = appConfig.torrent.path;
  const token = randomBytes(32).toString('hex');
  return new Promise((resolve) => {
    let engine: TorrentEngine | undefined;
    let settled = false;
    const settle = (result?: TorrentEngine) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const child = spawn(program, ['serve'], {
      env: engineEnvironment(),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      logger.warn({ program }, 'torrent engine did not start in time');
      child.kill();
      settle();
    }, START_TIMEOUT);
    child.once('error', (err) => {
      logger.warn(
        { program, err: err.message },
        'torrent engine unavailable; torrents are not streamed'
      );
      settle();
    });
    child.once('exit', (code, signal) => {
      if (engine && running === engine) {
        logger.warn({ code, signal }, 'torrent engine exited');
        current = undefined;
        running = undefined;
      }
      settle();
    });
    createInterface({ input: child.stdout! }).once('line', (line) => {
      const address = /^listening (127\.0\.0\.1:\d+)$/.exec(line)?.[1];
      if (!address) {
        logger.warn({ line }, 'torrent engine said something unexpected');
        child.kill();
        return settle();
      }
      engine = new TorrentEngine(child, address, token);
      logger.info({ program, pid: child.pid }, 'torrent engine started');
      settle(engine);
    });
    createInterface({ input: child.stderr! }).on('line', relay);
    child.stdin!.write(`${token}\n`);
    child.unref();
    for (const stream of [child.stdin, child.stdout, child.stderr]) {
      (stream as unknown as { unref?: () => void } | null)?.unref?.();
    }
  });
}

/** The program logs `[  12 ms] LEVEL message` lines to stderr. */
function relay(line: string): void {
  const match = /^\[\s*\d+ ms\] (\w+)\s+(.*)$/.exec(line);
  const [level, message] = match ? [match[1], match[2]] : ['WARN', line];
  if (level === 'ERROR') logger.error(message);
  else if (level === 'WARN') logger.warn(message);
  else logger.debug(message);
}
