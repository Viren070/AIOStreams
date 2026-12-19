import { StremThru, StremThruError } from 'stremthru';
import {
  Env,
  appConfig,
  ServiceId,
  createLogger,
  getSimpleTextHash,
  Cache,
  DistributedLock,
  getTimeTakenSincePoint,
  makeUrlLogSafe,
} from '../utils/index.js';
import {
  selectFileInTorrentOrNZB,
  Torrent,
  hashNzbUrl,
  buildResolveKey,
  removeDownloadOnAbort,
  setNoLink,
  markNoLinkFailed,
  getNoLinkState,
  downloadScope,
  parseFileNames,
  selectableFileNames,
  selectableFiles,
} from './utils.js';
import {
  DebridServiceConfig,
  DebridDownload,
  PlaybackInfo,
  DebridError,
  TorrentDebridService,
  UsenetDebridService,
  DebridFailureCache,
} from './base.js';
import assert from 'assert';
import { queueStremThruMediaInfo } from '../media-info/sources/stremthru.js';
import { fileToAdd } from '../torrent/metainfo/index.js';

const logger = createLogger('debrid:stremthru');

const CHECK_CACHE_READ_BATCH = 500;

function convertStremThruError(error: StremThruError): DebridError {
  return new DebridError(error.message, {
    statusCode: error.statusCode,
    statusText: error.statusText,
    code: error.code,
    headers: error.headers,
    body: error.body,
    cause: 'cause' in error ? error.cause : undefined,
  });
}

export interface StremThruServiceConfig {
  serviceName: ServiceId;
  clientIp?: string;
  stremthru: {
    baseUrl: string;
    store: string;
    token: string;
  };
  capabilities: {
    torrents: boolean;
    usenet: boolean;
  };
  usenetOptions?: {
    alwaysCacheAndPlay?: boolean;
    neverAutoRemove?: boolean;
    treatUnknownAsCached?: boolean;
  };
  cacheAndPlayOptions?: {
    pollingInterval?: number;
    maxWaitTime?: number;
    // maxPolls?: number;
    // maxWaitTime?: number; // max wait time is inferred from pollingInterval * maxPolls,
    // though a max wait time config is more user friendly. so we support maxWaitTime, infer maxPolls instead./
  };
}

export class StremThruService
  implements TorrentDebridService, UsenetDebridService
{
  private readonly stremthru: StremThru;
  readonly serviceName: ServiceId;

  readonly capabilities: { torrents: boolean; usenet: boolean };
  private readonly cacheAndPlayOptions: {
    pollingInterval: number;
    maxWaitTime: number;
  };
  private readonly usenetOptions: {
    alwaysCacheAndPlay: boolean;
    neverAutoRemove: boolean;
    treatUnknownAsCached: boolean;
  };

  // Shared caches across all StremThruService instances.
  // Cache keys include serviceName + a hash of the token so different
  // services/accounts never collide; hashed because these keys reach log
  // lines (distributed locks) and file lock paths.
  private static playbackLinkCache = Cache.getInstance<string, string | null>(
    'st:link'
  );
  private static checkCache = Cache.getInstance<string, DebridDownload>(
    'st:check'
  );
  private static libraryCache = Cache.getInstance<string, DebridDownload[]>(
    'st:library'
  );

  constructor(private readonly config: StremThruServiceConfig) {
    this.serviceName = config.serviceName;
    this.capabilities = config.capabilities;
    this.usenetOptions = {
      alwaysCacheAndPlay: config.usenetOptions?.alwaysCacheAndPlay ?? false,
      neverAutoRemove: config.usenetOptions?.neverAutoRemove ?? false,
      treatUnknownAsCached: config.usenetOptions?.treatUnknownAsCached ?? false,
    };
    this.cacheAndPlayOptions = {
      pollingInterval: config.cacheAndPlayOptions?.pollingInterval ?? 5000,
      maxWaitTime: config.cacheAndPlayOptions?.maxWaitTime ?? 120000,
    };
    const timeouts = {
      add: 30000,
      global: 10000,
    };
    this.stremthru = new StremThru({
      baseUrl: config.stremthru.baseUrl,
      userAgent: appConfig.http.defaultUserAgent,
      auth: {
        store: config.stremthru.store,
        token: config.stremthru.token,
      },
      clientIp: config.clientIp,
      timeout: {
        global: timeouts.global,
        addMagnet: timeouts.add,
        addNewz: timeouts.add,
      },
    });
  }

  //  Shared check cache helpers

  private checkCacheKey(hash: string): string {
    return `${this.serviceName}:${getSimpleTextHash(hash)}`;
  }

  private async checkCacheGet(
    hash: string
  ): Promise<DebridDownload | undefined> {
    return await StremThruService.checkCache.get(this.checkCacheKey(hash));
  }

  private async checkCacheGetMany(
    hashes: string[]
  ): Promise<(DebridDownload | undefined)[]> {
    const results: (DebridDownload | undefined)[] = [];
    for (let i = 0; i < hashes.length; i += CHECK_CACHE_READ_BATCH) {
      const batch = hashes.slice(i, i + CHECK_CACHE_READ_BATCH);
      results.push(
        ...(await StremThruService.checkCache.getMany(
          batch.map((hash) => this.checkCacheKey(hash))
        ))
      );
    }
    return results;
  }

  private async checkCacheSet(debridDownload: DebridDownload): Promise<void> {
    try {
      await StremThruService.checkCache.set(
        this.checkCacheKey(debridDownload.hash!),
        debridDownload,
        appConfig.builtins.debrid.instantAvailabilityCacheTtl
      );
    } catch (err) {
      logger.error(
        `Failed to cache item ${debridDownload.hash} in the background:`,
        err
      );
    }
  }

  //  Shared library helpers (pagination, stale-while-revalidate)

  private getLibraryCacheKey(type: 'torrent' | 'usenet'): string {
    return `${type}:${this.serviceName}:${getSimpleTextHash(this.config.stremthru.token)}`;
  }

  private getLibraryLimit(): number {
    return Math.min(
      Math.max(appConfig.builtins.debrid.libraryPageSize, 100),
      500
    );
  }

  private async getLibraryWithStaleRefresh(
    type: 'torrent' | 'usenet',
    fetchFn: (cacheKey: string, limit: number) => Promise<DebridDownload[]>,
    refreshFn: (cacheKey: string, limit: number) => Promise<void>
  ): Promise<DebridDownload[]> {
    const cacheKey = this.getLibraryCacheKey(type);
    const limit = this.getLibraryLimit();

    const cached = await StremThruService.libraryCache.get(cacheKey);
    if (cached) {
      const remainingTTL = await StremThruService.libraryCache.getTTL(cacheKey);
      if (remainingTTL !== null && remainingTTL > 0) {
        const age = appConfig.builtins.debrid.libraryCacheTtl - remainingTTL;
        if (age > appConfig.builtins.debrid.libraryStaleThreshold) {
          logger.debug(
            `Library cache for ${this.serviceName} (${type}) is stale (age: ${age}s), triggering background refresh`
          );
          refreshFn(cacheKey, limit).catch((err) =>
            logger.error(
              `Background library refresh failed for ${this.serviceName} (${type})`,
              err
            )
          );
        }
        return cached;
      }
    }

    const { result } = await DistributedLock.getInstance().withLock(
      `st:library:${cacheKey}`,
      async () => {
        const cached = await StremThruService.libraryCache.get(cacheKey);
        if (cached) {
          logger.debug(`Using cached ${type} list for ${this.serviceName}`);
          return cached;
        }
        return fetchFn(cacheKey, limit);
      },
      { type: 'memory', timeout: 10000 }
    );
    return result;
  }

  // Torrent methods (TorrentDebridService)

  public async listMagnets(): Promise<DebridDownload[]> {
    return this.getLibraryWithStaleRefresh(
      'torrent',
      (cacheKey, limit) => this.fetchAndCacheMagnets(cacheKey, limit),
      (cacheKey, limit) => this.refreshMagnetsInBackground(cacheKey, limit)
    );
  }

  public async getMagnet(magnetId: string): Promise<DebridDownload> {
    try {
      const result = await this.stremthru.store.getMagnet(magnetId);
      assert.ok(
        result?.data,
        `Missing data from StremThru getMagnet: ${JSON.stringify(result)}`
      );
      return {
        id: result.data.id,
        hash: result.data.hash,
        name: result.data.name,
        status: result.data.status,
        private: result.data.private,
        addedAt: result.data.added_at,
        files: (result.data.files ?? []).map((file) => ({
          name: file.name,
          size: file.size,
          link: file.link,
          path: file.path,
          index: file.index,
          videoHash: (file as any).video_hash,
        })),
        size: (result.data.files ?? []).reduce(
          (acc, file) => acc + file.size,
          0
        ),
      };
    } catch (error) {
      if (error instanceof StremThruError) {
        throw convertStremThruError(error);
      }
      throw error;
    }
  }

  public async removeMagnet(magnetId: string): Promise<void> {
    try {
      await this.stremthru.store.removeMagnet(magnetId);
      logger.debug(`Removed magnet ${magnetId} from ${this.serviceName}`);
    } catch (error) {
      if (error instanceof StremThruError) {
        throw convertStremThruError(error);
      }
      throw error;
    }
  }

  public async checkMagnets(
    magnets: string[],
    sid?: string,
    checkOwned: boolean = true
  ): Promise<DebridDownload[]> {
    let libraryHashes = new Set<string>();
    let failedHashes = new Set<string>();
    if (checkOwned) {
      try {
        const libraryItems = await this.listMagnets();
        for (const item of libraryItems) {
          if (item.hash && ['failed', 'invalid'].includes(item.status)) {
            failedHashes.add(item.hash.toLowerCase());
          } else if (item.hash) {
            libraryHashes.add(item.hash.toLowerCase());
          }
        }
      } catch (error) {
        logger.warn(
          `Failed to list library magnets for checkOwned on ${this.serviceName}`,
          { error: (error as Error).message }
        );
      }
    }

    const cachedResults: DebridDownload[] = [];
    let newResults: DebridDownload[] = [];
    const magnetsToCheck: string[] = [];
    const cached = await this.checkCacheGetMany(magnets);
    magnets.forEach((magnet, i) => {
      const hit = cached[i];
      if (hit) {
        cachedResults.push(hit);
      } else {
        magnetsToCheck.push(magnet);
      }
    });

    if (magnetsToCheck.length > 0) {
      const BATCH_SIZE = 500;
      const batches: string[][] = [];
      for (let i = 0; i < magnetsToCheck.length; i += BATCH_SIZE) {
        batches.push(magnetsToCheck.slice(i, i + BATCH_SIZE));
      }

      try {
        const batchResults = await Promise.all(
          batches.map(async (batch) => {
            const result = await this.stremthru.store.checkMagnet({
              magnet: batch,
              sid,
            });

            assert.ok(
              result?.data,
              `StremThru checkMagnets returned no data: ${JSON.stringify(result)}`
            );

            return result.data.items;
          })
        );

        const allItems = batchResults.flat();
        queueStremThruMediaInfo(allItems);

        newResults = allItems.map((item) => ({
          id: -1,
          hash: item.hash,
          status: item.status,
          size: Math.round(
            item.files.reduce((acc, file) => acc + file.size, 0)
          ),
          files: selectableFiles(item.files).map((file) => {
            return {
              name: file.name,
              size: file.size,
              index: file.index,
              mediaInfo: (file as any).media_info,
              mediaInfoSource: 'stremthru' as const,
              videoHash: (file as any).video_hash,
            };
          }),
        }));

        newResults.forEach((item) => {
          this.checkCacheSet(item);
        });
      } catch (error) {
        if (error instanceof StremThruError) {
          throw convertStremThruError(error);
        }
        throw error;
      }
    }
    const allResults = [...cachedResults, ...newResults];

    for (const item of allResults) {
      const available = ['cached', 'downloaded'].includes(item.status);
      if (
        item.hash &&
        !available &&
        failedHashes.has(item.hash.toLowerCase())
      ) {
        item.status = 'failed';
      } else if (item.hash && libraryHashes.has(item.hash.toLowerCase())) {
        item.library = true;
      }
    }

    return allResults;
  }

  public async addMagnet(magnet: string): Promise<DebridDownload> {
    return await this._addMagnet({ magnet });
  }

  public async addTorrent(
    file: Buffer,
    name?: string
  ): Promise<DebridDownload> {
    return await this._addMagnet({
      torrent: new File([new Uint8Array(file)], name ?? 'download.torrent', {
        type: 'application/x-bittorrent',
      }),
    });
  }

  public async _addMagnet(
    input:
      | { magnet: string; torrent?: never }
      | { magnet?: never; torrent: File | string }
  ): Promise<DebridDownload> {
    try {
      const result = await this.stremthru.store.addMagnet(input);
      assert.ok(
        result?.data,
        `Missing data from StremThru addMagnet: ${JSON.stringify(result)}`
      );
      result.data.files = result.data.files ?? [];

      return {
        id: result.data.id,
        status: result.data.status,
        hash: result.data.hash,
        private: result.data.private,
        size: result.data.files.reduce((acc, file) => acc + file.size, 0),
        files: result.data.files.map((file) => ({
          name: file.name,
          size: file.size,
          link: file.link,
          path: file.path,
          index: file.index,
        })),
      };
    } catch (error) {
      throw error instanceof StremThruError
        ? convertStremThruError(error)
        : error;
    }
  }

  public async generateTorrentLink(
    link: string,
    clientIp?: string
  ): Promise<string> {
    try {
      const result = await this.stremthru.store.generateLink({
        link,
        clientIp,
      });
      assert.ok(
        result?.data,
        `Missing data from StremThru generateTorrentLink: ${JSON.stringify(result)}`
      );
      return result.data.link;
    } catch (error) {
      throw error instanceof StremThruError
        ? convertStremThruError(error)
        : error;
    }
  }

  private async fetchAndCacheMagnets(
    cacheKey: string,
    limit: number
  ): Promise<DebridDownload[]> {
    const start = Date.now();
    const allItems: DebridDownload[] = [];
    let offset = 0;
    const maxItems = appConfig.builtins.debrid.libraryPageLimit * limit;
    let totalItems = maxItems;

    while (offset < totalItems) {
      const result = await this.stremthru.store.listMagnets({
        limit,
        offset,
      });
      totalItems = Math.min(result.data.total_items, maxItems);
      for (const item of result.data.items) {
        allItems.push({
          id: item.id,
          hash: item.hash,
          name: item.name,
          size: (item as any).size,
          status: item.status,
          private: item.private,
          addedAt: item.added_at,
        });
      }
      offset += limit;
      if (result.data.items.length < limit) break;
    }

    logger.debug(`Listed magnets from ${this.serviceName}`, {
      count: allItems.length,
      totalItems,
      timeTaken: getTimeTakenSincePoint(start),
    });

    await StremThruService.libraryCache.set(
      cacheKey,
      allItems,
      appConfig.builtins.debrid.libraryCacheTtl,
      true
    );

    return allItems;
  }

  private async refreshMagnetsInBackground(
    cacheKey: string,
    limit: number
  ): Promise<void> {
    const lockKey = `st:library:refresh:${cacheKey}`;
    await DistributedLock.getInstance().withLock(
      lockKey,
      async () => {
        await StremThruService.libraryCache.delete(cacheKey);
        return this.fetchAndCacheMagnets(cacheKey, limit);
      },
      { type: 'memory', timeout: 1000 }
    );
  }

  // Usenet methods (UsenetDebridService)

  public async checkNzbs(
    nzbs: { name?: string; hash?: string }[],
    checkOwned: boolean = true
  ): Promise<DebridDownload[]> {
    nzbs = nzbs.filter((nzb) => nzb.hash);
    if (nzbs.length === 0) {
      return [];
    }

    let libraryHashes = new Set<string>();
    let failedHashes = new Set<string>();
    if (checkOwned) {
      try {
        const libraryItems = await this.listNzbs();
        for (const item of libraryItems) {
          if (item.hash && ['failed', 'invalid'].includes(item.status)) {
            failedHashes.add(item.hash.toLowerCase());
          } else if (item.hash) {
            libraryHashes.add(item.hash.toLowerCase());
          }
        }
      } catch (error) {
        logger.warn(
          `Failed to list library newz for checkOwned on ${this.serviceName}`,
          { error: (error as Error).message }
        );
      }
    }

    const cachedResults: DebridDownload[] = [];
    const hashesToCheck: string[] = [];

    const hashes = (nzbs as { hash: string }[]).map(({ hash }) => hash);
    const cached = await this.checkCacheGetMany(hashes);
    hashes.forEach((hash, i) => {
      const hit = cached[i];
      if (hit) {
        cachedResults.push(hit);
      } else {
        hashesToCheck.push(hash);
      }
    });

    let newResults: DebridDownload[] = [];

    if (hashesToCheck.length > 0) {
      try {
        const BATCH_SIZE = 500;
        const batches: string[][] = [];
        for (let i = 0; i < hashesToCheck.length; i += BATCH_SIZE) {
          batches.push(hashesToCheck.slice(i, i + BATCH_SIZE));
        }

        const batchResults = await Promise.all(
          batches.map(async (batch) => {
            const result = await this.stremthru.store.checkNewz({
              hash: batch,
            });
            return result.data.items;
          })
        );

        const allItems = batchResults.flat();

        logger.debug(`Checked NZBs on ${this.serviceName}`, {
          checked: hashesToCheck.length,
          found: allItems.length,
        });

        newResults = allItems.map((item) => ({
          id: -1,
          hash: item.hash,
          status:
            this.usenetOptions.treatUnknownAsCached && item.status === 'unknown'
              ? 'cached'
              : item.status,
          size: item.files
            ? item.files.reduce((acc, file) => acc + file.size, 0)
            : undefined,
          files: item.files
            ? selectableFiles(item.files).map((file) => ({
                name: file.name,
                size: file.size,
                index: file.index,
                link: file.link,
                path: file.path,
              }))
            : undefined,
        }));

        newResults
          .filter((item) => item.hash)
          .forEach((item) => {
            this.checkCacheSet(item);
          });
      } catch (error) {
        if (error instanceof StremThruError) {
          throw convertStremThruError(error);
        }
        throw error;
      }
    }

    const allResults = [...cachedResults, ...newResults];

    for (const item of allResults) {
      const available =
        !this.usenetOptions.treatUnknownAsCached &&
        ['cached', 'downloaded'].includes(item.status);
      if (
        item.hash &&
        !available &&
        failedHashes.has(item.hash.toLowerCase())
      ) {
        item.status = 'failed';
      } else if (item.hash && libraryHashes.has(item.hash.toLowerCase())) {
        item.library = true;
      }
    }

    return allResults;
  }

  public async listNzbs(id?: string): Promise<DebridDownload[]> {
    if (id) {
      const item = await this.getNzb(id);
      return [item];
    }

    return this.getLibraryWithStaleRefresh(
      'usenet',
      (cacheKey, limit) => this.fetchAndCacheNzbs(cacheKey, limit),
      (cacheKey, limit) => this.refreshNzbsInBackground(cacheKey, limit)
    );
  }

  public async getNzb(nzbId: string): Promise<DebridDownload> {
    try {
      const result = await this.stremthru.store.getNewz(nzbId);
      assert.ok(
        result?.data,
        `Missing data from StremThru getNewz: ${JSON.stringify(result)}`
      );
      return {
        id: result.data.id,
        hash: result.data.hash,
        name: result.data.name,
        size: result.data.size,
        status: result.data.status as DebridDownload['status'],
        addedAt: result.data.added_at,
        files: (result.data.files ?? []).map((file) => ({
          name: file.name,
          size: file.size,
          link: file.link,
          path: file.path,
          index: file.index,
          videoHash: (file as any).video_hash,
        })),
      };
    } catch (error) {
      if (error instanceof StremThruError) {
        throw convertStremThruError(error);
      }
      throw error;
    }
  }

  public async addNzb(nzb: string, name: string): Promise<DebridDownload> {
    try {
      const result = await this.stremthru.store.addNewz({ link: nzb });
      assert.ok(
        result?.data,
        `Missing data from StremThru addNewz: ${JSON.stringify(result)}`
      );
      return this.getNzb(result.data.id);
    } catch (error) {
      if (error instanceof StremThruError) {
        throw convertStremThruError(error);
      }
      throw error;
    }
  }

  public async removeNzb(nzbId: string): Promise<void> {
    try {
      await this.stremthru.store.removeNewz(nzbId);
      logger.debug(`Removed newz ${nzbId} from ${this.serviceName}`);
    } catch (error) {
      if (error instanceof StremThruError) {
        throw convertStremThruError(error);
      }
      throw error;
    }
  }

  public async generateUsenetLink(
    link: string,
    _fileId?: string,
    clientIp?: string
  ): Promise<string> {
    try {
      const result = await this.stremthru.store.generateNewzLink({
        link,
        clientIp,
      });
      assert.ok(
        result?.data,
        `Missing data from StremThru generateNewzLink: ${JSON.stringify(result)}`
      );
      return result.data.link;
    } catch (error) {
      if (error instanceof StremThruError) {
        throw convertStremThruError(error);
      }
      throw error;
    }
  }

  private async fetchAndCacheNzbs(
    cacheKey: string,
    limit: number
  ): Promise<DebridDownload[]> {
    const start = Date.now();
    const allItems: DebridDownload[] = [];
    let offset = 0;
    const maxItems = appConfig.builtins.debrid.libraryPageLimit * limit;
    let totalItems = maxItems;

    while (offset < totalItems) {
      try {
        const result = await this.stremthru.store.listNewz({
          limit,
          offset,
        });
        totalItems = Math.min(result.data.total_items, maxItems);
        for (const item of result.data.items) {
          allItems.push({
            id: item.id,
            hash: item.hash,
            name: item.name,
            size: item.size,
            status: item.status as DebridDownload['status'],
            addedAt: item.added_at,
          });
        }
        offset += limit;
        if (result.data.items.length < limit) break;
      } catch (error) {
        if (error instanceof StremThruError) {
          throw convertStremThruError(error);
        }
        throw error;
      }
    }

    logger.debug(`Listed newz from ${this.serviceName}`, {
      count: allItems.length,
      totalItems,
      timeTaken: getTimeTakenSincePoint(start),
    });

    await StremThruService.libraryCache.set(
      cacheKey,
      allItems,
      appConfig.builtins.debrid.libraryCacheTtl,
      true
    );

    return allItems;
  }

  private async refreshNzbsInBackground(
    cacheKey: string,
    limit: number
  ): Promise<void> {
    const lockKey = `st:library:refresh:${cacheKey}`;
    await DistributedLock.getInstance().withLock(
      lockKey,
      async () => {
        await StremThruService.libraryCache.delete(cacheKey);
        return this.fetchAndCacheNzbs(cacheKey, limit);
      },
      { type: 'memory', timeout: 1000 }
    );
  }

  // shared

  public async refreshLibraryCache(
    sources?: ('torrent' | 'nzb')[]
  ): Promise<void> {
    const includeTorrents =
      this.capabilities.torrents &&
      (!sources || sources.length === 0 || sources.includes('torrent'));
    const includeNzbs =
      this.capabilities.usenet &&
      (!sources || sources.length === 0 || sources.includes('nzb'));

    if (includeTorrents) {
      const cacheKey = this.getLibraryCacheKey('torrent');
      const limit = this.getLibraryLimit();
      await StremThruService.libraryCache.delete(cacheKey);
      await this.fetchAndCacheMagnets(cacheKey, limit);
    }

    if (includeNzbs) {
      const cacheKey = this.getLibraryCacheKey('usenet');
      const limit = this.getLibraryLimit();
      await StremThruService.libraryCache.delete(cacheKey);
      await this.fetchAndCacheNzbs(cacheKey, limit);
    }
  }

  public async resolve(
    playbackInfo: PlaybackInfo,
    filename: string,
    cacheAndPlay: boolean,
    autoRemoveDownloads?: boolean,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    if (playbackInfo.type === 'usenet') {
      const effectiveCacheAndPlay =
        this.usenetOptions.alwaysCacheAndPlay || cacheAndPlay;
      const effectiveAutoRemove = this.usenetOptions.neverAutoRemove
        ? false
        : autoRemoveDownloads;

      const { result } = await DistributedLock.getInstance().withLock(
        buildResolveKey(
          'st:lock',
          this.serviceName,
          playbackInfo,
          filename,
          this.config.stremthru.token,
          this.config.clientIp,
          {
            cacheAndPlay: effectiveCacheAndPlay,
            autoRemoveDownloads: effectiveAutoRemove,
          }
        ),
        () =>
          this._resolveUsenet(
            playbackInfo,
            filename,
            effectiveCacheAndPlay,
            effectiveAutoRemove,
            signal
          ),
        {
          timeout: effectiveCacheAndPlay
            ? this.cacheAndPlayOptions.maxWaitTime +
              this.cacheAndPlayOptions.pollingInterval
            : 30000,
          ttl: effectiveCacheAndPlay
            ? this.cacheAndPlayOptions.maxWaitTime +
              this.cacheAndPlayOptions.pollingInterval +
              10000
            : 40000,
        }
      );
      return result;
    }

    // Torrent resolve
    const { result } = await DistributedLock.getInstance().withLock(
      buildResolveKey(
        'st:lock',
        this.serviceName,
        playbackInfo,
        filename,
        this.config.stremthru.token,
        this.config.clientIp,
        { cacheAndPlay, autoRemoveDownloads }
      ),
      () =>
        this._resolveTorrent(
          playbackInfo,
          filename,
          cacheAndPlay,
          autoRemoveDownloads,
          signal
        ),
      {
        timeout: cacheAndPlay
          ? this.cacheAndPlayOptions.maxWaitTime +
            this.cacheAndPlayOptions.pollingInterval
          : 30000,
        ttl: cacheAndPlay
          ? this.cacheAndPlayOptions.maxWaitTime +
            this.cacheAndPlayOptions.pollingInterval +
            10000
          : 40000,
      }
    );
    return result;
  }

  private async _resolveTorrent(
    playbackInfo: PlaybackInfo & { type: 'torrent' },
    filename: string,
    cacheAndPlay: boolean,
    autoRemoveDownloads?: boolean,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    const { hash, metadata } = playbackInfo;
    const cacheKey = buildResolveKey(
      'st:cache',
      this.serviceName,
      playbackInfo,
      filename,
      this.config.stremthru.token,
      this.config.clientIp
    );
    const scope = downloadScope(
      this.serviceName,
      'torrent',
      this.config.stremthru.token
    );
    const cachedLink = await StremThruService.playbackLinkCache.get(cacheKey);

    let ownDownloadEnded = false;
    if (cachedLink !== undefined) {
      logger.debug(`Using cached link for ${hash}`);
      if (cachedLink === null) {
        const noLink = await getNoLinkState(cacheKey);
        if (noLink.state === 'pending' && !cacheAndPlay) return undefined;
        // Our own download failed: report that, not another account's failure.
        if (noLink.state === 'failed' && !cacheAndPlay) {
          throw new DebridError(noLink.message!, {
            statusCode: 400,
            statusText: noLink.message!,
            code: noLink.code,
            headers: {},
            body: null,
          });
        }
        ownDownloadEnded = noLink.state !== 'pending';
      } else {
        return cachedLink;
      }
    }

    // Check global failure cache before making any service calls (after our
    // own download ended, ask this account's provider again)
    if (!ownDownloadEnded)
      await DebridFailureCache.check(this.serviceName, 'torrent', hash);

    let magnetDownload: DebridDownload;
    const torrentFile = playbackInfo.serviceItemId
      ? undefined
      : await fileToAdd(
          playbackInfo,
          (await this.checkCacheGet(hash))?.status === 'cached'
        );
    if (playbackInfo.serviceItemId) {
      logger.debug(`Resolving library torrent item by serviceItemId`, {
        serviceItemId: playbackInfo.serviceItemId,
      });
      magnetDownload = await this.getMagnet(playbackInfo.serviceItemId);
      logger.debug(`Found library torrent item`, {
        status: magnetDownload.status,
        id: magnetDownload.id,
      });
    } else if (torrentFile) {
      logger.debug(`Adding torrent to ${this.serviceName} from its file`, {
        hash,
      });
      magnetDownload = await this.addTorrent(
        torrentFile,
        `${playbackInfo.title ?? hash}.torrent`
      );
      logger.debug(`Torrent added from its file`, {
        status: magnetDownload.status,
        id: magnetDownload.id,
      });
    } else {
      let magnet = `magnet:?xt=urn:btih:${hash}`;
      if (playbackInfo.filename) {
        magnet += `&dn=${playbackInfo.filename}`;
      }
      if (playbackInfo.sources.length > 0) {
        magnet += `&tr=${playbackInfo.sources.join('&tr=')}`;
      }

      logger.debug(
        `Adding magnet to ${this.serviceName} for ${makeUrlLogSafe(magnet)}`
      );
      magnetDownload = await this.addMagnet(magnet);
      logger.debug(`Magnet download added for ${makeUrlLogSafe(magnet)}`, {
        status: magnetDownload.status,
        id: magnetDownload.id,
      });
    }

    // If this attempt loses a parallel failover race, drop the magnet we just
    // added. Skipped for items resolved from an existing library entry
    // (serviceItemId) and for private torrents (seeding obligations).
    if (!playbackInfo.serviceItemId) {
      removeDownloadOnAbort(
        signal,
        {
          id: magnetDownload.id,
          private: magnetDownload.private ?? playbackInfo.private,
          key: cacheKey,
          scope,
        },
        (id) => this.removeMagnet(id),
        (m) => logger.warn(m)
      );
    }

    if (['failed', 'invalid'].includes(magnetDownload.status)) {
      await markNoLinkFailed(cacheKey, magnetDownload.id);
      throw new DebridError(`Magnet download ${magnetDownload.status}`, {
        statusCode: 400,
        statusText: `Magnet download ${magnetDownload.status}`,
        code: 'DOWNLOAD_FAILED',
        headers: {},
        body: { id: magnetDownload.id },
      });
    }

    if (magnetDownload.status !== 'downloaded') {
      const waiting = await setNoLink(
        StremThruService.playbackLinkCache,
        cacheKey,
        scope,
        magnetDownload.id,
        this.cacheAndPlayOptions.maxWaitTime +
          this.cacheAndPlayOptions.pollingInterval
      );
      if (!cacheAndPlay) {
        return undefined;
      }
      if (!waiting) {
        throw new DebridError('Could not wait for magnet download', {
          statusCode: 409,
          statusText: 'Could not wait for magnet download',
          code: 'CONFLICT',
          headers: {},
          body: { id: magnetDownload.id },
        });
      }
      const pollingInterval = this.cacheAndPlayOptions.pollingInterval;
      const maxPolls = Math.ceil(
        this.cacheAndPlayOptions.maxWaitTime / pollingInterval
      );
      for (let i = 0; i < maxPolls; i++) {
        if (signal?.aborted) {
          throw new DebridError('resolve aborted (failover lost)', {
            statusCode: 499,
            statusText: 'Client Closed Request',
            code: 'UNKNOWN',
            headers: {},
            body: null,
          });
        }
        await new Promise((resolve) => setTimeout(resolve, pollingInterval));
        const list = await this.listMagnets();
        const magnetDownloadInList = list.find(
          (magnet) => magnet.hash === hash
        );
        if (!magnetDownloadInList) {
          logger.warn(`Failed to find ${hash} in list`);
        } else {
          logger.debug(`Polled status for ${hash}`, {
            attempt: i + 1,
            status: magnetDownloadInList.status,
          });
          // The library list can be stale and carries no files.
          const polled = ['downloaded', 'failed', 'invalid'].includes(
            magnetDownloadInList.status
          )
            ? await this.getMagnet(magnetDownloadInList.id.toString())
            : magnetDownloadInList;
          if (polled.status === 'downloaded') {
            magnetDownload = polled;
            break;
          }
          if (['failed', 'invalid'].includes(polled.status)) {
            const err = new DebridError(`Magnet download ${polled.status}`, {
              statusCode: 400,
              statusText: `Magnet download ${polled.status}`,
              code: 'DOWNLOAD_FAILED',
              headers: {},
              body: polled,
            });
            DebridFailureCache.mark(
              this.serviceName,
              'torrent',
              hash,
              err
            ).catch(() => {});
            await markNoLinkFailed(cacheKey, polled.id);
            throw err;
          }
        }
      }
      if (magnetDownload.status !== 'downloaded') {
        throw new DebridError(`Timed out waiting for magnet to download`, {
          statusCode: 408,
          statusText: `Timed out waiting for magnet to download`,
          code: 'TIMEOUT',
          headers: {},
          body: magnetDownload,
        });
      }
    }

    if (!magnetDownload.files?.length) {
      await markNoLinkFailed(cacheKey, magnetDownload.id, 'NO_MATCHING_FILE');
      throw new DebridError('No files found for magnet download', {
        statusCode: 400,
        statusText: 'No files found for magnet download',
        code: 'NO_MATCHING_FILE',
        headers: {},
        body: magnetDownload,
      });
    }

    let file:
      | { name?: string; link?: string; size: number; index?: number }
      | undefined;

    if (playbackInfo.fileIndex !== undefined) {
      file = magnetDownload.files.find(
        (f) => f.index === playbackInfo.fileIndex
      );
      if (!file) {
        await markNoLinkFailed(cacheKey, magnetDownload.id, 'NO_MATCHING_FILE');
        throw new DebridError(
          `File with index ${playbackInfo.fileIndex} not found`,
          {
            statusCode: 400,
            statusText: 'File not found',
            code: 'NO_MATCHING_FILE',
            headers: {},
            body: {
              id: magnetDownload.id,
              fileIndex: playbackInfo.fileIndex,
              availableFiles: magnetDownload.files.map((f) => f.index),
            },
          }
        );
      }
      logger.debug(`Using specified fileIndex`, {
        fileIndex: playbackInfo.fileIndex,
        fileName: file.name,
      });
    } else {
      const torrent: Torrent = {
        title: magnetDownload.name || playbackInfo.title,
        hash: hash,
        size: magnetDownload.size || 0,
        type: 'torrent',
        sources: playbackInfo.sources,
        private: playbackInfo.private,
      };

      const parsedFiles = await parseFileNames(
        selectableFileNames(magnetDownload.name ?? '', magnetDownload.files)
      );

      file = await selectFileInTorrentOrNZB(
        torrent,
        magnetDownload,
        parsedFiles,
        metadata,
        {
          chosenFilename: playbackInfo.filename,
          chosenIndex: playbackInfo.index,
        }
      );
    }

    if (!file?.link) {
      await markNoLinkFailed(cacheKey, magnetDownload.id, 'NO_MATCHING_FILE');
      throw new DebridError('Selected file was missing a link', {
        statusCode: 400,
        statusText: 'Selected file was missing a link',
        code: 'NO_MATCHING_FILE',
        headers: {},
        body: { id: magnetDownload.id, file },
      });
    }

    logger.debug(`Found matching file`, {
      season: metadata?.season,
      episode: metadata?.episode,
      absoluteEpisode: metadata?.absoluteEpisode,
      relativeAbsoluteEpisode: metadata?.relativeAbsoluteEpisode,
      chosenFile: file.name,
      availableFiles: `[${magnetDownload.files.map((file) => file.name).join(', ')}]`,
    });

    const playbackLink = await this.generateTorrentLink(
      file.link,
      this.config.clientIp
    );
    await StremThruService.playbackLinkCache.set(
      cacheKey,
      playbackLink,
      appConfig.builtins.debrid.playbackLinkCacheTtl,
      true
    );

    if (autoRemoveDownloads && magnetDownload.id && !magnetDownload.private) {
      this.removeMagnet(magnetDownload.id.toString()).catch((err) => {
        logger.warn(
          `Failed to cleanup magnet ${magnetDownload.id} after resolve: ${err.message}`
        );
      });
    }

    return playbackLink;
  }

  private async _resolveUsenet(
    playbackInfo: PlaybackInfo & { type: 'usenet' },
    filename: string,
    cacheAndPlay: boolean,
    autoRemoveDownloads?: boolean,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    const { nzb, metadata, hash } = playbackInfo;
    const cacheKey = buildResolveKey(
      'st:cache',
      this.serviceName,
      playbackInfo,
      filename,
      this.config.stremthru.token,
      this.config.clientIp
    );
    const scope = downloadScope(
      this.serviceName,
      'usenet',
      this.config.stremthru.token
    );
    const cachedLink = await StremThruService.playbackLinkCache.get(cacheKey);

    let ownDownloadEnded = false;
    if (cachedLink !== undefined) {
      logger.debug(`Using cached link for ${nzb ? makeUrlLogSafe(nzb) : hash}`);
      if (cachedLink === null) {
        const noLink = await getNoLinkState(cacheKey);
        if (noLink.state === 'pending' && !cacheAndPlay) return undefined;
        // Our own download failed: report that, not another account's failure.
        if (noLink.state === 'failed' && !cacheAndPlay) {
          throw new DebridError(noLink.message!, {
            statusCode: 400,
            statusText: noLink.message!,
            code: noLink.code,
            headers: {},
            body: null,
          });
        }
        ownDownloadEnded = noLink.state !== 'pending';
      } else {
        return cachedLink;
      }
    }

    // Check global failure cache before making any service calls (after our
    // own download ended, ask this account's provider again)
    if (nzb && !ownDownloadEnded) {
      await DebridFailureCache.check(
        this.serviceName,
        'usenet',
        hashNzbUrl(nzb, false)
      );
    }

    let usenetDownload: DebridDownload;

    if (!nzb) {
      // Library item - no NZB URL, look up existing download
      if (playbackInfo.serviceItemId) {
        logger.debug(`Resolving library usenet item by serviceItemId`, {
          serviceItemId: playbackInfo.serviceItemId,
        });
        usenetDownload = await this.getNzb(playbackInfo.serviceItemId);
      } else {
        logger.debug(`Resolving library usenet item by hash`, { hash });
        const libraryItems = await this.listNzbs();
        const existingItem = libraryItems.find((item) => item.hash === hash);
        if (!existingItem) {
          throw new DebridError(
            'Could not find usenet download in library by hash',
            {
              statusCode: 404,
              statusText: 'Not found',
              code: 'NOT_FOUND',
              headers: {},
              body: { hash },
              type: 'api_error',
            }
          );
        }
        usenetDownload = await this.getNzb(existingItem.id.toString());
      }

      logger.debug(`Found library usenet item`, {
        id: usenetDownload.id,
        status: usenetDownload.status,
        name: usenetDownload.name,
      });
    } else {
      logger.debug(`Adding usenet download for ${makeUrlLogSafe(nzb)}`, {
        hash,
      });

      usenetDownload = await this.addNzb(nzb, filename);

      logger.debug(`Usenet download added for ${makeUrlLogSafe(nzb)}`, {
        status: usenetDownload.status,
        id: usenetDownload.id,
      });

      // If this attempt loses a parallel failover race, drop the usenet
      // download we just added (library lookups above are left intact).
      removeDownloadOnAbort(
        signal,
        { id: usenetDownload.id, key: cacheKey, scope },
        (id) => this.removeNzb(id),
        (m) => logger.warn(m)
      );
    }

    if (['failed', 'invalid'].includes(usenetDownload.status)) {
      await markNoLinkFailed(cacheKey, usenetDownload.id);
      throw new DebridError(`Usenet download ${usenetDownload.status}`, {
        statusCode: 400,
        statusText: `Usenet download ${usenetDownload.status}`,
        code: 'DOWNLOAD_FAILED',
        headers: {},
        body: { id: usenetDownload.id },
      });
    }

    if (usenetDownload.status !== 'downloaded') {
      const waiting = await setNoLink(
        StremThruService.playbackLinkCache,
        cacheKey,
        scope,
        usenetDownload.id,
        this.cacheAndPlayOptions.maxWaitTime +
          this.cacheAndPlayOptions.pollingInterval
      );
      if (!cacheAndPlay) {
        return undefined;
      }
      if (!waiting) {
        throw new DebridError('Could not wait for usenet download', {
          statusCode: 409,
          statusText: 'Could not wait for usenet download',
          code: 'CONFLICT',
          headers: {},
          body: { id: usenetDownload.id },
        });
      }
      const maxPolls = Math.floor(
        this.cacheAndPlayOptions.maxWaitTime /
          this.cacheAndPlayOptions.pollingInterval
      );
      for (let i = 0; i < maxPolls; i++) {
        if (signal?.aborted) {
          throw new DebridError('resolve aborted (failover lost)', {
            statusCode: 499,
            statusText: 'Client Closed Request',
            code: 'UNKNOWN',
            headers: {},
            body: null,
          });
        }
        await new Promise((resolve) =>
          setTimeout(resolve, this.cacheAndPlayOptions.pollingInterval)
        );
        const polledDownload = await this.getNzb(usenetDownload.id.toString());
        logger.debug(`Polled status for ${nzb ? makeUrlLogSafe(nzb) : hash}`, {
          attempt: i + 1,
          status: polledDownload.status,
        });
        if (polledDownload.status === 'downloaded') {
          usenetDownload = polledDownload;
          break;
        }
        if (['failed', 'invalid'].includes(polledDownload.status)) {
          const err = new DebridError(
            `Usenet download ${polledDownload.status}`,
            {
              statusCode: 400,
              statusText: `Usenet download ${polledDownload.status}`,
              code: 'DOWNLOAD_FAILED',
              headers: {},
              body: polledDownload,
            }
          );
          if (nzb)
            DebridFailureCache.mark(
              this.serviceName,
              'usenet',
              hashNzbUrl(nzb, false),
              err
            ).catch(() => {});
          await markNoLinkFailed(cacheKey, usenetDownload.id);
          throw err;
        }
      }
      if (usenetDownload.status !== 'downloaded') {
        throw new DebridError(
          `Timed out waiting for usenet download to complete`,
          {
            statusCode: 408,
            statusText: `Timed out waiting for usenet download to complete`,
            code: 'TIMEOUT',
            headers: {},
            body: usenetDownload,
          }
        );
      }
    }

    if (!usenetDownload.files?.length) {
      await markNoLinkFailed(cacheKey, usenetDownload.id, 'NO_MATCHING_FILE');
      throw new DebridError('No files found for usenet download', {
        statusCode: 400,
        statusText: 'No files found for usenet download',
        code: 'NO_MATCHING_FILE',
        headers: {},
        body: usenetDownload,
        type: 'api_error',
      });
    }

    let file:
      | { name?: string; link?: string; size: number; index?: number }
      | undefined;

    if (playbackInfo.fileIndex !== undefined) {
      file = usenetDownload.files.find(
        (f) => f.index === playbackInfo.fileIndex
      );
      if (!file) {
        await markNoLinkFailed(cacheKey, usenetDownload.id, 'NO_MATCHING_FILE');
        throw new DebridError(
          `File with index ${playbackInfo.fileIndex} not found`,
          {
            statusCode: 400,
            statusText: 'File not found',
            code: 'NO_MATCHING_FILE',
            headers: {},
            body: {
              id: usenetDownload.id,
              fileIndex: playbackInfo.fileIndex,
              availableFiles: usenetDownload.files.map((f) => f.index),
            },
          }
        );
      }
      logger.debug(`Using specified fileIndex`, {
        fileIndex: playbackInfo.fileIndex,
        fileName: file.name,
      });
    } else if (usenetDownload.files.length > 1) {
      const nzbInfo = {
        type: 'usenet' as const,
        nzb: nzb,
        hash: hash,
        title: usenetDownload.name,
        file: usenetDownload.files[playbackInfo.index ?? 0],
        metadata: metadata,
        size: usenetDownload.size || 0,
      };
      const parsedFiles = await parseFileNames(
        selectableFileNames(usenetDownload.name ?? '', usenetDownload.files)
      );

      file = await selectFileInTorrentOrNZB(
        nzbInfo,
        usenetDownload,
        parsedFiles,
        metadata,
        {
          chosenFilename: playbackInfo.filename,
          chosenIndex: playbackInfo.index,
        }
      );

      if (!file) {
        await markNoLinkFailed(cacheKey, usenetDownload.id, 'NO_MATCHING_FILE');
        throw new DebridError('No matching file found', {
          statusCode: 400,
          statusText: 'No matching file found',
          code: 'NO_MATCHING_FILE',
          headers: {},
          body: { id: usenetDownload.id, file },
          type: 'api_error',
        });
      }

      logger.debug(`Found matching file`, {
        chosenFile: file.name,
        chosenIndex: file.index,
        availableFiles: `[${usenetDownload.files.map((f) => f.name).join(', ')}]`,
      });
    } else {
      file = usenetDownload.files[0];
    }

    if (!file?.link) {
      await markNoLinkFailed(cacheKey, usenetDownload.id, 'NO_MATCHING_FILE');
      throw new DebridError('Selected file was missing a link', {
        statusCode: 400,
        statusText: 'Selected file was missing a link',
        code: 'NO_MATCHING_FILE',
        headers: {},
        body: { id: usenetDownload.id, file },
        type: 'api_error',
      });
    }

    let playbackLink = await this.generateUsenetLink(
      file.link,
      undefined,
      this.config.clientIp
    );

    await StremThruService.playbackLinkCache.set(
      cacheKey,
      playbackLink,
      appConfig.builtins.debrid.playbackLinkCacheTtl,
      true
    );

    if (autoRemoveDownloads && usenetDownload.id && nzb) {
      this.removeNzb(usenetDownload.id.toString()).catch((err) => {
        logger.warn(
          `Failed to cleanup usenet download ${usenetDownload.id} after resolve: ${err.message}`
        );
      });
    }

    return playbackLink;
  }
}
