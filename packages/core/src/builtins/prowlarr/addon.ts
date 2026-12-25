import { BaseDebridAddon, BaseDebridConfigSchema } from '../base/debrid.js';
import { z } from 'zod';
import { createLogger, getTimeTakenSincePoint } from '../../utils/index.js';
import { config as appConfig } from '../../config/index.js';
import ProwlarrApi, {
  ProwlarrApiIndexer,
  ProwlarrApiSearchItem,
  ProwlarrApiError,
  ProwlarrApiTagItem,
} from './api.js';
import { ParsedId } from '../../utils/id-parser.js';
import { SearchMetadata } from '../base/debrid.js';
import { Torrent, NZB } from '../../debrid/index.js';
import {
  extractInfoHashFromMagnet,
  extractTrackersFromMagnet,
  validateInfoHash,
} from '../utils/debrid.js';
import {
  createQueryLimit,
  getTitleLanguagesForUrl,
  proxyNzbs,
} from '../utils/general.js';
import { hashNzbUrl, prowlarrNzbHash } from '../../debrid/utils.js';
import { toUnixSeconds, usenetKey } from '../../release-blocklist/index.js';
import { getYearlessQueries } from '../utils/yearless.js';

export const ProwlarrAddonConfigSchema = BaseDebridConfigSchema.extend({
  url: z.string(),
  apiKey: z.string(),
  indexers: z.array(z.string()),
  tags: z.array(z.string()),
  sources: z.array(z.string()).optional(),
  proxyAuth: z.string().optional(),
});

export type ProwlarrAddonConfig = z.infer<typeof ProwlarrAddonConfigSchema>;

const logger = createLogger('prowlarr');

export class ProwlarrAddon extends BaseDebridAddon<ProwlarrAddonConfig> {
  readonly id = 'prowlarr';
  readonly name = 'Prowlarr';
  readonly version = '1.0.0';
  readonly logger = logger;
  readonly api: ProwlarrApi;

  public static preconfiguredIndexers: ProwlarrApiIndexer[] | undefined;

  private readonly preconfiguredInstance: boolean;
  private readonly indexers: string[] = [];
  private readonly tags: string[] = [];
  private readonly sources: string[] = [];
  constructor(config: ProwlarrAddonConfig, clientIp?: string) {
    super(config, ProwlarrAddonConfigSchema, clientIp);

    this.preconfiguredInstance =
      appConfig.builtins.prowlarr.url === config.url &&
      appConfig.builtins.prowlarr.apiKey === config.apiKey;
    this.indexers = config.indexers.map((x) => x.toLowerCase());
    this.tags = config.tags.map((x) => x.toLowerCase());
    this.sources = (config.sources ?? []).map((x) => x.toLowerCase());
    this.api = new ProwlarrApi({
      baseUrl: config.url,
      apiKey: config.apiKey,
      timeout: appConfig.builtins.prowlarr.searchTimeout,
    });
  }

  public static async fetchpreconfiguredIndexers(): Promise<void> {
    if (this.preconfiguredIndexers) return;
    if (!appConfig.builtins.prowlarr.url || !appConfig.builtins.prowlarr.apiKey)
      return;
    const api = new ProwlarrApi({
      baseUrl: appConfig.builtins.prowlarr.url,
      apiKey: appConfig.builtins.prowlarr.apiKey,
      timeout: 5000,
    });
    const data = await api.indexers();
    logger.debug(`Fetched ${data.length} preconfigured indexers`);
    let filterReasons: Map<string, number> = new Map();

    this.preconfiguredIndexers = data.filter((indexer) => {
      if (!indexer.enable) {
        filterReasons.set(
          'not enabled',
          (filterReasons.get('not enabled') ?? 0) + 1
        );
        return false;
      }
      // if (indexer.protocol !== 'torrent') {
      //   filterReasons.set(
      //     'not torrent protocol',
      //     (filterReasons.get('not torrent protocol') ?? 0) + 1
      //   );
      //   return false;
      // }
      if (appConfig.builtins.prowlarr.indexers?.length) {
        if (
          ![
            indexer.name.toLowerCase(),
            indexer.sortName.toLowerCase(),
            indexer.definitionName.toLowerCase(),
          ].some((x) =>
            appConfig.builtins.prowlarr.indexers
              ?.map((x) => x.toLowerCase())
              .includes(x)
          )
        ) {
          filterReasons.set(
            'not in preconfigured indexers',
            (filterReasons.get('not in preconfigured indexers') ?? 0) + 1
          );
          return false;
        }
      }
      return true;
    });
    logger.debug(
      `Set ${this.preconfiguredIndexers?.length} preconfigured indexers`
    );
    if (filterReasons.size > 0) {
      logger.debug(
        `Filter reasons: ${Array.from(filterReasons.entries())
          .map(([key, value]) => `${key}: ${value}`)
          .join(', ')}`
      );
    }
  }

  /**
   * Get indexers filtered by protocol (torrent or usenet)
   */
  private async getIndexersByProtocol(
    protocol: 'torrent' | 'usenet'
  ): Promise<ProwlarrApiIndexer[]> {
    let availableIndexers: ProwlarrApiIndexer[] = [];
    let chosenTags: number[] = [];

    if (this.preconfiguredInstance && ProwlarrAddon.preconfiguredIndexers) {
      availableIndexers = ProwlarrAddon.preconfiguredIndexers;
    } else {
      try {
        availableIndexers = await this.api.indexers();
      } catch (error) {
        if (error instanceof ProwlarrApiError) {
          throw new Error(
            `Failed to get Prowlarr indexers: ${error.message}: ${error.status} - ${error.statusText}`
          );
        }
        throw new Error(`Failed to get Prowlarr indexers: ${error}`);
      }
    }

    try {
      const tags = await this.api.tags();
      chosenTags = tags
        .filter((tag) => this.tags.includes(tag.label.toLowerCase()))
        .map((tag) => tag.id);
    } catch (error) {
      logger.warn(`Failed to get Prowlarr tags: ${error}`);
    }

    const chosenIndexers = availableIndexers.filter(
      (indexer) =>
        indexer.enable &&
        indexer.protocol === protocol &&
        ((!this.indexers.length && !chosenTags.length) ||
          (chosenTags.length &&
            indexer.tags.some((tag) => chosenTags.includes(tag))) ||
          (this.indexers.length &&
            (this.indexers.includes(indexer.name.toLowerCase()) ||
              this.indexers.includes(indexer.definitionName.toLowerCase()) ||
              this.indexers.includes(indexer.sortName.toLowerCase()))))
    );

    this.logger.info(
      `Chosen ${protocol} indexers: ${chosenIndexers.map((indexer) => indexer.name).join(', ')}`
    );
    return chosenIndexers;
  }

  /**
   * Common search method that performs the actual Prowlarr API search
   * @param protocol - The protocol type ('torrent' or 'usenet')
   * @param parsedId - The parsed content ID
   * @param metadata - Search metadata
   * @returns Array of search results from Prowlarr
   */
  private async performSearch(
    protocol: 'torrent' | 'usenet',
    parsedId: ParsedId,
    metadata: SearchMetadata
  ): Promise<ProwlarrApiSearchItem[]> {
    if (this.sources.length > 0 && !this.sources.includes(protocol)) {
      return [];
    }

    const queryLimit = createQueryLimit();
    const chosenIndexers = await this.getIndexersByProtocol(protocol);
    if (chosenIndexers.length === 0) {
      this.logger.warn(`No ${protocol} indexers available`);
      return [];
    }

    const queries = this.buildQueries(parsedId, metadata, {
      titleLanguages: getTitleLanguagesForUrl(this.userData.url, this.id),
    });
    if (queries.length === 0) {
      return [];
    }

    const runQueries = async (
      queryList: string[],
      indexerIds = chosenIndexers.map((indexer) => indexer.id)
    ) =>
      (
        await Promise.all(
          queryList.map((q) =>
            queryLimit(async () => {
              const start = Date.now();
              const data = await this.api.search({
                query: q,
                indexerIds,
                type: 'search',
                limit: 2000,
              });
              this.logger.info(
                `Prowlarr ${protocol} search for ${q} took ${getTimeTakenSincePoint(start)}`,
                { results: data.length }
              );
              return data;
            })
          )
        )
      ).flat();

    const results = await runQueries(queries);
    const yearlessFallback = appConfig.builtins.scrape.yearlessMovieFallback;
    if (
      parsedId.mediaType === 'movie' &&
      metadata.year &&
      yearlessFallback.enabled
    ) {
      const identity = (result: ProwlarrApiSearchItem) => {
        // Signed download URLs can rotate between searches for the same GUID.
        if (protocol === 'usenet') {
          return result.guid
            ? `${result.indexerId}:${result.guid}`
            : result.downloadUrl;
        }
        const { infoHash, downloadUrl } = this.getTorrentSource(result);
        return infoHash ?? downloadUrl;
      };
      const fallbackIndexerIds = chosenIndexers
        .filter(
          (indexer) =>
            new Set(
              results
                .filter((result) => result.indexerId === indexer.id)
                .map(identity)
                .filter(Boolean)
            ).size < yearlessFallback.resultThreshold
        )
        .map((indexer) => indexer.id);
      if (fallbackIndexerIds.length > 0) {
        const yearlessQueries = getYearlessQueries(queries, metadata.year);
        if (yearlessQueries.length > 0) {
          this.logger.info(
            `Year-constrained Prowlarr ${protocol} movie search returned too few unique results; retrying without year`,
            {
              indexerIds: fallbackIndexerIds,
              threshold: yearlessFallback.resultThreshold,
              queries: yearlessQueries,
            }
          );
          try {
            results.push(
              ...(await runQueries(yearlessQueries, fallbackIndexerIds))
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
      if (protocol === 'usenet') {
        const seen = new Set<string>();
        return results.filter((result) => {
          const key = identity(result);
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      }
    }
    return results;
  }

  private getTorrentSource(result: ProwlarrApiSearchItem) {
    const magnetUrl = result.guid?.includes('magnet:')
      ? result.guid
      : undefined;
    const downloadUrl = result.magnetUrl?.startsWith('http')
      ? result.magnetUrl
      : result.downloadUrl;
    const infoHash = validateInfoHash(
      result.infoHash ||
        (magnetUrl ? extractInfoHashFromMagnet(magnetUrl) : undefined)
    );
    return { magnetUrl, downloadUrl, infoHash };
  }

  protected async _searchTorrents(parsedId: ParsedId): Promise<Torrent[]> {
    const metadata = await this.getSearchMetadata();
    const results = await this.performSearch('torrent', parsedId, metadata);
    if (results.length === 0) {
      return [];
    }

    const seenTorrents = new Set<string>();
    const torrents: Torrent[] = [];

    for (const result of results) {
      const { magnetUrl, downloadUrl, infoHash } =
        this.getTorrentSource(result);
      if (!infoHash && !downloadUrl) continue;
      if (seenTorrents.has(infoHash ?? downloadUrl!)) {
        continue;
      }
      seenTorrents.add(infoHash ?? downloadUrl!);

      torrents.push({
        hash: infoHash,
        guid: result.guid,
        downloadUrl,
        sources: magnetUrl ? extractTrackersFromMagnet(magnetUrl) : [],
        seeders: result.seeders,
        title: result.title,
        size: result.size,
        indexer: result.indexer,
        age: result.ageHours >= 0 ? Math.ceil(result.ageHours) : undefined,
        type: 'torrent',
      });
    }
    return torrents;
  }

  protected async _searchNzbs(parsedId: ParsedId): Promise<NZB[]> {
    const metadata = await this.getSearchMetadata();
    const results = await this.performSearch('usenet', parsedId, metadata);
    if (results.length === 0) {
      return [];
    }

    const seenNzbs = new Set<string>();
    const nzbs: NZB[] = [];
    for (const result of results) {
      const nzbUrl = result.downloadUrl ?? result.guid;
      if (!nzbUrl) continue;
      if (seenNzbs.has(nzbUrl)) continue;
      seenNzbs.add(nzbUrl);

      const hash = result.guid
        ? prowlarrNzbHash(nzbUrl, result.indexer, result.guid)
        : hashNzbUrl(nzbUrl);

      const nzb: NZB = {
        hash,
        nzb: nzbUrl,
        age: result.ageHours >= 0 ? Math.ceil(result.ageHours) : undefined,
        title: result.title,
        size: result.size,
        indexer: result.indexer,
        type: 'usenet',
        infoUrl: result.infoUrl,
      };
      const releaseKey = usenetKey(
        result.size,
        null,
        toUnixSeconds(result.publishDate)
      );
      if (releaseKey) nzb.releaseKey = releaseKey;
      nzbs.push(nzb);
    }
    if (this.userData.proxyAuth) {
      await proxyNzbs(nzbs, this.userData.proxyAuth);
    }
    return nzbs;
  }
}
