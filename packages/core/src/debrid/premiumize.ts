import { createHmac } from 'node:crypto';
import { fetch, FormData } from 'undici';
import {
  appConfig,
  ServiceId,
  createLogger,
  getSimpleTextHash,
  Cache,
  DistributedLock,
  Time,
  validateCredentials,
  hasPermission,
  Permission,
} from '../utils/index.js';
import { decodeProxyToken, unwrapProxyUrl } from '../proxy/token.js';
import { fetchNzb } from '../usenet/integration/index.js';
import { preprocessTitle } from '../parser/utils.js';
import { ParsedResult } from '@aiostreams/release-parser';
import { StremThruService } from './stremthru.js';
import {
  selectFileInTorrentOrNZB,
  hashNzbUrl,
  buildResolveKey,
  parseFileNames,
  selectableFileNames,
  isVideoFile,
  isNotVideoFile,
  isTitleWrong,
  isSeasonWrong,
  isEpisodeWrong,
} from './utils.js';
import {
  DebridServiceConfig,
  DebridDownload,
  DebridFile,
  PlaybackInfo,
  DebridError,
  TorrentDebridService,
  UsenetDebridService,
  DebridFailureCache,
  convertStatusCodeToError,
} from './base.js';

const logger = createLogger('debrid:premiumize');

const PREMIUMIZE_API_URL = 'https://www.premiumize.me/api';
const TRANSFER_CACHE_TTL = (7 * Time.Day) / 1000;
const TRANSFER_LOCK_TTL = 120000;
const TRANSFER_REQUEST_WINDOW = 60000;
const TRANSFER_LOCK_WAIT = 10000;
const ABANDONED_RETRY_DELAY = 2500;
const LOCK_RETRY_DELAY = 250;
const NZB_MARKER_PATTERN = / \[([0-9a-f]{12})-([0-9a-f]{8})\](\.nzb)?$/i;
const NZB_MEMBER_TTL = (365 * Time.Day) / 1000;
const EPISODE_MARKER_PATTERN =
  /(?<![a-z\d])(?:s\d{1,2}[\s._-]*e\d|\d{1,2}x\d{1,3}(?![a-z\d])|season[\s._-]*\d)/i;
const SAMPLE_FILE_PATTERN = /(^|[\s._\-[(])sample([\s._\-\])]|$)/i;

interface PremiumizeResponse {
  status: string;
  message?: string;
}

interface PremiumizeTransfer {
  id: string;
  name?: string;
  message?: string | null;
  status: string;
  progress?: number | null;
  folder_id?: string | null;
  file_id?: string | null;
}

interface PremiumizeItem {
  id: string;
  name: string;
  type: 'file' | 'folder';
  size?: number;
  mime_type?: string;
  link?: string;
}

function convertTransferStatus(status: string): DebridDownload['status'] {
  switch (status) {
    case 'finished':
    case 'seeding':
      return 'downloaded';
    case 'running':
      return 'downloading';
    case 'waiting':
    case 'queued':
      return 'queued';
    case 'error':
    case 'banned':
    case 'timeout':
    case 'deleted':
      return 'failed';
    default:
      return 'unknown';
  }
}

function fileIndex(id: string): number {
  return parseInt(getSimpleTextHash(id).slice(0, 13), 16);
}

function releaseName(name?: string): string | undefined {
  return name?.replace(NZB_MARKER_PATTERN, '').replace(/\.nzb$/i, '');
}

function isScrambledEpisode(
  title: string,
  files: DebridFile[],
  parsedFiles: Map<string, ParsedResult>,
  metadata: PlaybackInfo['metadata']
): boolean {
  const videos = files.filter((file) => !isNotVideoFile(file));
  const name = videos[0]?.name ?? '';
  const parsedFile = parsedFiles.get(name);
  const release = parsedFiles.get(title);
  return (
    videos.length === 1 &&
    isVideoFile(videos[0]) &&
    !EPISODE_MARKER_PATTERN.test(name) &&
    !!metadata?.season &&
    !!metadata.episode &&
    !!parsedFile?.title &&
    !!release?.seasons?.length &&
    !!release.episodes?.length &&
    isTitleWrong(
      {
        title: preprocessTitle(
          parsedFile.title,
          [name, title],
          metadata.titles
        ),
      },
      { titles: [...metadata.titles, release.title ?? ''] }
    ) &&
    !isSeasonWrong(release, metadata) &&
    !isEpisodeWrong(release, metadata)
  );
}

export class PremiumizeService
  implements TorrentDebridService, UsenetDebridService
{
  private readonly stremthru: StremThruService;
  private readonly pollInterval: number;
  private readonly maxWaitTime: number;
  private static playbackLinkCache = Cache.getInstance<
    string,
    { link: string; transferId: string; fileIndex?: number }
  >('pm:link');
  private static transferCache() {
    return Cache.getInstance<string, string>(
      'pm:transfer',
      undefined,
      appConfig.bootstrap.redisUri ? 'redis' : 'sql'
    );
  }
  private static recentTransfers = Cache.getInstance<string, string>(
    'pm:transfer:recent',
    undefined,
    'memory'
  );
  private static nzbMembers() {
    return Cache.getInstance<string, { addedAt: number }>(
      'pm:nzb',
      undefined,
      appConfig.bootstrap.redisUri ? 'redis' : 'sql'
    );
  }
  private static failedTransfers() {
    return Cache.getInstance<string, boolean>(
      'pm:failed',
      undefined,
      appConfig.bootstrap.redisUri ? 'redis' : 'sql'
    );
  }
  private static deletions = new Map<string, Promise<unknown>>();
  private static accounts = new Map<string, Promise<string>>();
  private accountId?: string;
  private static consumers = new Map<string, Set<{ signal?: AbortSignal }>>();
  readonly serviceName: ServiceId = 'premiumize';
  readonly capabilities = { torrents: true, usenet: true };

  constructor(
    private readonly config: DebridServiceConfig,
    options?: { pollInterval?: number; maxWaitTime?: number }
  ) {
    this.pollInterval =
      options?.pollInterval === undefined
        ? Time.Second * 10
        : options.pollInterval > 0
          ? options.pollInterval
          : Time.Second;
    this.maxWaitTime = options?.maxWaitTime ?? Time.Minute * 2;
    this.stremthru = new StremThruService({
      serviceName: this.serviceName,
      clientIp: config.clientIp,
      stremthru: {
        baseUrl: appConfig.builtins.stremthru.url,
        store: this.serviceName,
        token: config.token,
      },
      capabilities: { torrents: true, usenet: false },
      cacheAndPlayOptions: {
        pollingInterval: options?.pollInterval,
        maxWaitTime: options?.maxWaitTime,
      },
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

  public async refreshLibraryCache(
    sources?: ('torrent' | 'nzb')[]
  ): Promise<void> {
    return this.stremthru.refreshLibraryCache(sources);
  }

  public async checkNzbs(): Promise<DebridDownload[]> {
    return [];
  }

  public async listNzbs(id?: string): Promise<DebridDownload[]> {
    await this.loadAccount();
    if (id) {
      return [await this.getNzb(id)];
    }
    const transfers = await this.listTransfers();
    const members = await PremiumizeService.nzbMembers().getMany(
      transfers.map((transfer) => this.memberKey(transfer.id))
    );
    return transfers.flatMap((transfer, i) =>
      members[i] || this.hasNzbMarker(transfer.name)
        ? [this.toDownload(transfer, members[i]?.addedAt)]
        : []
    );
  }

  public async getNzb(nzbId: string): Promise<DebridDownload> {
    await this.loadAccount();
    const transfer = await this.getNzbTransfer(nzbId);
    const download = this.toDownload(
      transfer,
      (await PremiumizeService.nzbMembers().get(this.memberKey(nzbId)))?.addedAt
    );
    if (download.status === 'downloaded') {
      download.files = await this.listTransferFiles(transfer);
    }
    return download;
  }

  public async removeNzb(nzbId: string): Promise<void> {
    await this.loadAccount();
    const deletion = this.request('/transfer/delete', {
      method: 'POST',
      params: { id: nzbId },
    });
    PremiumizeService.deletions.set(nzbId, deletion);
    try {
      await deletion;
    } finally {
      PremiumizeService.deletions.delete(nzbId);
    }
    logger.debug(`Removed transfer ${nzbId} from Premiumize`);
    await PremiumizeService.nzbMembers().delete(this.memberKey(nzbId));
  }

  private async afterDeletion(id?: string): Promise<void> {
    const deletion = id ? PremiumizeService.deletions.get(id) : undefined;
    await deletion?.catch(() => {});
  }

  private async request<T extends PremiumizeResponse>(
    path: string,
    options: {
      method?: 'GET' | 'POST';
      params?: Record<string, string>;
      file?: { data: Buffer; name: string };
      timeout?: number;
    } = {}
  ): Promise<T> {
    const method = options.method ?? 'GET';
    const params = new URLSearchParams({
      ...options.params,
      apikey: this.config.token,
    });
    let body: string | FormData | undefined;
    if (options.file) {
      body = new FormData();
      for (const [key, value] of params) {
        body.append(key, value);
      }
      body.append(
        'src',
        new Blob([new Uint8Array(options.file.data)], {
          type: 'application/x-nzb',
        }),
        options.file.name
      );
    } else if (method === 'POST') {
      body = params.toString();
    }
    let response;
    let data: T | undefined;
    try {
      response = await fetch(
        method === 'GET'
          ? `${PREMIUMIZE_API_URL}${path}?${params}`
          : `${PREMIUMIZE_API_URL}${path}`,
        {
          method,
          headers:
            typeof body === 'string'
              ? { 'Content-Type': 'application/x-www-form-urlencoded' }
              : undefined,
          body,
          signal: AbortSignal.timeout(options.timeout ?? 30000),
        }
      );
      data = (await response.json().catch((error) => {
        if ((error as Error).name === 'TimeoutError') throw error;
        return undefined;
      })) as T | undefined;
    } catch (error) {
      if ((error as Error).name === 'TimeoutError') {
        throw new DebridError(`Premiumize request to ${path} timed out`, {
          statusCode: 408,
          statusText: 'Timeout',
          code: 'TIMEOUT',
          headers: {},
          body: null,
          type: 'api_error',
        });
      }
      throw new DebridError(
        `Premiumize request to ${path} failed: ${(error as Error).message}`,
        {
          statusCode: 502,
          statusText: 'Bad Gateway',
          code: 'BAD_GATEWAY',
          headers: {},
          body: null,
          type: 'api_error',
        }
      );
    }

    if (!response.ok || !data || data.status === 'error') {
      const message = data?.message ?? response.statusText;
      throw new DebridError(`Premiumize ${path} failed: ${message}`, {
        statusCode: response.ok ? 400 : response.status,
        statusText: response.statusText,
        code: /not logged in|api ?key/i.test(message ?? '')
          ? 'UNAUTHORIZED'
          : response.ok
            ? 'BAD_REQUEST'
            : convertStatusCodeToError(response.status),
        headers: {},
        body: data,
        type: 'api_error',
      });
    }
    return data;
  }

  private async loadAccount(): Promise<void> {
    if (this.accountId) {
      return;
    }
    const token = this.config.token;
    let account = PremiumizeService.accounts.get(token);
    if (!account) {
      account = this.request<
        PremiumizeResponse & { customer_id?: string | number }
      >('/account/info').then(({ customer_id }) => {
        if (customer_id === undefined || customer_id === '') {
          throw new DebridError('Premiumize did not return an account ID', {
            statusCode: 502,
            statusText: 'Bad Gateway',
            code: 'BAD_GATEWAY',
            headers: {},
            body: null,
            type: 'api_error',
          });
        }
        return String(customer_id);
      });
      PremiumizeService.accounts.set(token, account);
      account.catch(() => PremiumizeService.accounts.delete(token));
    }
    this.accountId = await account;
  }

  private accountKey(): string {
    if (!this.accountId) {
      throw new Error('Premiumize account is not loaded');
    }
    return getSimpleTextHash(`account:${this.accountId}`);
  }

  private transferCacheKey(nzb: string): string {
    return getSimpleTextHash(
      `${this.accountKey()}:${hashNzbUrl(this.sourceUrl(nzb), false)}`
    );
  }

  private sourceUrl(nzb: string): string {
    const base = appConfig.bootstrap.baseUrl;
    try {
      return base && new URL(nzb).origin === new URL(base).origin
        ? unwrapProxyUrl(nzb)
        : nzb;
    } catch {
      return nzb;
    }
  }

  private toDownload(
    transfer: PremiumizeTransfer,
    addedAt?: number
  ): DebridDownload {
    return {
      id: transfer.id,
      name: releaseName(transfer.name),
      status: convertTransferStatus(transfer.status),
      addedAt: addedAt ? new Date(addedAt).toISOString() : undefined,
    };
  }

  private memberKey(id: string): string {
    return `${this.accountKey()}:${id}`;
  }

  private nzbMarker(nzb: string): string {
    const fingerprint = hashNzbUrl(this.sourceUrl(nzb), false).slice(0, 12);
    return `${fingerprint}-${this.markerSignature(fingerprint)}`;
  }

  private markerSignature(fingerprint: string): string {
    return createHmac('sha256', appConfig.bootstrap.secretKey)
      .update(`${this.accountKey()}:${fingerprint.toLowerCase()}`)
      .digest('hex')
      .slice(0, 8);
  }

  private hasNzbMarker(name?: string): boolean {
    const match = name?.match(NZB_MARKER_PATTERN);
    return !!match && match[2].toLowerCase() === this.markerSignature(match[1]);
  }

  private async isNzbTransfer(transfer: PremiumizeTransfer): Promise<boolean> {
    return (
      this.hasNzbMarker(transfer.name) ||
      !!(await PremiumizeService.nzbMembers().get(
        this.memberKey(transfer.id),
        NZB_MEMBER_TTL
      ))
    );
  }

  private beforeDeadline<T>(work: Promise<T>, deadline: number): Promise<T> {
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      const arm = () => {
        try {
          timer = setTimeout(arm, this.timeLeft(deadline));
        } catch (err) {
          reject(err);
        }
      };
      arm();
      work
        .then((value) => {
          try {
            this.timeLeft(deadline);
            resolve(value);
          } catch (err) {
            reject(err);
          }
        }, reject)
        .finally(() => clearTimeout(timer));
    });
  }

  private timeLeft(deadline: number): number {
    const left = Math.floor(deadline - performance.now());
    if (left <= 0) {
      throw new DebridError('Premiumize transfer lookup ran out of time', {
        statusCode: 408,
        statusText: 'Timeout',
        code: 'TIMEOUT',
        headers: {},
        body: null,
        type: 'api_error',
      });
    }
    return left;
  }

  private async recordTransfer(nzb: string, id: string): Promise<void> {
    const key = this.transferCacheKey(nzb);
    await PremiumizeService.recentTransfers.set(key, id, TRANSFER_CACHE_TTL);
    await PremiumizeService.transferCache().set(
      key,
      id,
      TRANSFER_CACHE_TTL,
      true
    );
    await PremiumizeService.nzbMembers().set(
      this.memberKey(id),
      { addedAt: Date.now() },
      NZB_MEMBER_TTL,
      true
    );
  }

  private async listTransfers(timeout?: number): Promise<PremiumizeTransfer[]> {
    const { transfers } = await this.request<
      PremiumizeResponse & { transfers?: PremiumizeTransfer[] }
    >('/transfer/list', { timeout });
    return transfers ?? [];
  }

  private async getNzbTransfer(id: string): Promise<PremiumizeTransfer> {
    await this.afterDeletion(id);
    const transfer = (await this.listTransfers()).find((t) => t.id === id);
    if (!transfer || !(await this.isNzbTransfer(transfer))) {
      throw new DebridError(`Premiumize transfer ${id} not found`, {
        statusCode: 404,
        statusText: 'Not Found',
        code: 'NOT_FOUND',
        headers: {},
        body: { id },
        type: 'api_error',
      });
    }
    return transfer;
  }

  private async findTransfer(
    nzb: string,
    deadline: number
  ): Promise<PremiumizeTransfer | undefined> {
    const key = this.transferCacheKey(nzb);
    const transferId =
      (await PremiumizeService.recentTransfers.get(key)) ??
      (await PremiumizeService.transferCache().get(key));
    await this.afterDeletion(transferId);
    const listed = await this.listTransfers(this.timeLeft(deadline));
    const usable = listed.filter(
      (transfer) => convertTransferStatus(transfer.status) !== 'failed'
    );
    const mapped = transferId
      ? usable.find((transfer) => transfer.id === transferId)
      : undefined;
    if (mapped) {
      if (!(await this.isNzbTransfer(mapped))) {
        await this.recordTransfer(nzb, mapped.id);
      }
      return mapped;
    }
    const marker = this.nzbMarker(nzb);
    const adopted = usable.find((transfer) => {
      const match = transfer.name?.match(NZB_MARKER_PATTERN);
      return !!match && `${match[1]}-${match[2]}`.toLowerCase() === marker;
    });
    if (adopted) {
      const member = await PremiumizeService.nzbMembers().get(
        this.memberKey(adopted.id)
      );
      if (member) {
        await PremiumizeService.recentTransfers.set(
          key,
          adopted.id,
          TRANSFER_CACHE_TTL
        );
        await PremiumizeService.transferCache().set(
          key,
          adopted.id,
          TRANSFER_CACHE_TTL,
          true
        );
      } else {
        await this.recordTransfer(nzb, adopted.id);
      }
      return adopted;
    }
    const failed = transferId
      ? listed.find((t) => t.id === transferId && t.status === 'error')
      : undefined;
    if (failed) {
      const err = this.failTransfer(failed);
      if (await this.recordFailure(failed, key, err)) {
        throw err;
      }
    }
    return undefined;
  }

  private async recordFailure(
    transfer: PremiumizeTransfer,
    key: string,
    err: DebridError
  ): Promise<boolean> {
    const seen = PremiumizeService.failedTransfers();
    const member = this.memberKey(transfer.id);
    return this.exclusively(`pm:failed:${member}`, async () => {
      if (await seen.get(member)) {
        return false;
      }
      await DebridFailureCache.mark(this.serviceName, 'usenet', key, err);
      await seen.set(member, true, TRANSFER_CACHE_TTL, true);
      return true;
    });
  }

  private async createTransfer(
    nzb: string,
    name: string,
    deadline: number
  ): Promise<PremiumizeTransfer> {
    this.timeLeft(deadline);
    if (!this.hasLiveConsumer(nzb)) {
      throw this.abortedError();
    }
    const data = await this.beforeDeadline(
      fetchNzb(nzb, undefined, true),
      deadline
    );
    if (!this.hasLiveConsumer(nzb)) {
      throw this.abortedError();
    }
    const { id, name: transferName } = await this.request<
      PremiumizeResponse & { id: string; name?: string }
    >('/transfer/create', {
      method: 'POST',
      file: { data, name },
      timeout: this.timeLeft(deadline),
    });
    await this.recordTransfer(nzb, id);
    return {
      id,
      name: transferName ?? name,
      status: 'queued',
    };
  }

  private async listFolder(id: string, path = ''): Promise<DebridFile[]> {
    const { content } = await this.request<
      PremiumizeResponse & { content?: PremiumizeItem[] }
    >('/folder/list', { params: { id } });
    const files: DebridFile[] = [];
    for (const item of content ?? []) {
      if (item.type === 'folder') {
        files.push(...(await this.listFolder(item.id, `${path}${item.name}/`)));
      } else {
        files.push({
          name: item.name,
          size: item.size ?? 0,
          mimeType: item.mime_type,
          link: item.link,
          path: `${path}${item.name}`,
          index: fileIndex(item.id),
        });
      }
    }
    return files;
  }

  private async listTransferFiles(
    transfer: PremiumizeTransfer
  ): Promise<DebridFile[]> {
    let files: DebridFile[] = [];
    if (transfer.file_id) {
      const item = await this.request<PremiumizeResponse & PremiumizeItem>(
        '/item/details',
        { params: { id: transfer.file_id } }
      );
      files = [
        {
          name: item.name,
          size: item.size ?? 0,
          mimeType: item.mime_type,
          link: item.link,
          index: fileIndex(item.id),
        },
      ];
    } else if (transfer.folder_id) {
      files = await this.listFolder(transfer.folder_id);
    }
    return files;
  }

  private resolveKey(
    prefix: string,
    playbackInfo: PlaybackInfo,
    filename: string,
    flags?: { cacheAndPlay?: boolean }
  ): string {
    const key = buildResolveKey(
      prefix,
      this.serviceName,
      playbackInfo,
      filename,
      this.config.token,
      this.config.clientIp,
      flags
    );
    return playbackInfo.serviceItemId
      ? `${key}:${playbackInfo.serviceItemId}`
      : key;
  }

  private checkProxyAccess(nzb: string): void {
    const base = appConfig.bootstrap.baseUrl;
    let url: URL;
    try {
      url = new URL(nzb);
      if (!base || url.origin !== new URL(base).origin) {
        return;
      }
    } catch {
      return;
    }
    const segments = url.pathname.split('/');
    if (!segments.includes('proxy')) {
      return;
    }
    const decoded = decodeProxyToken(
      segments[segments.indexOf('proxy') + 1] ?? ''
    );
    let auth: { username?: unknown; password?: unknown } = {};
    try {
      const parsed = decoded ? JSON.parse(decoded.rawAuth) : undefined;
      auth = parsed && typeof parsed === 'object' ? parsed : {};
    } catch {}
    if (
      typeof auth.username !== 'string' ||
      typeof auth.password !== 'string' ||
      !validateCredentials(auth.username, auth.password) ||
      !hasPermission(auth.username, Permission.Proxy)
    ) {
      throw new DebridError('NZB proxy URL is not authorised for the proxy', {
        statusCode: 403,
        statusText: 'Forbidden',
        code: 'FORBIDDEN',
        headers: {},
        body: null,
        type: 'api_error',
      });
    }
  }

  private hasLiveConsumer(nzb: string): boolean {
    const consumers = PremiumizeService.consumers.get(
      this.transferCacheKey(nzb)
    );
    return (
      !!consumers &&
      [...consumers].some((consumer) => !consumer.signal?.aborted)
    );
  }

  private abortedError(): DebridError {
    return new DebridError('resolve aborted (failover lost)', {
      statusCode: 499,
      statusText: 'Client Closed Request',
      code: 'UNKNOWN',
      headers: {},
      body: null,
      type: 'api_error',
    });
  }

  private untilAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
    if (!signal) {
      return work;
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(this.abortedError());
      if (signal.aborted) {
        work.catch(() => {});
        return onAbort();
      }
      signal.addEventListener('abort', onAbort, { once: true });
      work
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', onAbort));
    });
  }

  private failTransfer(
    transfer: PremiumizeTransfer,
    nzb?: string
  ): DebridError {
    const err = new DebridError(
      `Usenet download failed${transfer.message ? `: ${transfer.message}` : ''}`,
      {
        statusCode: 400,
        statusText: 'Usenet download failed',
        code: 'DOWNLOAD_FAILED',
        headers: {},
        body: transfer,
        type: 'api_error',
      }
    );
    if (nzb && transfer.status === 'error') {
      this.recordFailure(transfer, this.transferCacheKey(nzb), err).catch(
        () => {}
      );
    }
    return err;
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
    if (signal?.aborted) {
      throw this.abortedError();
    }
    await this.untilAborted(this.loadAccount(), signal);
    const consumerKey = playbackInfo.nzb
      ? this.transferCacheKey(playbackInfo.nzb)
      : undefined;
    const consumer = { signal };
    if (consumerKey) {
      const consumers =
        PremiumizeService.consumers.get(consumerKey) ?? new Set();
      consumers.add(consumer);
      PremiumizeService.consumers.set(consumerKey, consumers);
    }
    let link: string | undefined;
    let shared: { link?: string };
    let cached: boolean;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          ({ result: shared, cached } = await this.untilAborted(
            DistributedLock.getInstance().withLock(
              this.resolveKey('pm:lock', playbackInfo, filename, {
                cacheAndPlay,
              }),
              async () => ({
                link: await this._resolve(playbackInfo, filename, cacheAndPlay),
              }),
              {
                timeout: cacheAndPlay
                  ? TRANSFER_LOCK_TTL + this.maxWaitTime + this.pollInterval
                  : TRANSFER_LOCK_TTL,
                ttl: cacheAndPlay
                  ? TRANSFER_LOCK_TTL +
                    this.maxWaitTime +
                    this.pollInterval +
                    10000
                  : TRANSFER_LOCK_TTL + 10000,
                type: 'memory',
              }
            ),
            signal
          ));
          link = cached
            ? await this.untilAborted(
                this._resolve(playbackInfo, filename, cacheAndPlay),
                signal
              )
            : shared.link;
          break;
        } catch (err) {
          if (
            signal?.aborted ||
            attempt >= 2 ||
            (err as DebridError).statusCode !== 499
          ) {
            throw err;
          }
          await this.untilAborted(
            new Promise((resolve) =>
              setTimeout(resolve, ABANDONED_RETRY_DELAY)
            ),
            signal
          );
        }
      }
    } finally {
      const consumers = consumerKey
        ? PremiumizeService.consumers.get(consumerKey)
        : undefined;
      consumers?.delete(consumer);
      if (consumers?.size === 0) {
        PremiumizeService.consumers.delete(consumerKey!);
      }
    }
    return link;
  }

  private async _resolve(
    playbackInfo: PlaybackInfo & { type: 'usenet' },
    filename: string,
    cacheAndPlay: boolean
  ): Promise<string | undefined> {
    const { nzb, hash, serviceItemId } = playbackInfo;
    if (!nzb && !serviceItemId) {
      throw new DebridError('Premiumize needs an NZB URL to resolve', {
        statusCode: 400,
        statusText: 'Bad Request',
        code: 'BAD_REQUEST',
        headers: {},
        body: { hash },
        type: 'api_error',
      });
    }
    const label = nzb
      ? `NZB ${this.nzbMarker(nzb)}`
      : `transfer ${serviceItemId}`;

    const cacheKey = this.resolveKey('pm:cache', playbackInfo, filename);
    let transfer: PremiumizeTransfer;
    if (!nzb) {
      transfer = await this.getNzbTransfer(serviceItemId!);
    } else {
      if (!/^https?:\/\//i.test(nzb)) {
        throw new DebridError('Premiumize can only fetch http(s) NZB URLs', {
          statusCode: 400,
          statusText: 'Bad Request',
          code: 'BAD_REQUEST',
          headers: {},
          body: { hash },
          type: 'api_error',
        });
      }
      this.checkProxyAccess(nzb);
      const cachedLink =
        await PremiumizeService.playbackLinkCache.get(cacheKey);
      if (cachedLink) {
        const live = (await this.listTransfers()).find(
          (t) => t.id === cachedLink.transferId
        );
        const file =
          live && convertTransferStatus(live.status) === 'downloaded'
            ? (await this.listTransferFiles(live)).find(
                (f) => f.index === cachedLink.fileIndex && f.link
              )
            : undefined;
        if (file?.link) {
          logger.debug(`Using cached link for ${label}`);
          return file.link;
        }
      }
      const name = `${releaseName(playbackInfo.title ?? filename)} [${this.nzbMarker(nzb)}].nzb`;
      const lockTransfer = (timeout: number) =>
        DistributedLock.getInstance().withLock(
          `pm:transfer:${this.transferCacheKey(nzb)}`,
          async (): Promise<PremiumizeTransfer> => {
            const deadline = performance.now() + TRANSFER_REQUEST_WINDOW;
            const existing = await this.findTransfer(nzb, deadline);
            if (existing) {
              logger.debug(`Found existing transfer for ${label}`, {
                id: existing.id,
                status: existing.status,
              });
              return existing;
            }
            await DebridFailureCache.check(
              this.serviceName,
              'usenet',
              this.transferCacheKey(nzb)
            );
            logger.debug(`Adding transfer for ${label}`);
            return this.createTransfer(nzb, name, deadline);
          },
          { timeout, ttl: TRANSFER_LOCK_TTL, type: 'sql' }
        );
      const waitUntil = performance.now() + TRANSFER_LOCK_TTL;
      let locked: Awaited<ReturnType<typeof lockTransfer>>;
      for (let final = false; ;) {
        try {
          locked = await lockTransfer(final ? 1 : TRANSFER_LOCK_WAIT);
        } catch (err) {
          if (!/^Timed out waiting for/.test((err as Error).message) || final) {
            throw err;
          }
          final = performance.now() >= waitUntil;
          continue;
        }
        if (!locked.cached) {
          break;
        }
        const id = locked.result.id;
        const left = Math.floor(waitUntil - performance.now());
        const current =
          left > 0
            ? (await this.listTransfers(left)).find((t) => t.id === id)
            : undefined;
        if (current && performance.now() < waitUntil) {
          locked = { ...locked, result: current };
          break;
        }
        if (final) {
          throw new DebridError('Premiumize transfer lookup ran out of time', {
            statusCode: 408,
            statusText: 'Timeout',
            code: 'TIMEOUT',
            headers: {},
            body: null,
            type: 'api_error',
          });
        }
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.max(
              Math.min(ABANDONED_RETRY_DELAY, waitUntil - performance.now()),
              0
            )
          )
        );
        final = performance.now() >= waitUntil;
      }
      transfer = locked.result;
    }

    return this.resolveTransfer(
      playbackInfo,
      transfer,
      filename,
      cacheAndPlay,
      cacheKey,
      label
    );
  }

  private async exclusively<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const waitUntil = performance.now() + TRANSFER_LOCK_TTL;
    for (;;) {
      let ran = false;
      let value: T | undefined;
      try {
        await DistributedLock.getInstance().withLock(
          key,
          async () => {
            value = await fn();
            ran = true;
            return value;
          },
          { timeout: TRANSFER_LOCK_WAIT, ttl: TRANSFER_LOCK_TTL, type: 'sql' }
        );
      } catch (err) {
        if (
          ran ||
          !/^Timed out waiting for/.test((err as Error).message) ||
          performance.now() >= waitUntil
        ) {
          throw err;
        }
        continue;
      }
      if (ran) {
        return value as T;
      }
      if (performance.now() >= waitUntil) {
        throw new DebridError('Premiumize transfer lock ran out of time', {
          statusCode: 408,
          statusText: 'Timeout',
          code: 'TIMEOUT',
          headers: {},
          body: null,
          type: 'api_error',
        });
      }
      await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_DELAY));
    }
  }

  private async resolveTransfer(
    playbackInfo: PlaybackInfo & { type: 'usenet' },
    transfer: PremiumizeTransfer,
    filename: string,
    cacheAndPlay: boolean,
    cacheKey: string,
    label: string
  ): Promise<string | undefined> {
    const { nzb, metadata, hash } = playbackInfo;
    let status = convertTransferStatus(transfer.status);
    if (status === 'failed') {
      throw this.failTransfer(transfer, nzb);
    }

    if (status !== 'downloaded') {
      if (!cacheAndPlay) {
        return undefined;
      }
      const transferId = transfer.id;
      const deadline = Date.now() + this.maxWaitTime;
      for (let i = 0; Date.now() < deadline; i++) {
        const budget = Math.max(deadline - Date.now(), 0);
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.min(this.pollInterval, i === 0 ? budget / 2 : budget)
          )
        );
        if (deadline - Date.now() <= 0) {
          break;
        }
        if (nzb && !this.hasLiveConsumer(nzb)) {
          throw this.abortedError();
        }
        const polled = (await this.listTransfers(deadline - Date.now())).find(
          (t) => t.id === transferId
        );
        if (!polled) {
          logger.warn(`Failed to find ${label} in transfers`);
          continue;
        }
        transfer = polled;
        status = convertTransferStatus(polled.status);
        logger.debug(`Polled status for ${label}`, {
          attempt: i + 1,
          status: polled.status,
          progress: polled.progress,
        });
        if (status === 'downloaded') {
          break;
        }
        if (status === 'failed') {
          throw this.failTransfer(polled, nzb);
        }
      }
      if (status !== 'downloaded') {
        throw new DebridError(
          `Usenet download timed out waiting for completion (status: ${status})`,
          {
            statusCode: 408,
            statusText: 'Timeout',
            code: 'TIMEOUT',
            headers: {},
            body: transfer,
            type: 'api_error',
          }
        );
      }
    }

    if (nzb && !this.hasLiveConsumer(nzb)) {
      throw this.abortedError();
    }
    const files = await this.listTransferFiles(transfer);
    let file: DebridFile | undefined;
    const candidates = files.filter(
      (f) => !SAMPLE_FILE_PATTERN.test(f.name ?? '')
    );
    if (playbackInfo.fileIndex !== undefined) {
      const indexed = files.filter((f) => f.index === playbackInfo.fileIndex);
      file = indexed.length === 1 ? indexed[0] : undefined;
    } else if (candidates.length > 0) {
      const title = releaseName(transfer.name) ?? filename;
      const download: DebridDownload = {
        id: transfer.id,
        name: title,
        status: 'downloaded',
        files: candidates,
      };
      const parsedFiles = await parseFileNames(
        selectableFileNames(title, candidates)
      );
      const scrambled = isScrambledEpisode(
        title,
        candidates,
        parsedFiles,
        metadata
      );
      file = await selectFileInTorrentOrNZB(
        {
          type: 'usenet' as const,
          nzb,
          hash,
          title,
          size: 0,
        },
        download,
        parsedFiles,
        metadata,
        {
          chosenFilename: playbackInfo.filename,
          chosenIndex: playbackInfo.index,
          skipSeasonEpisodeCheck: scrambled,
        }
      );
      const parsedFile = file?.name ? parsedFiles.get(file.name) : undefined;
      if (!scrambled && parsedFile && isSeasonWrong(parsedFile, metadata)) {
        logger.debug(
          `Season ${metadata?.season} not found in ${file?.name}, skipping...`
        );
        file = undefined;
      }
    }

    if (!file?.link) {
      throw new DebridError('No matching file found', {
        statusCode: 400,
        statusText: 'No matching file found',
        code: 'NO_MATCHING_FILE',
        headers: {},
        body: { availableFiles: files.map((f) => f.name) },
        type: 'api_error',
      });
    }

    logger.debug(`Found matching file`, {
      chosenFile: file.name,
      availableFiles: `[${files.map((f) => f.name).join(', ')}]`,
    });

    if (nzb) {
      await PremiumizeService.playbackLinkCache.set(
        cacheKey,
        { link: file.link, transferId: transfer.id, fileIndex: file.index },
        appConfig.builtins.debrid.playbackLinkCacheTtl,
        true
      );
    }

    return file.link;
  }
}
