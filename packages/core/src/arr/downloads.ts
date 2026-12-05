import { appConfig } from '../utils/index.js';
import { arrConfigured } from './instances.js';
import type { ArrLinkedDownload } from './link.js';
import { cleanUpArrQueues } from './queue.js';
import {
  beginRepairPass,
  pendingRepair,
  repairArrDownload,
  type RepairOutcome,
} from './repair.js';
import type { ArrInstance, ArrRepair } from './types.js';

/**
 * A download client we answer as (SABnzbd for usenet, qBittorrent for
 * torrents): what the arr integration needs from the library behind it.
 */
export interface ArrDownloadClient {
  /** Categories its arrs default to, listed even when no download has one. */
  presets: string[];
  /** Categories its downloads were given. */
  assigned(): Promise<string[]>;
  /** Downloads with a replacement queued. */
  pendingRepairs(limit: number): Promise<ArrLinkedDownload[]>;
  /** The arr is finished with it: off the client's queue and history. */
  retire(downloadId: string): Promise<void>;
  /** Whether a queue item's download id is one it reported. */
  isOurs(downloadId: string): Promise<boolean>;
  /** Retired after import, or removed. */
  isGone(downloadId: string): Promise<boolean>;
}

const clients: ArrDownloadClient[] = [];

export function registerArrDownloadClient(client: ArrDownloadClient): void {
  clients.push(client);
}

/**
 * Every category a client advertises: its presets, what enabled instances
 * claim, and anything a download was given. An arr refuses a download client
 * whose category is missing, and stats the folder the category names, so
 * `completed/` exposes one per entry. Raw names; the folder is
 * `sanitizeShareName(name)`.
 */
export async function clientCategories(
  client: ArrDownloadClient
): Promise<string[]> {
  const instances = (appConfig.arr.instances ?? []) as ArrInstance[];
  const claimed = instances
    .filter((i) => i.enabled !== false)
    .flatMap((i) => i.categories ?? []);
  const assigned = (await client.assigned()).sort();
  const names = new Set<string>();
  for (const name of [...client.presets, ...claimed, ...assigned]) {
    const trimmed = name.trim();
    if (trimmed) names.add(trimmed);
  }
  return [...names];
}

/**
 * Queue a replacement for a download whose release is dead. A finished one is
 * left alone unless `rerun`: the repair is idempotent, so the dashboard may
 * run it again.
 */
export async function queueArrRepair(
  download: ArrLinkedDownload,
  reason: ArrRepair['reason'],
  rerun = false
): Promise<void> {
  const link = download.link;
  if (link?.repair?.state === 'done' && !rerun) return;
  await download.saveLink({
    ...(link ?? {
      instanceId: '',
      downloadId: download.downloadId,
      linkedAt: Date.now(),
    }),
    repair: pendingRepair(reason),
  });
}

/** Repair one download, retiring it once the arr is done with it. */
async function repair(
  client: ArrDownloadClient,
  download: ArrLinkedDownload
): Promise<RepairOutcome> {
  const { outcome } = await repairArrDownload(download);
  // A download the arr has finished with is no longer one it is waiting on;
  // retire it so the client's queue and history stay clean.
  if (outcome === 'repaired' || outcome === 'already-handled') {
    await client.retire(download.downloadId);
  }
  return outcome;
}

/**
 * Work through every client's queued repairs. Runs at the end of a recheck
 * pass, after a condemnation, and from the dashboard's "retry repair"; each is
 * idempotent, so a partial pass simply resumes next time.
 */
export async function processArrRepairs(
  opts: { limit?: number } = {}
): Promise<{ processed: number; repaired: number }> {
  if (!arrConfigured()) return { processed: 0, repaired: 0 };
  // Detect-only: downloads are still marked failed and shown in the library,
  // the arr is simply left alone. The manual repair ignores this.
  if (!appConfig.arr.autoRepair) return { processed: 0, repaired: 0 };
  beginRepairPass();
  let processed = 0;
  let repaired = 0;
  for (const client of clients) {
    for (const download of await client.pendingRepairs(opts.limit ?? 50)) {
      processed++;
      if ((await repair(client, download)) === 'repaired') repaired++;
    }
  }
  return { processed, repaired };
}

/** Repair one download now, whatever its schedule says (dashboard action). */
export async function repairArrDownloadNow(
  client: ArrDownloadClient,
  download: ArrLinkedDownload
): Promise<RepairOutcome> {
  beginRepairPass();
  return repair(client, download);
}

/**
 * Clean up queue items the arrs could not import, for every client: each
 * says which download ids are its own and which of them it has finished with.
 */
export function runArrQueueCleanup(): ReturnType<typeof cleanUpArrQueues> {
  const owner = async (downloadId: string) => {
    for (const client of clients) {
      if (await client.isOurs(downloadId)) return client;
    }
    return undefined;
  };
  return cleanUpArrQueues({
    isOurs: async (downloadId) => (await owner(downloadId)) !== undefined,
    isGone: async (downloadId) =>
      (await (await owner(downloadId))?.isGone(downloadId)) ?? true,
  });
}
