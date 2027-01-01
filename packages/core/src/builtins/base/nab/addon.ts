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
import { getYearlessQueries } from '../../utils/yearless.js';

/**
 * Parse a comma-separated language string from a newznab/torznab attribute
 * into an array of canonical AIOStreams language names.
 */
export function parseNabLanguages(
  value: string | number | boolean | undefined
): string[] {
  if (typeof value !== 'string' || !value) {
    return [];
  }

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

export abstract class BaseNabAddon<
  C extends NabAddonConfig,
  A extends BaseNabApi<'torznab' | 'newznab'>,
> extends BaseDebridAddon<C> {
  abstract api: A;

  protected abstract resultIdentity(
    result: SearchResultItem<A['namespace']>
  ): string | undefined;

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

    const chosenFunction = this.getSearchFunction(
      parsedId.mediaType,
      capabilities.searching
    );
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
    const categories =
      this.api.pathCategories ??
      style.categories?.(
        parsedId.mediaType === 'movie' ? 'movie' : 'series',
        capabilities.categories ?? []
      );
    if (categories?.length) queryParams.cat = categories.join(',');

    if (this.userData.forceQuerySearch) {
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

    // a tvdb id search is answered in tvdb's own numbering
    const searchSeason =
      (queryParams.tvdbid && metadata.tvdbSeason) || parsedId.season;
    const searchEpisode =
      (queryParams.tvdbid && metadata.tvdbEpisode) || parsedId.episode;
    if (
      ((!this.userData.forceQuerySearch &&
        searchCapabilities.supportedParams.includes('season')) ||
        forceIncludeSeasonEpInParams.includes(
          capabilities.server.title || ''
        )) &&
      searchSeason
    )
      queryParams.season = searchSeason.toString();
    if (
      ((!this.userData.forceQuerySearch &&
        searchCapabilities.supportedParams.includes('ep')) ||
        forceIncludeSeasonEpInParams.includes(
          capabilities.server.title || ''
        )) &&
      searchEpisode
    )
      queryParams.ep = searchEpisode.toString();
    if (
      !this.userData.forceQuerySearch &&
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
    if (
      !queryParams.imdbid &&
      !queryParams.tmdbid &&
      !queryParams.tvdbid &&
      searchCapabilities.supportedParams.includes('q') &&
      metadata.primaryTitle
    ) {
      queries = this.buildQueries(parsedId, metadata, {
        // add year if it is not already in the query params
        addYear: !queryParams.year,
        // add season and episode if they are not already in the query params
        // some endpoints won't return results with season/ep in query
        addSeasonEpisode: forceIncludeSeasonEpInParams.includes(
          capabilities.server.title || ''
        )
          ? false
          : !queryParams.season && !queryParams.ep,
        titleLanguages: getTitleLanguagesForUrl(this.userData.url, this.id),
      });
      searchType = 'query';
    }
    let results: SearchResultItem<A['namespace']>[] = [];
    if (queries.length > 0) {
      const runQueries = (
        params: Record<string, string>,
        queryList: string[] = queries
      ) => {
        this.logger.debug('Performing queries', { queries: queryList });
        return Promise.all(
          queryList.map((q) =>
            queryLimit(() =>
              this.fetchResults(searchFunction, { ...params, q })
            )
          )
        ).then((allResults) => allResults.flat());
      };

      results = await runQueries(primaryParams);
      if (results.length === 0 && fallbackParams) {
        this.logger.debug(
          'No results for initial queries, retrying with alternate season/episode params',
          { season: queryParams.season, episode: queryParams.ep }
        );
        results = await runQueries(fallbackParams);
      }

      const yearlessFallback = appConfig.builtins.scrape.yearlessMovieFallback;
      if (
        parsedId.mediaType === 'movie' &&
        metadata.year &&
        yearlessFallback.enabled
      ) {
        const uniqueCount = new Set(
          results.map((result) => this.resultIdentity(result)).filter(Boolean)
        ).size;
        if (uniqueCount < yearlessFallback.resultThreshold) {
          let yearlessParams = primaryParams;
          let yearlessQueries = queries;

          if (primaryParams.year) {
            const { year: _year, ...paramsWithoutYear } = primaryParams;
            yearlessParams = paramsWithoutYear;
          } else {
            yearlessQueries = getYearlessQueries(queries, metadata.year);
          }

          if (yearlessQueries.length > 0) {
            this.logger.info(
              'Year-constrained movie search returned too few unique results; retrying without year',
              {
                uniqueResults: uniqueCount,
                threshold: yearlessFallback.resultThreshold,
                queries: yearlessQueries,
              }
            );
            try {
              results.push(
                ...(await runQueries(yearlessParams, yearlessQueries))
              );
            } catch (error) {
              this.logger.warn(
                'Yearless movie fallback failed; keeping initial results',
                {
                  error: error instanceof Error ? error.message : String(error),
                }
              );
            }
          }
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
      results,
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
        const pagesToFetch = Math.min(additionalPages, maxPages - 1);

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
