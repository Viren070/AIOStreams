import { createLogger } from '../../logging/logger.js';
import {
  TorrentLibraryRepository,
  type TorrentLibraryEntry,
} from '../../db/index.js';
import {
  arrConfigured,
  clientCategories,
  linkArrProvenance,
  nudgeArrs,
  processArrRepairs,
  queueArrRepair,
  registerArrDownloadClient,
  repairArrDownloadNow,
  type ArrDownloadClient,
  type ArrLinkedDownload,
  type RepairOutcome,
} from '../../arr/index.js';

const logger = createLogger('torrent/arr');

/** The arrs know a qBittorrent download by its info hash, uppercased. */
function asDownload(entry: TorrentLibraryEntry): ArrLinkedDownload {
  return {
    downloadId: entry.hash.toUpperCase(),
    category: entry.category,
    link: entry.arrLink,
    saveLink: (link) => TorrentLibraryRepository.setArrLink(entry.hash, link),
  };
}

async function handedOver(
  downloadId: string
): Promise<TorrentLibraryEntry | undefined> {
  if (!/^[0-9a-f]{40}$/i.test(downloadId)) return undefined;
  const entry = await TorrentLibraryRepository.get(downloadId.toLowerCase());
  return entry?.origin === 'qbittorrent' ? entry : undefined;
}

/** The qBittorrent API as the arrs see it. */
const qbittorrent: ArrDownloadClient = {
  // The categories Sonarr and Radarr default to for qBittorrent.
  presets: ['tv-sonarr', 'radarr'],
  assigned: () => TorrentLibraryRepository.distinctCategories(),
  async pendingRepairs(limit) {
    const rows = await TorrentLibraryRepository.listPendingArrRepairs(limit);
    return rows.map(asDownload);
  },
  retire: (downloadId) =>
    TorrentLibraryRepository.setHidden(downloadId.toLowerCase(), true),
  isOurs: async (downloadId) => (await handedOver(downloadId)) !== undefined,
  async isGone(downloadId) {
    const entry = await handedOver(downloadId);
    return !entry || !!entry.hiddenAt;
  },
};
registerArrDownloadClient(qbittorrent);

/** Every category the qBittorrent API advertises. */
export function qbittorrentCategories(): Promise<string[]> {
  return clientCategories(qbittorrent);
}

/** A handed-over torrent became importable: link it to its arr, have the arrs poll. */
export function onTorrentDownloadReady(entry: TorrentLibraryEntry): void {
  if (entry.origin !== 'qbittorrent' || !arrConfigured()) return;
  void (async () => {
    await linkArrProvenance(asDownload(entry));
    await nudgeArrs(entry.category);
  })().catch((err) =>
    logger.debug(
      { hash: entry.hash, err: (err as Error)?.message },
      'arr hand-off failed'
    )
  );
}

/**
 * A handed-over torrent turned out dead: have the arr replace it. Arrs treat
 * a qBittorrent error as a warning, never as a failed download, so this is
 * what tells them.
 */
export function condemnTorrentDownload(hash: string): void {
  void (async () => {
    const entry = await TorrentLibraryRepository.get(hash);
    if (!entry || entry.origin !== 'qbittorrent' || !arrConfigured()) return;
    await queueArrRepair(asDownload(entry), 'failed');
    await processArrRepairs();
    await nudgeArrs(entry.category);
  })().catch((err) =>
    logger.debug(
      { hash, err: (err as Error)?.message },
      'arr condemnation hand-off failed'
    )
  );
}

/** Repair one torrent now, whatever its schedule says (dashboard action). */
export async function repairTorrentNow(hash: string): Promise<RepairOutcome> {
  const entry = await TorrentLibraryRepository.get(hash);
  if (!entry) return 'not-linked';
  await queueArrRepair(
    asDownload(entry),
    entry.arrLink?.repair?.reason ?? 'failed',
    true
  );
  const fresh = await TorrentLibraryRepository.get(hash);
  return repairArrDownloadNow(qbittorrent, asDownload(fresh!));
}
