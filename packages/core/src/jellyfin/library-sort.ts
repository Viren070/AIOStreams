import type { MetaPreview, UserData } from '../db/schemas.js';
import { sortNameFor } from './dto.js';
import type { Catalog } from './dto.js';
import { parseYear } from './enrichment.js';

/** A sort a library can answer from its catalog entries alone. */
export interface LibrarySort {
  by: 'name' | 'added';
  descending: boolean;
}

/** Whether the catalog's modification asks for the client's sort to be answered. */
export function sortsAsAsked(
  userData: Pick<UserData, 'catalogModifications'>,
  catalog: Pick<Catalog, 'type' | 'id'>
): boolean {
  return !!userData.catalogModifications?.find(
    (mod) =>
      mod.id === catalog.id &&
      (mod.type === catalog.type || mod.overrideType === catalog.type)
  )?.librarySort;
}

/**
 * The library sort a request names, read from the first SortBy key alone.
 * Undefined for every sort a catalog entry cannot answer. Without a SortOrder
 * a name sort ascends and a date sort keeps the catalog's order.
 */
export function librarySortFor(
  sortBy: string[],
  descending: boolean | undefined
): LibrarySort | undefined {
  const key = sortBy[0]?.toLowerCase();
  if (key === 'sortname' || key === 'name')
    return { by: 'name', descending: descending === true };
  if (key === 'datecreated')
    return { by: 'added', descending: descending !== false };
  return undefined;
}

/**
 * A whole catalog in a library sort. An entry carries no date added, so the
 * catalog is taken to arrive newest first: that order is date added
 * descending, and its reverse ascending. Names tie-break on year, then on
 * the catalog's order.
 */
export function sortLibrary(
  entries: MetaPreview[],
  sort: LibrarySort
): MetaPreview[] {
  if (sort.by === 'added')
    return sort.descending ? entries : [...entries].reverse();
  const sign = sort.descending ? -1 : 1;
  return entries
    .map((entry) => ({
      entry,
      name: sortNameFor(String(entry.name ?? entry.id)),
      year: parseYear(entry.releaseInfo) ?? 0,
    }))
    .sort(
      (a, b) =>
        (a.name < b.name ? -1 : a.name > b.name ? 1 : a.year - b.year) * sign
    )
    .map((keyed) => keyed.entry);
}
