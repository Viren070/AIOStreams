import type { Logger } from '../../logging/logger.js';
import { Cache } from '../../utils/cache.js';
import { constants, createLogger } from '../../utils/index.js';
import { config as appConfig } from '../../config/index.js';
import type { NZB } from '../../debrid/index.js';
import { BuiltinProxy, createProxy } from '../../proxy/index.js';
import pLimit from 'p-limit';

const logger = createLogger('builtin:scrape');

export const createQueryLimit = () =>
  pLimit(appConfig.builtins.scrape.queryConcurrency);

/** Points each NZB at an AIOStreams proxy URL, so a service can fetch it without reaching the indexer. */
export async function proxyNzbs(nzbs: NZB[], auth: string): Promise<void> {
  BuiltinProxy.validateAuth(auth);
  const proxy = createProxy({
    id: constants.BUILTIN_SERVICE,
    url: appConfig.bootstrap.baseUrl,
    credentials: auth,
  });
  const nzbsToProxy = nzbs.map((nzb) => ({
    url: nzb.nzb,
    filename: nzb.title,
  }));
  const proxiedUrls = await proxy.generateUrls(
    nzbsToProxy.map(({ url, filename }) => ({
      url,
      filename: filename || url.split('/').pop(),
      type: 'nzb',
    })),
    false // don't encrypt NZB URLs to make sure the URLs stay the same.
  );
  if (!proxiedUrls || 'error' in proxiedUrls) {
    throw new Error('Failed to proxy NZBs: ' + proxiedUrls?.error || '');
  }
  for (let i = 0; i < nzbs.length; i++) {
    nzbs[i].nzb = proxiedUrls[i];
  }
}

/** Hours since `date` (e.g. an indexer's pubDate), or undefined if unparsable or in the future. */
export function ageInHoursSince(date: string): number | undefined {
  const diffMs = Date.now() - new Date(date).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return undefined;
  return Math.ceil(diffMs / (1000 * 60 * 60));
}

/**
 * Checks whether a raw release title contains one of the given air dates
 * ('YYYY-MM-DD')
 */
export function titleContainsAirDate(
  title: string,
  airDates: string[]
): boolean {
  for (const airDate of airDates) {
    const [yyyy, mm, dd] = airDate.split('-');
    if (!yyyy || !mm || !dd) continue;
    const yy = yyyy.slice(2);
    const s = '[ ._-]';
    const pattern = new RegExp(
      `(?:^|[^0-9])(?:` +
        `${yyyy}${s}${mm}${s}${dd}` +
        `|${dd}${s}${mm}${s}${yyyy}` +
        `|${mm}${s}${dd}${s}(?:${yyyy}|${yy})` +
        `|${dd}${s}${mm}${s}${yy}` +
        `|${yyyy}${mm}${dd}` +
        `)(?:[^0-9]|$)`
    );
    if (pattern.test(title)) return true;
  }
  return false;
}

/**
 * Whether a title is at least half Latin-script letters.
 */
export function isPredominantlyLatin(title: string): boolean {
  const letters = title.match(/\p{L}/gu)?.length ?? 0;
  if (letters === 0) return true;
  const latin = title.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return latin / letters >= 0.5;
}

/**
 * Non-anime titles that also get absolute-episode searching
 */
export function isNonAnimeAbsoluteEligible(
  metadata: {
    originalLanguage?: string;
    resolvedSeasonFirstEpisode?: number;
  },
  languages: string[] = appConfig.builtins.scrape.absoluteSearch.languages
): boolean {
  return (
    (!!metadata.originalLanguage &&
      languages.includes(metadata.originalLanguage)) ||
    (metadata.resolvedSeasonFirstEpisode ?? 1) > 1
  );
}

/**
 * Compute the 1-based absolute episode number across non-special seasons.
 * When `season` is absent from `seasons` (such as a split-cour TMDB/TVDB
 * season request against Cinemeta's collapsed season list), falls back to an
 * anime-database `fromEpisode` offset anchored on a season present in `seasons`,
 * or returns `undefined` instead of summing every season.
 */
export function calculateAbsoluteEpisode(
  season: string,
  episode: string,
  seasons: { number: string; episodes: number }[],
  animeEntry?: {
    imdb?: { seasonNumber?: number | null; fromEpisode?: number | null } | null;
    tmdb?: { seasonNumber?: number | null; fromEpisode?: number | null } | null;
    tvdb?: {
      seasonNumber?: number | 'a' | null;
      fromEpisode?: number | null;
      absoluteOrder?: boolean;
    } | null;
    trakt?: { seasonNumber?: number | null } | null;
  } | null,
  seasonsSource?: 'cinemeta' | 'tmdb' | 'skyhook' | 'tvdb'
): string | undefined {
  const episodeNumber = Number(episode);
  const requestedSeasonNum = Number(season);
  const requestedSeason = Number.isNaN(requestedSeasonNum)
    ? season
    : requestedSeasonNum.toString();
  const nonSpecialSeasons = seasons.filter((s) => s.number !== '0');

  if (nonSpecialSeasons.some((s) => s.number === requestedSeason)) {
    let totalEpisodesBeforeSeason = 0;
    for (const s of nonSpecialSeasons) {
      if (s.number === requestedSeason) break;
      totalEpisodesBeforeSeason += s.episodes;
    }
    return (totalEpisodesBeforeSeason + episodeNumber).toString();
  }

  if (!animeEntry) {
    return undefined;
  }

  // Only apply an animeEntry offset when the entry actually maps the requested
  // season (prevents an unmatched season lookup from inheriting another
  // season's fromEpisode offset).
  const knownSeasonNumbers = [
    animeEntry.imdb?.seasonNumber,
    animeEntry.tmdb?.seasonNumber,
    animeEntry.tvdb?.seasonNumber,
    animeEntry.trakt?.seasonNumber,
  ].filter((sn): sn is number => typeof sn === 'number');
  const entryCoversRequestedSeason =
    knownSeasonNumbers.length > 0
      ? knownSeasonNumbers.includes(requestedSeasonNum)
      : Boolean(animeEntry.tvdb?.absoluteOrder);

  if (!entryCoversRequestedSeason) {
    return undefined;
  }

  const mappedSources =
    seasonsSource === 'cinemeta'
      ? [animeEntry.imdb]
      : seasonsSource === 'tmdb'
        ? [animeEntry.tmdb]
        : seasonsSource === 'skyhook' || seasonsSource === 'tvdb'
          ? [animeEntry.tvdb]
          : [animeEntry.imdb, animeEntry.tmdb, animeEntry.tvdb];

  for (const source of mappedSources) {
    if (
      typeof source?.seasonNumber !== 'number' ||
      typeof source.fromEpisode !== 'number' ||
      source.fromEpisode < 1
    ) {
      continue;
    }
    const targetSeason = source.seasonNumber.toString();
    if (!nonSpecialSeasons.some((s) => s.number === targetSeason)) {
      continue;
    }
    let totalEpisodesBeforeSeason = 0;
    for (const s of nonSpecialSeasons) {
      if (s.number === targetSeason) break;
      totalEpisodesBeforeSeason += s.episodes;
    }
    return (
      totalEpisodesBeforeSeason +
      source.fromEpisode -
      1 +
      episodeNumber
    ).toString();
  }

  if (
    animeEntry.tvdb?.absoluteOrder &&
    typeof animeEntry.tvdb.fromEpisode === 'number' &&
    animeEntry.tvdb.fromEpisode >= 1
  ) {
    return (animeEntry.tvdb.fromEpisode - 1 + episodeNumber).toString();
  }

  return undefined;
}

/**
 * Determines whether to use all titles for scraping based on the environment variable.
 * @deprecated Use getTitleLanguagesForUrl instead.
 */
function useAllTitles(url: string): boolean {
  if (Array.isArray(appConfig.builtins.scrape.withAllTitles)) {
    return (appConfig.builtins.scrape.withAllTitles as string[]).includes(
      new URL(url).hostname
    );
  }
  return !!appConfig.builtins.scrape.withAllTitles;
}

/**
 * Extracts indexer name(s) from a URL using known aggregator URL patterns:
 *   - Jackett:   /api/v2.0/indexers/<name>/results/torznab/...
 *   - NZBHydra2: ?indexers=<name1>,<name2>,...
 *
 * Returns an array of lowercase indexer names, or an empty array if none found.
 */
function extractIndexerNames(url: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [];
  }

  // Jackett: /api/v2.0/indexers/<name>/results/...
  const jackettMatch = parsed.pathname.match(
    /\/api\/v2\.0\/indexers\/([^/]+)\/results\//i
  );
  if (jackettMatch) {
    return [decodeURIComponent(jackettMatch[1]).toLowerCase()];
  }

  // NZBHydra2: ?indexers=name1,name2,...
  const indexersParam = parsed.searchParams.get('indexers');
  if (indexersParam) {
    return indexersParam
      .split(',')
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean);
  }

  return [];
}

/**
 * Returns the list of title language specs to use when building scrape queries
 * for the given URL. Consults BUILTIN_SCRAPE_TITLE_LANGUAGES first (new system),
 * then falls back to BUILTIN_SCRAPE_WITH_ALL_TITLES (legacy).
 *
 * Returned specs are resolved in buildQueries:
 *   - `default`  – primary (service-level) title
 *   - `all`      – all titles up to BUILTIN_SCRAPE_TITLE_LIMIT
 *   - `original` – TMDB original-language titles
 *   - ISO 639-1  – titles tagged with that language (e.g. 'de', 'fr')
 *
 * Match priority (highest first):
 *   exact hostname > indexer name (Jackett/Hydra) > addon ID > wildcard (*)
 *
 * @param url - The URL whose hostname is matched against the config.
 * @param addonId - Optional addon ID (e.g. 'newznab', 'knaben') checked after indexer names, before wildcard.
 */
export function getTitleLanguagesForUrl(
  url: string,
  addonId?: string
): string[] {
  const config = appConfig.builtins.scrape.titleLanguages as
    | Record<string, string[]>
    | undefined;

  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    hostname = url;
  }

  let specs: string[] | undefined;
  let source: string;

  if (config !== undefined) {
    if (config[hostname]?.length) {
      specs = config[hostname];
      source = 'hostname match';
    } else {
      const indexerNames = extractIndexerNames(url);
      const matchedIndexer = indexerNames.find((n) => config[n]?.length);
      if (matchedIndexer) {
        specs = config[matchedIndexer];
        source = `indexer name match (${matchedIndexer})`;
      } else if (addonId && config[addonId]?.length) {
        specs = config[addonId];
        source = 'addon ID match';
      } else if (config['*']?.length) {
        specs = config['*'];
        source = 'wildcard (*)';
      } else {
        source = 'legacy fallback (no matching entry)';
      }
    }
  } else {
    source = 'legacy fallback (BUILTIN_SCRAPE_TITLE_LANGUAGES not set)';
  }

  if (!specs) {
    specs = useAllTitles(url) ? ['all'] : ['default'];
  }

  logger.debug(`Title language spec resolved`, {
    hostname,
    addonId,
    specs,
    source,
  });

  return specs;
}

export const bgRefreshCache = Cache.getInstance<string, number>(
  'builtins:bg-refresh'
);

/**
 * Options for the searchWithBackgroundRefresh function
 */
interface SearchWithBgRefreshOptions<T> {
  searchCache: Cache<string, T>;
  searchCacheKey: string;
  bgCacheKey: string;
  cacheTTL: number;
  emptyResultTTL?: number;
  fetchFn: () => Promise<T>;
  isEmptyResult: (result: T) => boolean;
  logger: Logger;
}

/**
 * Performs a cached search with background refresh support.
 *
 * When a cached result exists:
 * - Returns the cached result immediately
 * - Schedules a background refresh if the minimum interval has passed
 *
 * When no cached result exists:
 * - Performs the search synchronously
 * - Caches the result (`emptyResultTTL` if empty, `cacheTTL` otherwise)
 * - Records the refresh timestamp
 *
 * @param options - Configuration options for the search
 * @returns The search result (cached or fresh)
 */
export async function searchWithBackgroundRefresh<T>(
  options: SearchWithBgRefreshOptions<T>
): Promise<T> {
  const {
    searchCacheKey,
    bgCacheKey,
    searchCache,
    cacheTTL,
    emptyResultTTL,
    fetchFn,
    isEmptyResult,
    logger,
  } = options;

  const cachedResult = await searchCache.get(searchCacheKey);

  if (cachedResult !== undefined) {
    triggerBackgroundRefresh({
      searchCache,
      searchCacheKey,
      bgCacheKey,
      cacheTTL,
      emptyResultTTL,
      fetchFn,
      isEmptyResult,
      logger,
    });
    return cachedResult;
  }

  const result = await fetchFn();

  if (!isEmptyResult(result)) {
    await searchCache.set(searchCacheKey, result, cacheTTL);
    await bgRefreshCache.set(
      bgCacheKey,
      Date.now(),
      appConfig.builtins.scrape.minimumBackgroundRefreshInterval
    );
  } else if (emptyResultTTL) {
    await searchCache.set(searchCacheKey, result, emptyResultTTL);
    await bgRefreshCache.set(
      bgCacheKey,
      Date.now(),
      appConfig.builtins.scrape.minimumBackgroundRefreshInterval
    );
  }

  return result;
}

/**
 * Triggers a background refresh if the minimum interval has passed.
 * This function is fire-and-forget and does not block.
 */
function triggerBackgroundRefresh<T>(options: {
  searchCache: Cache<string, T>;
  searchCacheKey: string;
  bgCacheKey: string;
  cacheTTL: number;
  emptyResultTTL?: number;
  fetchFn: () => Promise<T>;
  isEmptyResult: (result: T) => boolean;
  logger: Logger;
}): void {
  const {
    searchCacheKey,
    bgCacheKey,
    searchCache,
    cacheTTL,
    emptyResultTTL,
    fetchFn,
    isEmptyResult,
    logger,
  } = options;

  (async () => {
    try {
      const lastRefresh = await bgRefreshCache.get(bgCacheKey);
      const now = Date.now();
      const intervalMs =
        appConfig.builtins.scrape.minimumBackgroundRefreshInterval * 1000;

      if (lastRefresh && now - lastRefresh < intervalMs) {
        // Not enough time has passed since last refresh
        return;
      }

      // Perform background refresh
      logger.debug(`Starting background refresh for: ${searchCacheKey}`);
      const freshResult = await fetchFn();
      const refreshedAt = Date.now();

      // Update cache if result is not empty
      if (!isEmptyResult(freshResult)) {
        await searchCache.set(searchCacheKey, freshResult, cacheTTL, true);
        await bgRefreshCache.set(
          bgCacheKey,
          refreshedAt,
          appConfig.builtins.scrape.minimumBackgroundRefreshInterval
        );
        logger.info(`Background refreshed cache for: ${searchCacheKey}`);
      } else if (emptyResultTTL) {
        await searchCache.set(
          searchCacheKey,
          freshResult,
          emptyResultTTL,
          true
        );
        await bgRefreshCache.set(
          bgCacheKey,
          refreshedAt,
          appConfig.builtins.scrape.minimumBackgroundRefreshInterval
        );
      }
    } catch (error) {
      logger.error(
        `Background refresh failed for: ${searchCacheKey} - ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  })();
}
