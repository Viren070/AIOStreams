import { readFileSync } from 'node:fs';
import path from 'node:path';
import { config as appConfig } from '../../config/index.js';
import { getDataFolder } from '../../utils/general.js';

/** Settings that apply without starting the program again. */
export const LIVE_SETTINGS = new Set([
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
