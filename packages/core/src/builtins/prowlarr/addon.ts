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
const PRECONFIGURED_ERROR_BACKOFF_MS = 30_000;
const PRECONFIGURED_EMPTY_THROTTLE_MS = 5_000;
const stripTrailingSlashes = (url: string) => url.replace(/\/+$/, '');
const makeSourceKey = (url: string, apiKey: string) =>
  `${stripTrailingSlashes(url)}|${apiKey}`;

export class ProwlarrAddon extends BaseDebridAddon<ProwlarrAddonConfig> {
  readonly id = 'prowlarr';
  readonly name = 'Prowlarr';
  readonly version = '1.0.0';
  readonly logger = logger;
  readonly api: ProwlarrApi;

  public static preconfiguredIndexers: ProwlarrApiIndexer[] | undefined;
  private static rawPreconfiguredIndexers: ProwlarrApiIndexer[] | undefined;
  private static preconfiguredSourceKey: string | undefined;
  private static preconfiguredActiveKey: string | undefined;
  private static preconfiguredGeneration = 0;
  private static preconfiguredLastFailedAt = 0;
  private static preconfiguredLastFailedKey: string | undefined;
  private static preconfiguredLastEmptyAt = 0;
  private static preconfiguredRefreshInFlight: {
    key: string;
    promise: Promise<void>;
  } | null = null;

  private readonly preconfiguredInstance: boolean;
  private readonly instanceSourceKey: string;
  private readonly indexers: string[] = [];
  private readonly tags: string[] = [];
  private readonly sources: string[] = [];
  constructor(config: ProwlarrAddonConfig, clientIp?: string) {
    super(config, ProwlarrAddonConfigSchema, clientIp);

    this.instanceSourceKey = makeSourceKey(config.url, config.apiKey);
    this.preconfiguredInstance =
      !!appConfig.builtins.prowlarr.url &&
      !!appConfig.builtins.prowlarr.apiKey &&
      makeSourceKey(
        appConfig.builtins.prowlarr.url,
        appConfig.builtins.prowlarr.apiKey
      ) === this.instanceSourceKey;
    this.indexers = config.indexers.map((x) => x.toLowerCase());
    this.tags = config.tags.map((x) => x.toLowerCase());
    this.sources = (config.sources ?? []).map((x) => x.toLowerCase());
    this.api = new ProwlarrApi({
      baseUrl: config.url,
      apiKey: config.apiKey,
      timeout: appConfig.builtins.prowlarr.searchTimeout,
    });
  }

  private static clearPreconfiguredState(): void {
    if (
      this.preconfiguredActiveKey !== undefined ||
      this.preconfiguredIndexers !== undefined
    ) {
      this.preconfiguredGeneration++;
    }
    this.preconfiguredActiveKey = undefined;
    this.preconfiguredIndexers = undefined;
    this.rawPreconfiguredIndexers = undefined;
    this.preconfiguredSourceKey = undefined;
    this.preconfiguredLastFailedAt = 0;
    this.preconfiguredLastFailedKey = undefined;
    this.preconfiguredLastEmptyAt = 0;
  }

  private static filterPreconfiguredIndexers(
    data: ProwlarrApiIndexer[],
    allowed: readonly string[] | undefined
  ): ProwlarrApiIndexer[] {
    const allowedSet = allowed?.length
      ? new Set(allowed.map((x) => x.toLowerCase()))
      : undefined;
    const filterReasons = new Map<string, number>();
    const filtered = data.filter((indexer) => {
      if (!indexer.enable) {
        filterReasons.set(
          'not enabled',
          (filterReasons.get('not enabled') ?? 0) + 1
        );
        return false;
      }
      if (
        allowedSet &&
        ![
          indexer.name.toLowerCase(),
          indexer.sortName.toLowerCase(),
          indexer.definitionName.toLowerCase(),
        ].some((x) => allowedSet.has(x))
      ) {
        filterReasons.set(
          'not in preconfigured indexers',
          (filterReasons.get('not in preconfigured indexers') ?? 0) + 1
        );
        return false;
      }
      return true;
    });
    logger.debug(`Set ${filtered.length} preconfigured indexers`);
    if (filterReasons.size > 0) {
      logger.debug(
        `Filter reasons: ${Array.from(filterReasons.entries())
          .map(([key, value]) => `${key}: ${value}`)
          .join(', ')}`
      );
    }
    return filtered;
  }

  private static syncCurrentPreconfiguredConfig(): string | undefined {
    const { url, apiKey, indexers: allowed } = appConfig.builtins.prowlarr;
    if (!url || !apiKey) {
      this.clearPreconfiguredState();
      return undefined;
    }
    const sourceKey = makeSourceKey(url, apiKey);
    if (this.preconfiguredActiveKey !== sourceKey) {
      this.preconfiguredGeneration++;
      this.preconfiguredActiveKey = sourceKey;
      this.preconfiguredIndexers = undefined;
      this.rawPreconfiguredIndexers = undefined;
      this.preconfiguredSourceKey = undefined;
      this.preconfiguredLastEmptyAt = 0;
    } else if (
      this.preconfiguredSourceKey === sourceKey &&
      this.rawPreconfiguredIndexers
    ) {
      this.preconfiguredIndexers = this.filterPreconfiguredIndexers(
        this.rawPreconfiguredIndexers,
        allowed
      );
    }
    return sourceKey;
  }

  public static async fetchpreconfiguredIndexers(): Promise<
    ProwlarrApiIndexer[] | undefined
  > {
    const sourceKey = this.syncCurrentPreconfiguredConfig();
    const { url, apiKey } = appConfig.builtins.prowlarr;
    if (!sourceKey || !url || !apiKey) {
      return undefined;
    }
    const expectedGeneration = this.preconfiguredGeneration;
    const api = new ProwlarrApi({
      baseUrl: url,
      apiKey,
      timeout: 5000,
    });
    let data: ProwlarrApiIndexer[];
    try {
      data = await api.indexers();
    } catch (error) {
      const current = appConfig.builtins.prowlarr;
      if (
        this.preconfiguredGeneration === expectedGeneration &&
        current.url &&
        current.apiKey &&
        makeSourceKey(current.url, current.apiKey) === sourceKey
      ) {
        this.preconfiguredLastFailedAt = Date.now();
        this.preconfiguredLastFailedKey = sourceKey;
      }
      throw error;
    }

    const current = appConfig.builtins.prowlarr;
    if (
      this.preconfiguredGeneration !== expectedGeneration ||
      !current.url ||
      !current.apiKey ||
      makeSourceKey(current.url, current.apiKey) !== sourceKey
    ) {
      return undefined;
    }

    this.preconfiguredLastFailedAt = 0;
    this.preconfiguredLastFailedKey = undefined;
    logger.debug(`Fetched ${data.length} preconfigured indexers`);
    this.preconfiguredSourceKey = sourceKey;
    this.rawPreconfiguredIndexers = data;
    this.preconfiguredIndexers = this.filterPreconfiguredIndexers(
      data,
      current.indexers
    );
    this.preconfiguredLastEmptyAt = data.length === 0 ? Date.now() : 0;
    return this.preconfiguredIndexers;
  }

  public static async refreshPreconfiguredIndexers(): Promise<void> {
    const sourceKey = this.syncCurrentPreconfiguredConfig();
    if (!sourceKey) {
      return;
    }
    const now = Date.now();
    if (
      this.preconfiguredLastFailedKey === sourceKey &&
      this.preconfiguredLastFailedAt > 0 &&
      now - this.preconfiguredLastFailedAt < PRECONFIGURED_ERROR_BACKOFF_MS
    ) {
      return;
    }
    if (
      this.preconfiguredSourceKey === sourceKey &&
      this.preconfiguredLastEmptyAt > 0 &&
      now - this.preconfiguredLastEmptyAt < PRECONFIGURED_EMPTY_THROTTLE_MS
    ) {
      return;
    }
    if (this.preconfiguredRefreshInFlight?.key === sourceKey) {
      return this.preconfiguredRefreshInFlight.promise;
    }
    const entry: { key: string; promise: Promise<void> } = {
      key: sourceKey,
      promise: Promise.resolve(),
    };
    entry.promise = (async () => {
      try {
        await this.fetchpreconfiguredIndexers();
      } catch (error) {
        logger.warn(
          `Failed to refresh preconfigured Prowlarr indexers: ${error}`
        );
      } finally {
        if (this.preconfiguredRefreshInFlight === entry) {
          this.preconfiguredRefreshInFlight = null;
        }
      }
    })();
    this.preconfiguredRefreshInFlight = entry;
    return entry.promise;
  }

  public static schedulePreconfiguredIndexersRefresh(): void {
    const sourceKey = this.syncCurrentPreconfiguredConfig();
    if (!sourceKey) return;
    void this.refreshPreconfiguredIndexers();
  }

  /**
   * Get indexers filtered by protocol (torrent or usenet)
   */
  private async getIndexersByProtocol(
    protocol: 'torrent' | 'usenet'
  ): Promise<ProwlarrApiIndexer[]> {
    let availableIndexers: ProwlarrApiIndexer[] = [];
    let chosenTags: number[] = [];

    const stillMatchesPreconfigured =
      this.preconfiguredInstance &&
      !!appConfig.builtins.prowlarr.url &&
      !!appConfig.builtins.prowlarr.apiKey &&
      makeSourceKey(
        appConfig.builtins.prowlarr.url,
        appConfig.builtins.prowlarr.apiKey
      ) === this.instanceSourceKey;

    try {
      availableIndexers = stillMatchesPreconfigured
        ? ((await ProwlarrAddon.fetchpreconfiguredIndexers()) ?? [])
        : await this.api.indexers();
    } catch (error) {
      if (error instanceof ProwlarrApiError) {
        throw new Error(
          `Failed to get Prowlarr indexers: ${error.message}: ${error.status} - ${error.statusText}`
        );
      }
      throw new Error(`Failed to get Prowlarr indexers: ${error}`);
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

    const searchPromises = queries.map((q) =>
      queryLimit(async () => {
        const start = Date.now();
        const data = await this.api.search({
          query: q,
          indexerIds: chosenIndexers.map((indexer) => indexer.id),
          type: 'search',
          limit: 2000,
        });
        this.logger.info(
          `Prowlarr ${protocol} search for ${q} took ${getTimeTakenSincePoint(start)}`,
          {
            results: data.length,
          }
        );
        return data;
      })
    );
    const allResults = await Promise.all(searchPromises);
    return allResults.flat();
  }

  protected async _searchTorrents(parsedId: ParsedId): Promise<Torrent[]> {
    const metadata = await this.getSearchMetadata();
    const results = await this.performSearch('torrent', parsedId, metadata);
    if (results.length === 0) return [];

    const seenTorrents = new Set<string>();
    const torrents: Torrent[] = [];

    for (const result of results) {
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
      if (!infoHash && !downloadUrl) continue;
      if (seenTorrents.has(infoHash ?? downloadUrl!)) continue;
      seenTorrents.add(infoHash ?? downloadUrl!);

      torrents.push({
        hash: infoHash,
        guid: result.guid,
        downloadUrl: downloadUrl,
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
    if (results.length === 0) return [];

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
