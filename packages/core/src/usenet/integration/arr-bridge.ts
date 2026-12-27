import { createLogger } from '../../logging/logger.js';
import {
  UsenetLibraryRepository,
  type UsenetLibraryEntry,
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
  type ArrRepair,
  type RepairOutcome,
} from '../../arr/index.js';
import {
  NZO_PREFIX,
  hashFromNzoId,
  isStaleNzoId,
  nzoIdFor,
} from './sabnzbd-ids.js';

const logger = createLogger('usenet/arr');

/** Adapt a usenet library row to the transport-agnostic arr integration. */
function asDownload(entry: UsenetLibraryEntry): ArrLinkedDownload {
  return {
    downloadId: nzoIdFor(entry),
    category: entry.category,
    link: entry.arrLink,
    saveLink: (link) => UsenetLibraryRepository.setArrLink(entry.nzbHash, link),
  };
}

/** The SABnzbd API as the arrs see it. */
export const sabnzbd: ArrDownloadClient = {
  // SABnzbd's own presets, in its order, plus the two arr defaults.
  presets: ['*', 'movies', 'tv', 'audio', 'software', 'sonarr', 'radarr'],
  assigned: () => UsenetLibraryRepository.distinctCategories(),
  async pendingRepairs(limit) {
    const rows = await UsenetLibraryRepository.listPendingArrRepairs(limit);
    return rows.map(asDownload);
  },
  async retire(downloadId) {
    const hash = hashFromNzoId(downloadId);
    const entry = await UsenetLibraryRepository.get(hash);
    // The row may have been re-added under a new id while the repair ran.
    if (entry && isStaleNzoId(downloadId, entry)) return;
    await UsenetLibraryRepository.setHidden(hash, true);
  },
  isOurs: async (downloadId) => downloadId.startsWith(NZO_PREFIX),
  async isGone(downloadId) {
    const hash = hashFromNzoId(downloadId);
    const resolved = await UsenetLibraryRepository.getResolved(hash);
    // Retired (hidden after the arr took it), re-added under a new id or gone
    // from the library entirely: there is nothing left for the arr to import.
    return (
      !resolved?.entry ||
      !!resolved.entry.hiddenAt ||
      isStaleNzoId(downloadId, resolved.entry)
    );
  },
};
registerArrDownloadClient(sabnzbd);

/** Every category the SABnzbd API advertises. */
export function advertisedCategories(): Promise<string[]> {
  return clientCategories(sabnzbd);
}

/**
 * A download-client row just became importable: work out which arr grabbed it
 * (so a later repair can find its way back) and ask the arrs to poll now.
 * Fire-and-forget; the arr's own polling is the fallback for both.
 */
export function onArrDownloadReady(entry: UsenetLibraryEntry): void {
  if (entry.origin !== 'sabnzbd' || !arrConfigured()) return;
  void (async () => {
    await linkArrProvenance(asDownload(entry));
    await nudgeArrs(entry.category);
  })().catch((err) =>
    logger.debug(
      { nzbHash: entry.nzbHash, err: (err as Error)?.message },
      'arr hand-off failed'
    )
  );
}

/** Queue a repair for a row the recheck condemned. */
export async function enqueueArrRepair(
  entry: UsenetLibraryEntry,
  reason: ArrRepair['reason']
): Promise<void> {
  if (entry.origin !== 'sabnzbd' || !arrConfigured()) return;
  await queueArrRepair(asDownload(entry), reason);
  logger.info(
    { nzbHash: entry.nzbHash, name: entry.name, reason },
    'queued an arr replacement for a dead release'
  );
}

/**
 * A verdict outside the recheck just condemned a row (serve-path failure,
 * census): queue and run the repair now, then ask the arrs to poll. Recheck
 * never revisits `failed` rows, so the moment of condemnation is the only
 * chance to tell the arr. Fire-and-forget; every step is idempotent.
 */
export function condemnArrDownload(
  nzbHash: string,
  reason: ArrRepair['reason']
): void {
  void (async () => {
    const entry = await UsenetLibraryRepository.get(nzbHash);
    if (!entry || entry.origin !== 'sabnzbd') return;
    await enqueueArrRepair(entry, reason);
    await processArrRepairs();
    await nudgeArrs(entry.category);
  })().catch((err) =>
    logger.debug(
      { nzbHash, err: (err as Error)?.message },
      'arr condemnation hand-off failed'
    )
  );
}

/** Repair one entry now, whatever its schedule says (dashboard action). */
export async function repairArrEntryNow(
  nzbHash: string
): Promise<RepairOutcome> {
  const entry = await UsenetLibraryRepository.get(nzbHash);
  if (!entry) return 'not-linked';
  await queueArrRepair(
    asDownload(entry),
    entry.arrLink?.repair?.reason ?? 'failed',
    true
  );
  const fresh = await UsenetLibraryRepository.get(nzbHash);
  return repairArrDownloadNow(sabnzbd, asDownload(fresh!));
}
