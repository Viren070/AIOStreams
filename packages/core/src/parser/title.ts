import { parseTorrentTitle, ParsedResult } from '@aiostreams/release-parser';
import { DEFAULT_REPOST_SUFFIXES } from '../utils/constants.js';
import { evictOldest, makeRoom } from '../utils/lru.js';

// Sized to cover the working set of a busy request without retaining much:
// entries are small objects and the hit rate comes from repetition, not volume.
let maxEntries = 10_000;

const cache = new Map<string, ParsedResult>();
const maxEntriesListeners = new Set<(limit: number) => void>();

let repostSuffixPattern = compileRepostSuffixes(DEFAULT_REPOST_SUFFIXES);

/** The SPA also loads this module, so the server pushes its config in here. */
export function setRepostSuffixes(suffixes: readonly string[]): void {
  repostSuffixPattern = compileRepostSuffixes(suffixes);
}

export function setParsedTitleCacheMaxEntries(limit: number): void {
  if (!Number.isFinite(limit)) return;
  maxEntries = Math.max(1, Math.floor(limit));
  evictOldest(cache, cache.size - maxEntries);
  for (const listener of maxEntriesListeners) listener(maxEntries);
}

/** For caches sized from this limit, so they shrink along with it. */
export function onParsedTitleCacheMaxEntriesChange(
  listener: (limit: number) => void
): void {
  maxEntriesListeners.add(listener);
}

function compileRepostSuffixes(
  suffixes: readonly string[]
): RegExp | undefined {
  const alternatives = suffixes
    .map((suffix) => suffix.trim())
    .filter(Boolean)
    .map((suffix) =>
      suffix.endsWith('*')
        ? `${escapeRegex(suffix.slice(0, -1))}[a-z0-9]*`
        : escapeRegex(suffix)
    );
  if (!alternatives.length) return undefined;
  return new RegExp(
    `(?:-(?:${alternatives.join('|')}))+(?=(?:\\.[a-z0-9]{2,4})?$)`,
    'i'
  );
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function stripRepostSuffixes(name: string): string {
  return repostSuffixPattern ? name.replace(repostSuffixPattern, '') : name;
}

/**
 * Memoised {@link parseTorrentTitle}.
 *
 * The same names are parsed repeatedly: builtins parse every file inside every
 * torrent and then the wrapper re-parses the names it kept, via a different
 * entry point into the same handlers. Release names also recur across requests.
 *
 * Returned objects are SHARED between callers and must be treated as read-only,
 * including their arrays (`seasons`, `episodes`, `volumes`, `editions`).
 */
export function parseTorrentTitleCached(title: string): ParsedResult {
  const name = stripRepostSuffixes(title);
  const cached = cache.get(name);
  if (cached !== undefined) {
    // Re-insert to refresh recency; Map iterates in insertion order.
    cache.delete(name);
    cache.set(name, cached);
    return cached;
  }

  const parsed = parseTorrentTitle(name);

  makeRoom(cache, maxEntries);
  cache.set(name, parsed);
  return parsed;
}

/** The names, repost suffixes stripped, that parsing would not find cached. */
export function uncachedTitles(titles: Iterable<string>): string[] {
  const names = new Set<string>();
  // Past half the cache, the first would be evicted before they are read.
  const limit = maxEntries / 2;
  for (const title of titles) {
    const name = stripRepostSuffixes(title);
    if (!cache.has(name)) names.add(name);
    if (names.size >= limit) break;
  }
  return [...names];
}

/** Looks up an already stripped name without changing recency. */
export function cachedTitle(name: string): ParsedResult | undefined {
  return cache.get(name);
}

/** Stores a parse made elsewhere, of a name from {@link uncachedTitles}. */
export function cacheParsedTitle(name: string, parsed: ParsedResult): void {
  if (cache.has(name)) return;
  makeRoom(cache, maxEntries);
  cache.set(name, parsed);
}

/** Entry count, for cache reporting. */
export function parsedTitleCacheSize(): number {
  return cache.size;
}

export function parsedTitleCacheMaxEntries(): number {
  return maxEntries;
}
