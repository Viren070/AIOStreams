import { TorboxApi } from '@torbox/torbox-api';
import {
  appConfig,
  ServiceId,
  createLogger,
  getSimpleTextHash,
  Cache,
  DistributedLock,
  getTimeTakenSincePoint,
  makeUrlLogSafe,
  Time,
} from '../utils/index.js';
import { StremThruService } from './stremthru.js';
import {
  selectFileInTorrentOrNZB,
  hashNzbUrl,
  buildResolveKey,
  removeDownloadOnAbort,
  setNoLink,
  markNoLinkFailed,
  getNoLinkState,
  downloadScope,
  parseFileNames,
  selectableFileNames,
} from './utils.js';
import {
  DebridServiceConfig,
  DebridDownload,
  PlaybackInfo,
  DebridError,
  TorrentDebridService,
  UsenetDebridService,
  DebridFailureCache,
  convertStatusCodeToError,
} from './base.js';

const logger = createLogger('debrid:torbox');

/**
 * TorBox reports the failure kind as a string enum in the `error` field of its
 * JSON body. Codes missing from this table stay UNKNOWN and get logged so new
 * ones surface rather than silently becoming a generic 500.
 */
const TORBOX_ERROR_CODES: Record<string, NonNullable<DebridError['code']>> = {
  AUTH_ERROR: 'UNAUTHORIZED',
  BAD_TOKEN: 'UNAUTHORIZED',
  NO_AUTH: 'UNAUTHORIZED',
  OAUTH_VERIFICATION_ERROR: 'UNAUTHORIZED',
  NOT_ALLOWED: 'FORBIDDEN',
  PLAN_RESTRICTED_FEATURE: 'PAYMENT_REQUIRED',
  ACTIVE_LIMIT: 'STORE_LIMIT_EXCEEDED',
  COOLDOWN_LIMIT: 'STORE_LIMIT_EXCEEDED',
  DOWNLOAD_TOO_LARGE: 'STORE_LIMIT_EXCEEDED',
  MONTHLY_LIMIT: 'STORE_LIMIT_EXCEEDED',
  TOO_MUCH_DATA: 'STORE_LIMIT_EXCEEDED',
  RATE_LIMIT_EXCEEDED: 'TOO_MANY_REQUESTS',
  DOWNLOAD_SERVER_ERROR: 'BAD_GATEWAY',
  BOZO_NZB: 'STORE_MAGNET_INVALID',
  BOZO_TORRENT: 'STORE_MAGNET_INVALID',
  LINK_OFFLINE: 'GONE',
  ENDPOINT_NOT_FOUND: 'NOT_FOUND',
  ITEM_NOT_FOUND: 'NOT_FOUND',
  DUPLICATE_ITEM: 'CONFLICT',
  INVALID_INPUT: 'BAD_REQUEST',
  INVALID_OPTION: 'BAD_REQUEST',
  NO_SERVERS_AVAILABLE_ERROR: 'SERVICE_UNAVAILABLE',
  VENDOR_DISABLED: 'SERVICE_UNAVAILABLE',
  DATABASE_ERROR: 'INTERNAL_SERVER_ERROR',
  UNKNOWN_ERROR: 'INTERNAL_SERVER_ERROR',
};

function convertTorBoxError(error: any): DebridError {
  if (typeof error.message === 'string') {
    // The SDK folds the response body into its message as a `Body: {...}` line.
    const body = (() => {
      const match = error.message.match(/Body:\s*({[\s\S]*})/);
      if (match) {
        try {
          return JSON.parse(match[1]);
        } catch (e) {
          logger.warn(
            `Failed to parse error body JSON: ${e instanceof Error ? e.message : String(e)}`
          );
          return undefined;
        }
      }
      return undefined;
    })();
    // Some responses (rate limits, gateway errors) carry only a `detail`, so the
    // HTTP status is the only thing left to classify them by.
    const apiCode: string | undefined =
      typeof body?.error === 'string' ? body.error : undefined;
    const detail = typeof body?.detail === 'string' ? body.detail : undefined;
    const statusCode =
      typeof error.metadata?.status === 'number'
        ? error.metadata.status
        : undefined;
    const statusText =
      typeof error.metadata?.statusText === 'string'
        ? error.metadata.statusText
        : undefined;

    const mappedCode = apiCode ? TORBOX_ERROR_CODES[apiCode] : undefined;
    let code: DebridError['code'] =
      mappedCode ??
      (statusCode !== undefined
        ? convertStatusCodeToError(statusCode)
        : 'UNKNOWN');
    // Lead with whatever names the failure so it survives into the logs and the
    // failure cache; the SDK's own message is a multi-line dump of the response.
    let message =
      (apiCode ?? statusText)
        ? `${apiCode ?? statusText}${detail ? `: ${detail}` : ''}`
        : detail || error.message || 'Unknown error';

    if (error.message.includes('rate limit')) {
      code = 'TOO_MANY_REQUESTS';
      message = 'Too many requests - rate limit exceeded';
    }

    if (apiCode && !mappedCode) {
      logger.warn(`Unmapped error code from Torbox API: ${apiCode}`, {
        statusCode,
        detail,
      });
    } else if (code === 'UNKNOWN') {
      logger.warn(`Could not classify error response from Torbox API`, {
        statusCode,
        response: error.message,
      });
    }

    return new DebridError(message, {
      statusCode: statusCode ?? 500,
      statusText: statusText ?? 'Unknown error',
      code,
      headers: error.metadata?.headers ?? {},
      body,
      cause: {},
      type: 'api_error',
    });
  }
  return new DebridError(error.message, {
    statusCode: error.statusCode ?? 500,
    statusText: error.statusText ?? 'Unknown error',
    code: 'UNKNOWN',
    headers: error.headers ?? {},
    body: error,
    cause: error,
    type: 'api_error',
  });
}

export class TorboxDebridService
  implements TorrentDebridService, UsenetDebridService
{
  private readonly apiVersion = 'v1';
  private readonly torboxApi: TorboxApi;
  private readonly stremthru: StremThruService;
  private readonly pollInterval: number;
  private readonly maxWaitTime: number;
  private static playbackLinkCache = Cache.getInstance<string, string | null>(
    'tb:link'
  );
  private static instantAvailabilityCache = Cache.getInstance<
    string,
    DebridDownload
  >('tb:instant-availability');
  readonly serviceName: ServiceId = 'torbox';
  readonly capabilities = { torrents: true, usenet: true };

  constructor(
    private readonly config: DebridServiceConfig,
    options?: { pollInterval?: number; maxWaitTime?: number }
  ) {
    this.pollInterval = options?.pollInterval ?? Time.Second * 10;
    this.maxWaitTime = options?.maxWaitTime ?? Time.Minute * 2;
    this.torboxApi = new TorboxApi({
      token: config.token,
      timeoutMs: 30000,
    });

    this.stremthru = new StremThruService({
      serviceName: this.serviceName,
      clientIp: config.clientIp,
      stremthru: {
        baseUrl: appConfig.builtins.stremthru.url,
        store: this.serviceName,
        token: config.token,
      },
      capabilities: { torrents: true, usenet: false },
    });
  }
  public async listMagnets(): Promise<DebridDownload[]> {
    return this.stremthru.listMagnets();
  }
  public async getMagnet(magnetId: string): Promise<DebridDownload> {
    return this.stremthru.getMagnet(magnetId);
  }

  public async removeMagnet(magnetId: string): Promise<void> {
    return this.stremthru.removeMagnet(magnetId);
  }

  public async removeNzb(nzbId: string): Promise<void> {
    try {
      await this.torboxApi.usenet.controlUsenetDownload(this.apiVersion, {
        usenet_id: parseInt(nzbId, 10),
        operation: 'delete',
      });
      logger.debug(`Removed usenet download ${nzbId} from Torbox`);
    } catch (error: any) {
      throw new DebridError(
        `Failed to remove usenet download: ${error.message}`,
        {
          statusCode: error.statusCode ?? 500,
          statusText: error.statusText ?? 'Unknown error',
          code: 'UNKNOWN',
          headers: {},
          body: error,
          type: 'api_error',
        }
      );
    }
  }

  public async checkMagnets(
    magnets: string[],
    sid?: string,
    checkOwned: boolean = true
  ) {
    return this.stremthru.checkMagnets(magnets, sid, checkOwned);
  }

  public async addMagnet(magnet: string): Promise<DebridDownload> {
    return this.stremthru.addMagnet(magnet);
  }

  public async addTorrent(
    file: Buffer,
    name?: string
  ): Promise<DebridDownload> {
    return this.stremthru.addTorrent(file, name);
  }

  public async generateTorrentLink(
    link: string,
    clientIp?: string
  ): Promise<string> {
    return this.stremthru.generateTorrentLink(link, clientIp);
  }

  public async checkNzbs(
    nzbs: { name?: string; hash?: string }[]
  ): Promise<DebridDownload[]> {
    nzbs = nzbs.filter((nzb) => nzb.hash);
    if (nzbs.length === 0) {
      return [];
    }
    const cachedResults: DebridDownload[] = [];
    const hashesToCheck: string[] = [];
    for (const { hash } of nzbs as { hash: string }[]) {
      const cacheKey = getSimpleTextHash(hash);
      const cached =
        await TorboxDebridService.instantAvailabilityCache.get(cacheKey);
      if (cached) {
        cachedResults.push(cached);
      } else {
        hashesToCheck.push(hash);
      }
    }

    if (hashesToCheck.length > 0) {
      let newResults: DebridDownload[] = [];

      try {
        const result = await this.torboxApi.usenet.getUsenetCachedAvailability(
          this.apiVersion,
          {
            hashes: hashesToCheck,
            format: 'list',
            listFiles: 'true',
          }
        );
        if (!result.data?.success) {
          throw new DebridError(`Failed to check instant availability`, {
            statusCode: result.metadata.status,
            statusText: result.metadata.statusText,
            code: 'UNKNOWN',
            headers: result.metadata.headers,
            body: result.data,
          });
        }

        if (!Array.isArray(result.data.data)) {
          throw new DebridError(
            'Invalid response from Torbox API. Expected array, got object',
            {
              statusCode: result.metadata.status,
              statusText: result.metadata.statusText,
              code: 'UNKNOWN',
              headers: result.metadata.headers,
              body: result.data,
            }
          );
        }

        newResults = result.data.data.map((item) => ({
          id: -1,
          hash: item.hash,
          status: 'cached' as const,
          size: item.size,
          files: item.files?.map((file) => ({
            id: file.id,
            name: file.shortName ?? file.name ?? '',
            size: file.size ?? 0,
            mimeType: file.mimetype,
          })),
        }));

        newResults
          .filter((item) => item.hash)
          .forEach((item) => {
            TorboxDebridService.instantAvailabilityCache.set(
              getSimpleTextHash(item.hash!),
              item,
              appConfig.builtins.debrid.instantAvailabilityCacheTtl
            );
          });
      } catch (error: any) {
        throw convertTorBoxError(error);
      }

      return [...cachedResults, ...newResults];
    }

    return cachedResults;
  }

  public async addNzb(nzb: string, name: string): Promise<DebridDownload> {
    try {
      const res = await this.torboxApi.usenet.createUsenetDownload(
        this.apiVersion,
        {
          link: nzb,
          name,
        }
      );

      if (!res.data?.data?.usenetdownloadId) {
        throw new DebridError(`Usenet download failed: ${res.data?.detail}`, {
          statusCode: res.metadata.status,
          statusText: res.metadata.statusText,
          code: 'UNKNOWN',
          headers: res.metadata.headers,
          body: res.data,
          cause: res.data,
          type: 'api_error',
        });
      }
      const usenetDownload = await this.listNzbs(
        res.data.data.usenetdownloadId.toString()
      );
      if (Array.isArray(usenetDownload)) {
        return usenetDownload[0];
      }
      return usenetDownload;
    } catch (error: any) {
      throw convertTorBoxError(error);
    }
  }

  private static libraryCache = Cache.getInstance<string, DebridDownload[]>(
    'tb:library'
  );

  private async _fetchNzbList(id?: string): Promise<DebridDownload[]> {
    let nzbInfo;
    try {
      nzbInfo = await this.torboxApi.usenet.getUsenetList(this.apiVersion, {
        id,
        bypassCache: 'true',
      });
    } catch (error: any) {
      throw convertTorBoxError(error);
    }

    if (
      !nzbInfo?.data?.data ||
      nzbInfo?.data?.error ||
      nzbInfo.data.success === false
    ) {
      throw new DebridError(
        `Failed to get usenet list: ${nzbInfo?.data?.error || 'Unknown error'}${nzbInfo?.data?.detail ? '- ' + nzbInfo.data.detail : ''}`,
        {
          statusCode: nzbInfo.metadata.status,
          statusText: nzbInfo.metadata.statusText,
          code: 'UNKNOWN',
          headers: nzbInfo.metadata.headers,
          body: nzbInfo.data,
          cause: nzbInfo.data,
          type: 'api_error',
        }
      );
    }

    if (id && Array.isArray(nzbInfo.data.data)) {
      throw new DebridError('Unexpected response format for usenet download', {
        statusCode: nzbInfo.metadata.status,
        statusText: nzbInfo.metadata.statusText,
        code: 'UNKNOWN',
        headers: nzbInfo.metadata.headers,
        body: nzbInfo.data,
        cause: nzbInfo.data,
        type: 'api_error',
      });
    }

    return (
      Array.isArray(nzbInfo.data.data) ? nzbInfo.data.data : [nzbInfo.data.data]
    ).map((usenetDownload) => {
      let status: DebridDownload['status'] = 'queued';
      logger.debug(`computing usenet status`, {
        downloadFinished: usenetDownload.downloadFinished,
        downloadPresent: usenetDownload.downloadPresent,
        downloadState: usenetDownload.downloadState,
        progress: usenetDownload.progress,
        eta: usenetDownload.eta,
        active: usenetDownload.active,
      });
      if (
        usenetDownload.downloadFinished &&
        (usenetDownload.downloadPresent ||
          usenetDownload.downloadState
            ?.toLowerCase()
            .startsWith('direct unpack: completed'))
      ) {
        status = 'downloaded';
      } else if (
        usenetDownload.progress &&
        usenetDownload.progress > 0 &&
        usenetDownload.active
      ) {
        status = 'downloading';
      } else if (usenetDownload.downloadState?.toLowerCase().includes('fail')) {
        status = 'failed';
      } else if (
        usenetDownload.downloadState?.toLowerCase().includes('invalid')
      ) {
        status = 'invalid';
      }
      return {
        id: usenetDownload.id ?? -1,
        hash: usenetDownload.hash ?? undefined,
        name: usenetDownload.name ?? undefined,
        status,
        addedAt: usenetDownload.createdAt ?? undefined,
        files: (usenetDownload.files ?? []).map((file) => ({
          id: file.id ?? -1,
          mimeType: file.mimetype,
          name: file.shortName ?? file.name ?? '',
          size: file.size ?? 0,
        })),
      };
    });
  }

  public async listNzbs(id?: string): Promise<DebridDownload[]> {
    // If fetching a specific ID, bypass cache
    if (id) {
      return this._fetchNzbList(id);
    }

    const cacheKey = `torbox:usenet:${getSimpleTextHash(this.config.token)}`;
    const limit = Math.min(
      Math.max(appConfig.builtins.debrid.libraryPageSize, 100),
      1000
    );
    const maxItems = appConfig.builtins.debrid.libraryPageLimit * limit;

    // Check for stale cache before acquiring the lock
    const cached = await TorboxDebridService.libraryCache.get(cacheKey);
    if (cached) {
      const remainingTTL =
        await TorboxDebridService.libraryCache.getTTL(cacheKey);
      if (remainingTTL !== null && remainingTTL > 0) {
        const age = appConfig.builtins.debrid.libraryCacheTtl - remainingTTL;
        if (age > appConfig.builtins.debrid.libraryStaleThreshold) {
          logger.debug(
            `Library cache for TorBox usenet is stale (age: ${age}s), triggering background refresh`
          );
          this.refreshNzbsInBackground(cacheKey, limit, maxItems).catch((err) =>
            logger.error(
              `Background library refresh failed for TorBox usenet`,
              err
            )
          );
        }
        return cached;
      }
    }

    const { result } = await DistributedLock.getInstance().withLock(
      `tb:library:usenet:${cacheKey}`,
      async () => {
        const cached = await TorboxDebridService.libraryCache.get(cacheKey);
        if (cached) {
          logger.debug(`Using cached usenet list for TorBox`);
          return cached;
        }

        return this.fetchAndCacheNzbs(cacheKey, limit, maxItems);
      },
      { type: 'memory', timeout: 10000 }
    );
    return result;
  }

  private async fetchAndCacheNzbs(
    cacheKey: string,
    limit: number,
    maxItems: number
  ): Promise<DebridDownload[]> {
    const start = Date.now();
    const allItems: DebridDownload[] = [];
    let offset = 0;

    while (offset < maxItems) {
      let nzbInfo;
      try {
        nzbInfo = await this.torboxApi.usenet.getUsenetList(this.apiVersion, {
          limit: limit.toString(),
          offset: offset.toString(),
        });
      } catch (error: any) {
        throw convertTorBoxError(error);
      }

      if (
        !nzbInfo?.data?.data ||
        nzbInfo?.data?.error ||
        nzbInfo.data.success === false
      ) {
        throw new DebridError(
          `Failed to get usenet list: ${nzbInfo?.data?.error || 'Unknown error'}${nzbInfo?.data?.detail ? '- ' + nzbInfo.data.detail : ''}`,
          {
            statusCode: nzbInfo.metadata.status,
            statusText: nzbInfo.metadata.statusText,
            code: 'UNKNOWN',
            headers: nzbInfo.metadata.headers,
            body: nzbInfo.data,
            cause: nzbInfo.data,
            type: 'api_error',
          }
        );
      }

      const items = Array.isArray(nzbInfo.data.data)
        ? nzbInfo.data.data
        : [nzbInfo.data.data];

      for (const usenetDownload of items) {
        let status: DebridDownload['status'] = 'queued';
        if (usenetDownload.downloadFinished && usenetDownload.downloadPresent) {
          status = 'downloaded';
        } else if (usenetDownload.progress && usenetDownload.progress > 0) {
          status = 'downloading';
        }
        allItems.push({
          id: usenetDownload.id ?? -1,
          hash: usenetDownload.hash ?? undefined,
          name: usenetDownload.name ?? undefined,
          status,
          addedAt: usenetDownload.createdAt ?? undefined,
        });
      }

      if (items.length < limit) break;
      offset += limit;
    }

    logger.debug(`Listed usenet downloads from TorBox`, {
      count: allItems.length,
      timeTaken: getTimeTakenSincePoint(start),
    });

    await TorboxDebridService.libraryCache.set(
      cacheKey,
      allItems,
      appConfig.builtins.debrid.libraryCacheTtl,
      true
    );

    return allItems;
  }

  private async refreshNzbsInBackground(
    cacheKey: string,
    limit: number,
    maxItems: number
  ): Promise<void> {
    const lockKey = `tb:library:usenet:refresh:${cacheKey}`;
    await DistributedLock.getInstance().withLock(
      lockKey,
      async () => {
        await TorboxDebridService.libraryCache.delete(cacheKey);
        return this.fetchAndCacheNzbs(cacheKey, limit, maxItems);
      },
      { type: 'memory', timeout: 1000 }
    );
  }

  public async refreshLibraryCache(
    sources?: ('torrent' | 'nzb')[]
  ): Promise<void> {
    const includeTorrents =
      !sources || sources.length === 0 || sources.includes('torrent');
    const includeNzbs =
      !sources || sources.length === 0 || sources.includes('nzb');

    // Refresh magnets (delegated to StremThru)
    if (includeTorrents) {
      await this.stremthru.refreshLibraryCache();
    }

    // Refresh NZBs
    if (includeNzbs) {
      const cacheKey = `torbox:usenet:${getSimpleTextHash(this.config.token)}`;
      const limit = Math.min(
        Math.max(appConfig.builtins.debrid.libraryPageSize, 100),
        1000
      );
      const maxItems = appConfig.builtins.debrid.libraryPageLimit * limit;
      await TorboxDebridService.libraryCache.delete(cacheKey);
      await this.fetchAndCacheNzbs(cacheKey, limit, maxItems);
    }
  }

  public async getNzb(nzbId: string): Promise<DebridDownload> {
    const items = await this._fetchNzbList(nzbId);
    return items[0];
  }

  public async generateUsenetLink(
    downloadId: string,
    fileId?: string,
    clientIp?: string
  ): Promise<string> {
    const link = await this.torboxApi.usenet.requestDownloadLink(
      this.apiVersion,
      {
        usenetId: downloadId,
        fileId: fileId,
        userIp: clientIp,
        redirect: 'false',
        token: this.config.token,
      }
    );

    if (!link.data?.data) {
      throw new DebridError('Failed to generate usenet download link', {
        statusCode: link.metadata.status,
        statusText: link.metadata.statusText,
        code: 'UNKNOWN',
        headers: link.metadata.headers,
        body: link.data,
        cause: link.data,
        type: 'api_error',
      });
    }

    return link.data.data;
  }
  public async resolve(
    playbackInfo: PlaybackInfo,
    filename: string,
    cacheAndPlay: boolean,
    autoRemoveDownloads?: boolean,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    if (playbackInfo.type === 'torrent') {
      return this.stremthru.resolve(
        playbackInfo,
        filename,
        cacheAndPlay,
        autoRemoveDownloads,
        signal
      );
    }
    const { result } = await DistributedLock.getInstance().withLock(
      buildResolveKey(
        'tb:lock',
        this.serviceName,
        playbackInfo,
        filename,
        this.config.token,
        this.config.clientIp,
        { cacheAndPlay, autoRemoveDownloads }
      ),
      () =>
        this._resolve(
          playbackInfo,
          filename,
          cacheAndPlay,
          autoRemoveDownloads,
          signal
        ),
      {
        timeout: cacheAndPlay ? this.maxWaitTime + this.pollInterval : 30000,
        ttl: cacheAndPlay
          ? this.maxWaitTime + this.pollInterval + 10000
          : 40000,
      }
    );
    return result;
  }

  private async _resolve(
    playbackInfo: PlaybackInfo & { type: 'usenet' },
    filename: string,
    cacheAndPlay: boolean,
    autoRemoveDownloads?: boolean,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    const { nzb, metadata, hash } = playbackInfo;
    const cacheKey = buildResolveKey(
      'tb:cache',
      this.serviceName,
      playbackInfo,
      filename,
      this.config.token,
      this.config.clientIp
    );
    const scope = downloadScope(this.serviceName, 'usenet', this.config.token);
    const cachedLink =
      await TorboxDebridService.playbackLinkCache.get(cacheKey);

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
            type: 'api_error',
          });
        }
        ownDownloadEnded = noLink.state !== 'pending';
      } else {
        return cachedLink;
      }
    }

    // After our own download ended, ask this account's provider again.
    if (nzb && !ownDownloadEnded) {
      await DebridFailureCache.check(
        this.serviceName,
        'usenet',
        hashNzbUrl(nzb, false)
      );
    }

    let usenetDownload: DebridDownload;

    if (!nzb) {
      // Library item — no NZB URL, look up existing download
      if (playbackInfo.serviceItemId) {
        // Direct ID lookup from catalog
        logger.debug(`Resolving library usenet item by serviceItemId`, {
          serviceItemId: playbackInfo.serviceItemId,
        });
        const fullItems = await this._fetchNzbList(playbackInfo.serviceItemId);
        usenetDownload = fullItems[0];
      } else {
        // Fallback: hash-based lookup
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
        const fullItems = await this._fetchNzbList(existingItem.id.toString());
        usenetDownload = fullItems[0];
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

    if (['failed', 'invalid'].includes(usenetDownload.status ?? '')) {
      await markNoLinkFailed(cacheKey, usenetDownload.id);
      throw new DebridError(`Usenet download ${usenetDownload.status}`, {
        statusCode: 400,
        statusText: `Usenet download ${usenetDownload.status}`,
        code: 'DOWNLOAD_FAILED',
        headers: {},
        body: { id: usenetDownload.id },
        type: 'api_error',
      });
    }

    if (usenetDownload.status !== 'downloaded') {
      // temporarily cache a no-link entry for 1m
      const waiting = await setNoLink(
        TorboxDebridService.playbackLinkCache,
        cacheKey,
        scope,
        usenetDownload.id,
        this.maxWaitTime + this.pollInterval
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
          type: 'api_error',
        });
      }
      // poll status when cacheAndPlay is true
      const maxPolls = Math.ceil(this.maxWaitTime / this.pollInterval);
      for (let i = 0; i < maxPolls; i++) {
        if (signal?.aborted) {
          throw new DebridError('resolve aborted (failover lost)', {
            statusCode: 499,
            statusText: 'Client Closed Request',
            code: 'UNKNOWN',
            headers: {},
            body: null,
            type: 'api_error',
          });
        }
        await new Promise((resolve) => setTimeout(resolve, this.pollInterval));
        const usenetList = await this._fetchNzbList(
          usenetDownload.id.toString()
        );
        const usenetDownloadInList = usenetList.find(
          (usenet) => usenet.hash === hash || usenet.id === usenetDownload.id
        );
        if (!usenetDownloadInList) {
          logger.warn(
            `Failed to find ${nzb ? makeUrlLogSafe(nzb) : hash} in list`
          );
        } else {
          logger.debug(
            `Polled status for ${nzb ? makeUrlLogSafe(nzb) : hash}`,
            {
              attempt: i + 1,
              status: usenetDownloadInList.status,
            }
          );
          if (usenetDownloadInList.status === 'downloaded') {
            usenetDownload = usenetDownloadInList;
            break;
          }
          if (
            ['failed', 'invalid'].includes(usenetDownloadInList.status ?? '')
          ) {
            const err = new DebridError(
              `Usenet download ${usenetDownloadInList.status}`,
              {
                statusCode: 400,
                statusText: `Usenet download ${usenetDownloadInList.status}`,
                code: 'DOWNLOAD_FAILED',
                headers: {},
                body: usenetDownloadInList,
                type: 'api_error',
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
      }
      if (usenetDownload.status !== 'downloaded') {
        throw new DebridError(
          `Usenet download timed out waiting for completion (status: ${usenetDownload.status})`,
          {
            statusCode: 408,
            statusText: 'Timeout',
            code: 'TIMEOUT',
            headers: {},
            body: usenetDownload,
            type: 'api_error',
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

    let fileId: number | undefined;
    if (playbackInfo.fileIndex !== undefined) {
      // Direct file index specified (e.g. from catalog meta)
      fileId = playbackInfo.fileIndex;
      logger.debug(`Using specified fileIndex`, { fileId });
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

      const file = await selectFileInTorrentOrNZB(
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
        chosenIndex: file.id,
        availableFiles: `[${usenetDownload.files.map((file) => file.name).join(', ')}]`,
      });

      fileId = file.id;
    }

    const playbackLink = await this.generateUsenetLink(
      usenetDownload.id.toString(),
      fileId?.toString(),
      this.config.clientIp
    );

    await TorboxDebridService.playbackLinkCache.set(
      cacheKey,
      playbackLink,
      appConfig.builtins.debrid.instantAvailabilityCacheTtl,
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
