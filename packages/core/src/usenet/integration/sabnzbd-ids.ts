/**
 * The SABnzbd slot id a library row is reported under. Lives apart from the
 * API module so the arr integration can build one without importing it.
 */
export const NZO_PREFIX = 'SABnzbd_nzo_';

interface NzoRow {
  nzbHash: string;
  /** `<hash>` or, for a row a download client added, `<hash>-<suffix>`. */
  nzoId?: string;
}

export function nzoIdFor(entry: NzoRow): string {
  return `${NZO_PREFIX}${entry.nzoId ?? entry.nzbHash}`;
}

export function hashFromNzoId(id: string): string {
  const key = id.startsWith(NZO_PREFIX) ? id.slice(NZO_PREFIX.length) : id;
  return key.split('-', 1)[0];
}

/** Whether `id` names an earlier add of the row, since removed and re-added. */
export function isStaleNzoId(id: string, entry: NzoRow): boolean {
  const full = id.startsWith(NZO_PREFIX) ? id : `${NZO_PREFIX}${id}`;
  return hashFromNzoId(id) === entry.nzbHash && full !== nzoIdFor(entry);
}
