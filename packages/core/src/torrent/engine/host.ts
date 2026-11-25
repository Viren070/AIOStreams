import { unwatchFile, watchFile } from 'node:fs';
import { config as appConfig } from '../../config/index.js';
import { createLogger } from '../../logging/logger.js';
import {
  engineProgram,
  onEngineStart,
  restartEngine,
  type EngineProgram,
} from '../../engine/index.js';
import { TorrentEngine } from './client.js';
import { listenPort } from './settings.js';

const logger = createLogger('torrent');

const PORT_FILE_CHECK = 30_000;

const engines = new WeakMap<EngineProgram, TorrentEngine>();
let watchedPortFile: string | undefined;

function torrentsOf(program: EngineProgram): TorrentEngine {
  let engine = engines.get(program);
  if (!engine) {
    engine = new TorrentEngine(program);
    engines.set(program, engine);
  }
  return engine;
}

/** The program's torrent engine while torrents are on; undefined while it can't run. */
export async function torrentEngine(): Promise<TorrentEngine | undefined> {
  if (!appConfig.torrent.enabled) return undefined;
  const program = await engineProgram();
  // One started before torrents were turned on is being started again.
  if (!program?.torrents) return undefined;
  watchPortFile();
  return torrentsOf(program);
}

/** Runs each time the program starts with torrents, such as to add back kept ones. */
export function onTorrentEngineStart(
  listener: (engine: TorrentEngine) => void
): void {
  onEngineStart((program) => {
    if (program.torrents) listener(torrentsOf(program));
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
    void restartEngine();
  });
}
