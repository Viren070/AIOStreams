import {
  Parser,
  handlers as defaultHandlers,
  transforms,
  Handler,
  ParsedResult,
} from '@aiostreams/release-parser';
import { BoundedMap } from '../utils/bounded-map.js';
import { DEFAULT_REPOST_SUFFIXES } from '../utils/constants.js';

const turkishSeasonHandlers: Handler[] = [
  {
    field: 'seasons',
    pattern: /\b(\d{1,2})\.[ _-]+sez(?:on)?\b/iu,
    transform: transforms.toIntArray(),
    remove: true,
  },
];

const turkishEpisodeHandlers: Handler[] = [
  {
    field: 'episodes',
    pattern:
      /\b(\d{1,4}[ .]*-[ .]*\d{1,4})\.?[ ._-]*(?:blm\.?|b[öo]l[üu]m(?:ler)?)\b/iu,
    transform: transforms.toIntRange(),
    remove: true,
  },
  {
    field: 'episodes',
    pattern: /\b(\d{1,4})\.?[ ._-]*(?:blm\.?|b[öo]l[üu]m)\b/iu,
    transform: transforms.toIntArray(),
    remove: true,
  },
  {
    field: 'episodes',
    pattern:
      /\b(?:blm\.?|b[öo]l[üu]m(?:ler)?)[. _-]*[-:#№]?[. _-]*(\d{1,4}[ .]*-[ .]*\d{1,4})(?!\d)/iu,
    transform: transforms.toIntRange(),
    remove: true,
  },
  {
    field: 'episodes',
    pattern: /\b(?:blm\.?|b[öo]l[üu]m)[. _-]*[-:#№]?[. _-]*(\d{1,4})(?!\d)/iu,
    transform: transforms.toIntArray(),
    remove: true,
  },
];

/**
 * Builds a release-title {@link Parser} instance with default handlers and
 * additional Turkish season/episode handlers inserted in handler priority order.
 */
function createReleaseParser(): Parser {
  const list = [...defaultHandlers];
  const firstSeasonIdx = list.findIndex((h) => h.field === 'seasons');
  if (firstSeasonIdx !== -1) {
    list.splice(firstSeasonIdx, 0, ...turkishSeasonHandlers);
  } else {
    list.push(...turkishSeasonHandlers);
  }

  // Insert before generic numeric-range episode handlers (e.g. `01-07`) so
  // Turkish prefix/suffix ranges match and strip `Blm`/`Bölüm`, while keeping
  // explicit season/episode handlers (e.g. `S01E02`, `E01-05`) ahead.
  const genericRangeEpisodeIdx = list.findIndex(
    (h) =>
      h.field === 'episodes' &&
      h.pattern !== undefined &&
      h.pattern.source.includes('~') &&
      !h.pattern.source.includes('s\\d')
  );
  const fallbackEpisodeIdx =
    genericRangeEpisodeIdx !== -1
      ? genericRangeEpisodeIdx
      : list.findIndex(
          (h) => h.field === 'episodes' && h.process !== undefined
        );
  if (fallbackEpisodeIdx !== -1) {
    list.splice(fallbackEpisodeIdx, 0, ...turkishEpisodeHandlers);
  } else {
    list.push(...turkishEpisodeHandlers);
  }

  return new Parser().addHandlers(list);
}

const releaseParser = createReleaseParser();

// Sized to cover the working set of a busy request without retaining much:
// entries are small objects and the hit rate comes from repetition, not volume.
const MAX_ENTRIES = 10_000;

const cache = new BoundedMap<string, ParsedResult>(MAX_ENTRIES);

let repostSuffixPattern = compileRepostSuffixes(DEFAULT_REPOST_SUFFIXES);

/** The SPA also loads this module, so the server pushes its config in here. */
export function setRepostSuffixes(suffixes: readonly string[]): void {
  repostSuffixPattern = compileRepostSuffixes(suffixes);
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

  const parsed = releaseParser.parse(name);
  cache.set(name, parsed);
  return parsed;
}
