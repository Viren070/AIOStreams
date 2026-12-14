/** Deletes the `count` oldest entries of a Map kept in recency order. */
export function evictOldest<K>(map: Map<K, unknown>, count: number): void {
  for (const key of map.keys()) {
    if (count-- <= 0) return;
    map.delete(key);
  }
}

/**
 * Makes room for one more entry. A full Map drops its oldest 1% at once, as
 * each new keys() walk steps over every slot earlier deletes left behind.
 */
export function makeRoom<K>(map: Map<K, unknown>, maxEntries: number): void {
  if (map.size >= maxEntries) {
    evictOldest(map, map.size - maxEntries + Math.ceil(maxEntries / 100));
  }
}
