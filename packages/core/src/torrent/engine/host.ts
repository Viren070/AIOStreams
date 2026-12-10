import { unwatchFile, watchFile } from 'node:fs';
import { config as appConfig, subscribeToConfig } from '../../config/index.js';
import { createLogger } from '../../logging/logger.js';
import {
  engineProgram,
  onEngineStart,
  type EngineProgram,
  type EngineRunState,
} from '../../engine/index.js';
import { TorrentEngine } from './client.js';
import { listenPort, torrentEngineConfig } from './settings.js';

const logger = createLogger('torrent');

const PORT_FILE_CHECK = 30_000;

interface Held {
  engine: TorrentEngine;
  /** Whether the program took the configuration last pushed. */
  configured: Promise<boolean>;
  outcome?: EngineRunState;
}

const held = new WeakMap<EngineProgram, Held>();
let last: EngineProgram | undefined;
let watching = false;
let watchedPortFile: string | undefined;
const startListeners = new Set<(engine: TorrentEngine) => void>();

// Started with the program whatever started it, so kept torrents seed.
onEngineStart(() => void torrentEngine());

/**
 * The program's torrent engine, configured; undefined while torrents are off
 * or the program can't run.
 */
export async function torrentEngine(): Promise<TorrentEngine | undefined> {
  if (!appConfig.torrent.enabled) return undefined;
  const program = await engineProgram();
  if (!program) return undefined;
  watchSettings();
  watchPortFile();
  last = program;
  let h = held.get(program);
  if (!h) {
    const fresh: Held = {
      engine: new TorrentEngine(program),
      configured: Promise.resolve(false),
    };
    fresh.configured = configure(fresh);
    held.set(program, fresh);
    h = fresh;
  }
  return (await h.configured) ? h.engine : undefined;
}

function current(): Held | undefined {
  if (!last || last.child.exitCode !== null) return undefined;
  return held.get(last);
}

/** The torrent engine of the program running now, without starting one. */
export function runningTorrentEngine(): TorrentEngine | undefined {
  return current()?.engine;
}

/** Where the torrent engine stands, without starting it. */
export function torrentEngineState(): EngineRunState {
  if (!appConfig.torrent.enabled) return { state: 'off' };
  return current()?.outcome ?? { state: 'stopped' };
}

/**
 * Runs each time the engine starts, with the program or for new settings. A
 * started engine has no torrents added, though what it learnt of them stays
 * on disk; kept ones are added again here, the rest when played.
 */
export function onTorrentEngineStart(
  listener: (engine: TorrentEngine) => void
): void {
  startListeners.add(listener);
}

/** `wasOn`: it was configured before, so turning torrents off stops it. */
function configure(h: Held, wasOn = false): Promise<boolean> {
  if (!appConfig.torrent.enabled) {
    h.outcome = undefined;
    return wasOn
      ? h.engine.stop().then(
          () => false,
          () => false
        )
      : Promise.resolve(false);
  }
  return h.engine.configure(torrentEngineConfig()).then(
    ({ started }) => {
      h.outcome = { state: 'running' };
      if (started) {
        for (const listener of startListeners) listener(h.engine);
      }
      return true;
    },
    (err) => {
      const error = (err as Error).message;
      logger.warn({ err: error }, 'torrent engine not configured');
      h.outcome = { state: 'failed', error };
      return false;
    }
  );
}

/** Pushes the configuration to the running program; it decides what restarts. */
function reconfigure(): void {
  const h = current();
  if (h) h.configured = h.configured.then((wasOn) => configure(h, wasOn));
}

function watchSettings(): void {
  if (watching) return;
  watching = true;
  subscribeToConfig(({ changed }) => {
    if ([...changed].some((key) => key.startsWith('torrent.'))) reconfigure();
  });
}

/** A VPN's forwarded port can change while the engine runs. */
function watchPortFile(): void {
  const file = appConfig.torrent.portFile;
  if (!file || watchedPortFile === file) return;
  if (watchedPortFile) unwatchFile(watchedPortFile);
  watchedPortFile = file;
  let port = listenPort();
  watchFile(file, { interval: PORT_FILE_CHECK, persistent: false }, () => {
    if (listenPort() === port) return;
    port = listenPort();
    logger.info({ port }, 'forwarded port changed');
    reconfigure();
  });
}
