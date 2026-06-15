import { z } from 'zod';
import { ParsedId } from '../../../utils/id-parser.js';
import {
  getTimeTakenSincePoint,
  normaliseLanguage,
  normaliseParsedMediaInfo,
  ParsedMediaInfo,
} from '../../../utils/index.js';
import { config as appConfig } from '../../../config/index.js';
import {
  BaseDebridAddon,
  BaseDebridConfigSchema,
  SearchMetadata,
} from '../debrid.js';
import {
  BaseNabApi,
  Capabilities,
  SearchResponse,
  SearchResultItem,
} from './api.js';
import { sendsParam } from './query-styles.js';
import {
  createQueryLimit,
  getTitleLanguagesForUrl,
  titleContainsAirDate,
} from '../../utils/general.js';

/**
 * Parse a comma-separated language string from a newznab/torznab attribute
 * into an array of canonical AIOStreams language names.
 */
export function parseNabLanguages(
  value: string | number | boolean | undefined
): string[] {
  if (typeof value !== 'string' || !value) return [];

  const seen = new Set<string>();
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => normaliseLanguage(v))
    .filter((v): v is string => !!v)
    .filter((v) => {
      if (seen.has(v)) return false;
      seen.add(v);
      return true;
    });
}

export function parseNabParsedFileInfo(args: {
  audioLanguages?: string | number | boolean;
  subtitleLanguages?: string | number | boolean;
}): ParsedMediaInfo | undefined {
  const languages = parseNabLanguages(args.audioLanguages);
  const subtitles = parseNabLanguages(args.subtitleLanguages);
  return normaliseParsedMediaInfo({
    mediaInfoQuality: 'indexer',
    languages: languages.length ? languages : undefined,
    subtitles: subtitles.length ? subtitles : undefined,
  });
}

export const NabAddonConfigSchema = BaseDebridConfigSchema.extend({
  url: z.string(),
  apiKey: z.string().optional(),
  apiPath: z.string().optional(),
  forceQuerySearch: z.boolean().default(false),
  paginate: z.boolean().default(false),
  forceInitialLimit: z.number().min(1).max(10000).optional(),
  seasonEpisodeStrategy: z
    .enum(['episode', 'season', 'episodeFirst', 'dynamic'])
    .default('episode'),
});
export type NabAddonConfig = z.infer<typeof NabAddonConfigSchema>;

interface SearchResultMetadata {
  searchType: 'id' | 'query';
  capabilities: Capabilities;
}

function isRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /\b429\b|too many requests/i.test(message);
}

export abstract class BaseNabAddon<
  C extends NabAddonConfig,
  A extends BaseNabApi<'torznab' | 'newznab'>,
> extends BaseDebridAddon<C> {
  abstract api: A;

  private async fetchQueryBatch(
    searchFunction: string,
    queryParams: Record<string, string>,
    queries: string[],
    queryLimit: ReturnType<typeof createQueryLimit>
  ): Promise<{
    results: SearchResultItem<A['namespace']>[];
    rateLimitError?: unknown;
  }> {
    const settled = await Promise.allSettled(
      queries.map((q) =>
        queryLimit(() =>
          this.fetchResults(searchFunction, { ...queryParams, q })
        )
      )
    );

    const results: SearchResultItem<A['namespace']>[] = [];
    let rateLimitError: unknown;
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        results.push(...item.value);
      } else if (isRateLimitError(item.reason)) {
        rateLimitError ??= item.reason;
      } else {
        throw item.reason;
      }
    }

    return { results, rateLimitError };
  }

  protected async performSearch(
    parsedId: ParsedId,
    metadata: SearchMetadata
  ): Promise<{
    results: SearchResultItem<A['namespace']>[];
    meta: SearchResultMetadata;
  }> {
    const forceIncludeSeasonEpInParams = ['StremThru'];
    const start = Date.now();
    const queryParams: Record<string, string> = {};
    const queryLimit = createQueryLimit();
    const hasTvdbEpisodeMapping =
      metadata.tvdbId != null &&
      metadata.tvdbSeason !== undefined &&
      metadata.tvdbEpisode !== undefined;
    let capabilities: Capabilities;
    let searchType: SearchResultMetadata['searchType'] = 'id';
    try {
      capabilities = await this.api.getCapabilities();
    } catch (error) {
      throw new Error(
        `Could not get capabilities: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    this.logger.debug(`Capabilities: ${JSON.stringify(capabilities)}`);

    let chosenFunction = this.getSearchFunction(
      parsedId.mediaType,
      capabilities.searching
    );
    const canUseTvdbEpisodeMapping =
      hasTvdbEpisodeMapping &&
      chosenFunction?.capabilities.supportedParams.includes('tvdbid');
    const preferQuerySearch =
      this.userData.forceQuerySearch ||
      (metadata.forceQuerySearch && !canUseTvdbEpisodeMapping);
    if (preferQuerySearch && capabilities.searching.search?.available) {
      chosenFunction = {
        capabilities: capabilities.searching.search,
        function: 'search',
      };
    }
    if (!chosenFunction)
      throw new Error(
        `Could not find a search function for ${capabilities.server.title}`
      );

    const { capabilities: searchCapabilities, function: searchFunction } =
      chosenFunction;
    this.logger.debug(`Using search function: ${searchFunction}`, {
      searchCapabilities,
    });

    const style = this.api.style;
    queryParams.limit = String(
      this.userData.forceInitialLimit === undefined && style.pageSize
        ? style.pageSize
        : Math.min(
            this.userData.forceInitialLimit ??
              capabilities.limits?.max ??
              10000,
            appConfig.builtins.nab.maxResults
          )
    );
    const categories = style.categories?.(
      parsedId.mediaType === 'movie' ? 'movie' : 'series',
      capabilities.categories ?? []
    );
    if (categories?.length) queryParams.cat = categories.join(',');

    if (preferQuerySearch) {
    } else if (
      // prefer tvdb ID over imdb ID for series
      parsedId.mediaType === 'series' &&
      searchCapabilities.supportedParams.includes('tvdbid') &&
      metadata.tvdbId
    ) {
      queryParams.tvdbid = metadata.tvdbId.toString();
    } else if (
      searchCapabilities.supportedParams.includes('imdbid') &&
      metadata.imdbId
    )
      queryParams.imdbid = metadata.imdbId.replace('tt', '');
    else if (
      searchCapabilities.supportedParams.includes('tmdbid') &&
      metadata.tmdbId
    )
      queryParams.tmdbid = metadata.tmdbId.toString();
    else if (
      searchCapabilities.supportedParams.includes('tvdbid') &&
      metadata.tvdbId
    )
      queryParams.tvdbid = metadata.tvdbId.toString();

    // A TVDB ID search uses TVDB numbering when metadata resolved it.
    const searchSeason =
      queryParams.tvdbid && metadata.tvdbSeason !== undefined
        ? metadata.tvdbSeason
        : (metadata.externalSeason ?? parsedId.season);
    const searchEpisode =
      queryParams.tvdbid && metadata.tvdbEpisode !== undefined
        ? metadata.tvdbEpisode
        : (metadata.externalEpisode ?? parsedId.episode);
    if (
      ((!preferQuerySearch &&
        searchCapabilities.supportedParams.includes('season')) ||
        forceIncludeSeasonEpInParams.includes(
          capabilities.server.title || ''
        )) &&
      searchSeason
    )
      queryParams.season = searchSeason.toString();
    if (
      ((!preferQuerySearch &&
        searchCapabilities.supportedParams.includes('ep')) ||
        forceIncludeSeasonEpInParams.includes(
          capabilities.server.title || ''
        )) &&
      searchEpisode
    )
      queryParams.ep = searchEpisode.toString();
    if (
      !preferQuerySearch &&
      searchCapabilities.supportedParams.includes('year') &&
      sendsParam(style, 'year') &&
      metadata.year &&
      parsedId.mediaType === 'movie'
    )
      queryParams.year = metadata.year.toString();

    // date-based shows: numeric season/ep params return nothing, the Sonarr
    // daily convention (season=YYYY&ep=MM/DD) is what indexers understand
    const isDailySearch =
      parsedId.mediaType === 'series' &&
      metadata.isDateBased &&
      metadata.episodeAirDate &&
      queryParams.season !== undefined &&
      queryParams.ep !== undefined;
    // preserve the numeric season/ep so we can fall back to them if the daily
    // search misses
    let numericFallbackParams: Record<string, string> | undefined;
    if (isDailySearch) {
      // queryParams still holds the numeric season/ep here
      numericFallbackParams = { ...queryParams };
      const [yyyy, mm, dd] = metadata.episodeAirDate!.split('-');
      queryParams.season = yyyy;
      queryParams.ep = `${mm}/${dd}`;
    }

    queryParams.extended = '1';

    const canApplySeasonPackStrategy =
      parsedId.mediaType === 'series' &&
      !this.userData.forceQuerySearch &&
      !isDailySearch &&
      searchCapabilities.supportedParams.includes('season') &&
      queryParams.season &&
      queryParams.ep;

    let primaryParams = queryParams;
    let fallbackParams: Record<string, string> | undefined;
    if (canApplySeasonPackStrategy) {
      const { ep, ...seasonOnlyParams } = queryParams;
      let strategy = this.userData.seasonEpisodeStrategy;
      if (strategy === 'dynamic') {
        strategy = metadata.ongoingSeason ? 'episode' : 'season';
      }
      if (strategy === 'season') {
        primaryParams = seasonOnlyParams;
      } else if (strategy === 'episodeFirst') {
        fallbackParams = seasonOnlyParams;
      }
    }

    let queries: string[] = [];
    let queryWaves: string[][] = [];
    if (
      !queryParams.imdbid &&
      !queryParams.tmdbid &&
      !queryParams.tvdbid &&
      searchCapabilities.supportedParams.includes('q') &&
      metadata.primaryTitle
    ) {
      queryWaves = metadata.forceQuerySearch
        ? this.buildAmbiguousAnimeQueryWaves(parsedId, metadata)
        : [];
      queries =
        queryWaves.length > 0
          ? []
          : this.buildQueries(parsedId, metadata, {
              // add year if it is not already in the query params
              addYear: !queryParams.year,
              // add season and episode if they are not already in the query params
              // some endpoints won't return results with season/ep in query
              addSeasonEpisode: forceIncludeSeasonEpInParams.includes(
                capabilities.server.title || ''
              )
                ? false
                : !queryParams.season && !queryParams.ep,
              titleLanguages: getTitleLanguagesForUrl(
                this.userData.url,
                this.id
              ),
            });
      searchType = 'query';
    }
    if (
      preferQuerySearch &&
      !queryParams.imdbid &&
      !queryParams.tmdbid &&
      !queryParams.tvdbid &&
      queries.length === 0 &&
      queryWaves.length === 0
    ) {
      throw new Error(
        `Query search was requested for ${capabilities.server.title}, but the selected search function does not support q`
      );
    }
    queryParams.extended = '1';
    let results: SearchResultItem<A['namespace']>[] = [];
    if (queryWaves.length > 0) {
      this.logger.debug('Performing query waves', { waves: queryWaves });
      for (const wave of queryWaves) {
        const waveResult = await this.fetchQueryBatch(
          searchFunction,
          queryParams,
          wave,
          queryLimit
        );
        results.push(...waveResult.results);
        if (results.length > 0) {
          break;
        }
        if (waveResult.rateLimitError) {
          throw waveResult.rateLimitError;
        }
      }
    } else if (queries.length > 0) {
      this.logger.debug('Performing queries', { queries });
      const searchResult = await this.fetchQueryBatch(
        searchFunction,
        queryParams,
        queries,
        queryLimit
      );
      if (searchResult.rateLimitError && searchResult.results.length === 0) {
        throw searchResult.rateLimitError;
      }
      results = searchResult.results;
    } else {
      const canApplySeasonPackStrategy =
        parsedId.mediaType === 'series' &&
        !this.userData.forceQuerySearch &&
        searchCapabilities.supportedParams.includes('season') &&
        queryParams.season &&
        queryParams.ep;

      let primaryParams = queryParams;
      let fallbackParams: Record<string, string> | undefined;
      if (canApplySeasonPackStrategy) {
        const { ep, ...seasonOnlyParams } = queryParams;
        let strategy = this.userData.seasonPackStrategy;
        if (strategy === 'dynamic') {
          strategy =
            metadata.ongoingSeason === true
              ? 'episodeOnly'
              : 'seasonPackFirstEpisodeFallback';
        }
        if (strategy === 'seasonPackFirstEpisodeFallback') {
          primaryParams = seasonOnlyParams;
          fallbackParams = queryParams;
        } else if (strategy === 'episodeFirstSeasonPackFallback') {
          fallbackParams = seasonOnlyParams;
        }
      }
    } else {
      results = await this.fetchResults(searchFunction, primaryParams);
      if (results.length === 0 && fallbackParams) {
        this.logger.debug(
          'No results for initial search, retrying with alternate season/episode params',
          { season: queryParams.season, episode: queryParams.ep }
        );
        results = await this.fetchResults(searchFunction, fallbackParams);
      }
      if (
        isDailySearch &&
        numericFallbackParams &&
        !results.some((r) =>
          titleContainsAirDate(r.title, metadata.airDates ?? [])
        )
      ) {
        this.logger.debug(
          'No air-date match for daily search, retrying with numeric season/episode params',
          {
            airDate: metadata.episodeAirDate,
            season: numericFallbackParams.season,
            episode: numericFallbackParams.ep,
          }
        );
        results = await this.fetchResults(
          searchFunction,
          numericFallbackParams
        );
      }
    }
    this.logger.info(
      `Completed search for ${capabilities.server.title} in ${getTimeTakenSincePoint(start)}`,
      {
        results: results.length,
      }
    );
    return {
      results: results,
      meta: {
        searchType,
        capabilities,
      },
    };
  }

  private getSearchFunction(
    type: string,
    searching: Capabilities['searching']
  ) {
    const available = Object.keys(searching);
    this.logger.debug(
      `Available search functions: ${JSON.stringify(available)}`
    );
    if (this.userData.forceQuerySearch) {
      // dont use specific search functions when force query search is enabled
    } else if (type === 'movie') {
      const movieSearch = available.find((s) =>
        s.toLowerCase().includes('movie')
      );
      if (movieSearch && searching[movieSearch].available)
        return {
          capabilities: searching[movieSearch],
          function: 'movie',
        };
    } else {
      const tvSearch = available.find((s) => s.toLowerCase().includes('tv'));
      if (tvSearch && searching[tvSearch].available)
        return {
          capabilities: (searching as any)[tvSearch],
          function: 'tvsearch',
        };
    }
    if ((searching as any).search.available)
      return { capabilities: (searching as any).search, function: 'search' };
    return undefined;
  }

  private async fetchResults(
    searchFunction: string,
    params: Record<string, string>
  ): Promise<SearchResultItem<A['namespace']>[]> {
    const queryLimit = createQueryLimit();
    const maxPages = appConfig.builtins.nab.maxPages;

    const initialResponse: SearchResponse<A['namespace']> =
      await this.api.search(searchFunction, params);
    let allResults = [...initialResponse.results];

    this.logger.debug('Initial search response', {
      resultsCount: initialResponse.results.length,
      offset: initialResponse.offset,
      total: initialResponse.total,
    });

    const identity = (r: SearchResultItem<A['namespace']>): string =>
      r.guid ?? r.enclosure?.[0]?.url ?? r.title;

    // if both first and last items are duplicates, the page is likely a duplicate
    const areResultsDuplicate = (
      existing: SearchResultItem<A['namespace']>[],
      newResults: SearchResultItem<A['namespace']>[]
    ): boolean => {
      if (newResults.length === 0) return false;

      const firstNew = identity(newResults[0]);
      const lastNew = identity(newResults[newResults.length - 1]);

      const firstExists = existing.some((r) => identity(r) === firstNew);
      const lastExists = existing.some((r) => identity(r) === lastNew);

      return firstExists && lastExists;
    };

    if (!this.userData.paginate) {
      this.logger.info(
        'Pagination handling is disabled, returning initial results only'
      );
      return allResults;
    }

    if (initialResponse.total !== undefined && initialResponse.total > 0) {
      const limit =
        initialResponse.results.length > 0
          ? initialResponse.results.length
          : parseInt(params.limit || '100', 10);
      const total = initialResponse.total;
      const initialOffset = initialResponse.offset || 0;

      // Calculate how many more pages we need
      const remainingResults = total - (initialOffset + limit);
      if (remainingResults > 0) {
        const additionalPages = Math.ceil(remainingResults / limit);
        const pagesToFetch = Math.min(additionalPages, maxPages - 1); // -1 because we already fetched first page

        if (pagesToFetch > 0) {
          this.logger.debug('Fetching additional pages with known total', {
            total,
            limit,
            pagesToFetch,
            remainingResults,
          });

          // Create requests for all remaining pages in parallel
          const pagePromises = Array.from({ length: pagesToFetch }, (_, i) => {
            const offset = initialOffset + limit * (i + 1);
            return queryLimit(
              () =>
                this.api.search(searchFunction, {
                  ...params,
                  offset: offset.toString(),
                }) as Promise<SearchResponse<A['namespace']>>
            );
          });

          const pageResponses = await Promise.all(pagePromises);
          for (const response of pageResponses) {
            if (areResultsDuplicate(allResults, response.results)) {
              this.logger.warn(
                'Detected duplicate results in paginated response. Indexer may not support offset parameter despite claiming support. Stopping pagination.'
              );
              break;
            }
            allResults.push(...response.results);
          }
        }
      }
    } else {
      // keep fetching until we get empty results or hit max pages
      let pageCount = 1;
      let currentOffset =
        (initialResponse.offset || 0) + initialResponse.results.length;
      const limit =
        initialResponse.results.length > 0
          ? initialResponse.results.length
          : parseInt(params.limit || '100', 10);

      this.logger.debug('Fetching pages without known total', {
        initialResultsCount: initialResponse.results.length,
        limit,
      });

      while (pageCount < maxPages) {
        const response: SearchResponse<A['namespace']> = await this.api.search(
          searchFunction,
          {
            ...params,
            offset: currentOffset.toString(),
          }
        );

        if (response.results.length === 0) {
          this.logger.debug('Received empty page, stopping pagination');
          break;
        }

        if (areResultsDuplicate(allResults, response.results)) {
          this.logger.warn(
            'Detected duplicate results in paginated response. Indexer may not support offset parameter. Stopping pagination.'
          );
          break;
        }

        allResults.push(...response.results);
        currentOffset += response.results.length;
        pageCount++;

        this.logger.debug('Fetched additional page', {
          pageCount,
          resultsInPage: response.results.length,
          totalResults: allResults.length,
        });

        // if this page returned less results than the limit, we can assume there are no more pages
        if (response.results.length < limit) {
          this.logger.debug(
            'Received less results than limit, assuming last page'
          );
          break;
        }
      }

      if (pageCount >= maxPages) {
        this.logger.warn(
          `Reached maximum page limit (${maxPages}), stopping pagination`
        );
      }
    }

    this.logger.info('Completed fetching all results', {
      totalResults: allResults.length,
    });

    return allResults;
  }
}
