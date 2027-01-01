import { fetch } from 'undici';
import {
  Cache,
  createLogger,
  DistributedLock,
  formatZodError,
  getSimpleTextHash,
  makeRequest,
} from '../../utils/index.js';
import { config as appConfig } from '../../config/index.js';
import z from 'zod';
import { searchWithBackgroundRefresh } from '../utils/general.js';

interface ProwlarrConfig {
  baseUrl: string;
  apiKey: string;
  timeout: number;
}

export class ProwlarrApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly statusText: string
  ) {
    super(message);
  }
}

const ProwlarrErrorSchema = z.object({
  message: z.string(),
  description: z.string(),
});

const ProwlarrApiTagItemSchema = z.object({
  label: z.string(),
  id: z.number(),
});
const ProwlarrApiTagsListSchema = z.array(ProwlarrApiTagItemSchema);
export type ProwlarrApiTagItem = z.infer<typeof ProwlarrApiTagItemSchema>;
// minimise schema to only include the fields we need
const ProwlarrApiIndexerSchema = z.object({
  id: z.number(),
  name: z.string(),
  sortName: z.string(),
  definitionName: z.string(),
  enable: z.boolean(),
  protocol: z.enum(['torrent', 'usenet']),
  tags: z.array(z.number()),
});

export type ProwlarrApiIndexer = z.infer<typeof ProwlarrApiIndexerSchema>;

const ProwlarrApiIndexersListSchema = z.array(ProwlarrApiIndexerSchema);

const ProwlarrApiSearchItemSchema = z.object({
  guid: z.string().optional(), // can sometimes be the raw magnet url
  ageHours: z.number(),
  publishDate: z.string().optional(),
  size: z.number(),
  indexer: z.string(),
  title: z.string(),
  downloadUrl: z.url().optional(),
  magnetUrl: z.url().optional(),
  infoUrl: z.string().optional(),
  infoHash: z.string().toLowerCase().optional(),
  seeders: z.number().optional(),
});

const ProwlarrApiSearchSchema = z.array(ProwlarrApiSearchItemSchema);

const logger = createLogger('prowlarr');

export type ProwlarrApiSearchItem = z.infer<typeof ProwlarrApiSearchItemSchema>;

class ProwlarrApi {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  private readonly baseApiPath = '/api/v1';

  // v2: the cached value is the result list, no longer wrapped with the
  // upstream response headers.
  private readonly searchCache = Cache.getInstance<
    string,
    ProwlarrApiSearchItem[]
  >('prowlarr-api:search:v2');

  private readonly indexersCache = Cache.getInstance<
    string,
    ProwlarrApiIndexer[]
  >('prowlarr-api:indexers:v2');

  private readonly tagsCache = Cache.getInstance<string, ProwlarrApiTagItem[]>(
    'prowlarr-api:tags:v2'
  );

  #headers: Record<string, string>;
  #timeout: number;
  #keyFingerprint: string;

  constructor(config: ProwlarrConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.#keyFingerprint = getSimpleTextHash(config.apiKey);
    this.#headers = {
      'Content-Type': 'application/json',
      'X-Api-Key': this.apiKey,
      'User-Agent': appConfig.http.defaultUserAgent,
    };
    this.#timeout = config.timeout;
  }

  async tags(): Promise<ProwlarrApiTagItem[]> {
    return this.tagsCache.wrap(
      () =>
        this.request<ProwlarrApiTagItem[]>(
          'tag',
          {},
          ProwlarrApiTagsListSchema
        ),
      `${this.baseUrl}:${this.#keyFingerprint}:tag`,
      appConfig.builtins.prowlarr.indexersCacheTtl
    );
  }

  async indexers(): Promise<ProwlarrApiIndexer[]> {
    return this.indexersCache.wrap(
      () =>
        this.request<ProwlarrApiIndexer[]>(
          'indexer',
          {},
          ProwlarrApiIndexersListSchema,
          3000
        ),
      `${this.baseUrl}:${this.#keyFingerprint}:indexer`,
      appConfig.builtins.prowlarr.indexersCacheTtl
    );
  }

  async search({
    query,
    indexerIds,
    type,
    limit,
    offset,
  }: {
    query: string;
    indexerIds: number[];
    type: 'search';
    limit?: number;
    offset?: number;
  }): Promise<ProwlarrApiSearchItem[]> {
    const cacheKey = `${this.baseUrl}:${this.#keyFingerprint}:${type}:${query}:${indexerIds.join(',')}:${limit}:${offset}`;

    return searchWithBackgroundRefresh({
      searchCache: this.searchCache,
      searchCacheKey: cacheKey,
      bgCacheKey: `prowlarr:${cacheKey}`,
      cacheTTL: appConfig.builtins.prowlarr.searchCacheTtl,
      fetchFn: () =>
        this.request<ProwlarrApiSearchItem[]>(
          'search',
          {
            query,
            type,
            indexerIds,
            ...(limit !== undefined && { limit }),
            ...(offset !== undefined && { offset }),
          },
          ProwlarrApiSearchSchema
        ),
      isEmptyResult: (result) => result.length === 0,
      logger,
    });
  }

  private getPath(endpoint: string) {
    return `${this.baseUrl}${this.baseApiPath}/${endpoint}`;
  }

  private async request<T>(
    endpoint: string,
    params: Record<
      string,
      string | number | boolean | (string | number)[]
    > = {},
    schema: z.ZodType<T>,
    timeout?: number
  ): Promise<T> {
    const { result } = await DistributedLock.getInstance().withLock(
      `${this.getPath(endpoint)}:${this.#keyFingerprint}:${JSON.stringify(params)}`,
      () => this._request(endpoint, params, schema, timeout),
      {
        timeout: timeout ?? this.#timeout,
        ttl: (timeout ?? this.#timeout) * 2,
      }
    );
    return result;
  }

  private async _request<T>(
    endpoint: string,
    params: Record<
      string,
      string | number | boolean | (string | number)[]
    > = {},
    schema: z.ZodType<T>,
    timeout?: number
  ): Promise<T> {
    const url = new URL(this.getPath(endpoint));
    const headers = this.#headers;

    // Create URLSearchParams and handle array parameters
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (Array.isArray(value)) {
        // Handle array parameters by adding multiple entries with the same key
        value.forEach((item) => searchParams.append(key, String(item)));
      } else {
        // Handle non-array parameters
        searchParams.append(key, String(value));
      }
    }

    url.search = searchParams.toString();
    const response = await makeRequest(url.toString(), {
      method: 'GET',
      headers,
      timeout: timeout ?? this.#timeout,
    });

    if (!response.ok) {
      try {
        throw new ProwlarrApiError(
          ProwlarrErrorSchema.parse(await response.json()).message,
          response.status,
          response.statusText
        );
      } catch (error) {
        throw new ProwlarrApiError(
          `Generic HTTP error: ${response.status} - ${response.statusText}`,
          response.status,
          response.statusText
        );
      }
    }

    const { success, data, error } = schema.safeParse(await response.json());

    if (!success) {
      throw new ProwlarrApiError(
        `Prowlarr API error: ${formatZodError(error)}`,
        response.status,
        response.statusText
      );
    }

    return data;
  }
}

export default ProwlarrApi;
