import { config as appConfig } from '../config/index.js';
import { Cache } from '../utils/index.js';
import type { MetaPreview } from '../db/schemas.js';

export const shuffleCache = Cache.getInstance<string, MetaPreview[]>('shuffle');

/**
 * Whole-catalog shuffles for `shuffleScope: 'all'`: the full shuffled list
 * plus the upstream page size it was sliced from. Keyed without `skip`, so
 * every page of the catalog serves from the same permutation.
 */
export interface ShuffleAllEntry {
  items: MetaPreview[];
  pageSize: number;
}
export const shuffleAllCache = Cache.getInstance<string, ShuffleAllEntry>(
  'shuffle_all'
);

export type MergedCatalogSkipState = {
  sourceSkips: Record<string, number>; // What skip to send to each upstream source
};
export const mergedCatalogCache = Cache.getInstance<
  string,
  MergedCatalogSkipState
>('merged_catalog');

export const precacheCache = Cache.getInstance<string, boolean>(
  'precache',
  undefined,
  appConfig.bootstrap.redisUri ? 'redis' : 'memory'
);
