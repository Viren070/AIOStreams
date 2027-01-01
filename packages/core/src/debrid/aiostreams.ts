import {
  appConfig,
  constants,
  ServiceId,
  createLogger,
} from '../utils/index.js';
import { checkAuthToken, parseCredential } from '../utils/auth.js';
import { Permission } from '../utils/permissions.js';
import {
  DebridServiceConfig,
  DebridDownload,
  DebridError,
  DebridFile,
  PlaybackInfo,
  TorrentDebridService,
  UsenetDebridService,
} from './base.js';
import { canonicalNzbHash } from './utils.js';
import { usenetEngineConfig } from '../usenet/engine/index.js';
import {
  NativeUsenetCredentialSchema,
  encodeUsenetStreamToken,
  libraryEntryToDownload,
  addUsenetNzb,
  deleteUsenetLibraryEntry,
  resolveFileList,
  selectStreamFile,
  warmUsenetStreamTarget,
  toDebridFiles,
  shouldSkipDegraded,
  hasRecentStreamActivity,
  type UsenetStreamToken,
} from '../usenet/integration/index.js';
import {
  storedFileInfo,
  storedFilesByPost,
  type StoredInfo,
} from '../media-info/lookup.js';
import { toWireMediaInfo } from '../media-info/wire.js';
import {
  ReleaseBlocklistRepository,
  UsenetLibraryRepository,
  type UsenetLibraryEntry,
} from '../db/index.js';
import { markReleaseDeadForCode } from '../release-blocklist/feedback.js';
import { nzbContentKey } from '../release-blocklist/keys.js';
import { NativeTorrents } from '../torrent/index.js';
import { engineStreamPath } from '../engine/urls.js';

const logger = createLogger('usenet/service');

const LIBRARY_LIMIT = 25_000;

/**
 * The built-in engines as a service: usenet from the NNTP engine, and torrents
 * from the torrent engine when the instance runs it.
 *
 * Unlike WebDAV-based usenet services, native streams are served directly from
 * this AIOStreams instance via an internal byte-serving endpoint under
 * `BASE_URL` — they are never routed through the built-in proxy (there are no
 * embedded WebDAV credentials to hide).
 *
 * Providers are configured globally by the administrator; a user authorises use
 * of the engine by supplying an `aiostreamsAuth` (`username:password`)
 * credential that exists in `AIOSTREAMS_AUTH`.
 */
export class NativeService
  implements UsenetDebridService, TorrentDebridService
{
  readonly serviceName: ServiceId = constants.AIOSTREAMS_SERVICE;

  private readonly aiostreamsAuth: string;
  private readonly torrents: NativeTorrents;

  constructor(private readonly config: DebridServiceConfig) {
    const parsed = NativeUsenetCredentialSchema.parse(config.token);
    this.aiostreamsAuth = parsed.aiostreamsAuth;
    this.torrents = new NativeTorrents(this.owner);
  }

  get capabilities() {
    return { torrents: appConfig.torrent.enabled, usenet: true };
  }

  /** The authorising username (owner of resolved/added library entries). */
  private get owner(): string | undefined {
    return parseCredential(this.aiostreamsAuth)?.username || undefined;
  }

  /**
   * Throw a 401 DebridError unless the supplied auth pair is valid and the user
   * holds the `service` permission. Accepts `user:pass` or `base64(user:pass)`.
   */
  private assertAuthorised(): void {
    const check = checkAuthToken(this.aiostreamsAuth, Permission.Service);
    if (!check.ok) {
      throw new DebridError(
        `Invalid AIOStreams auth for native usenet: ${check.reason}`,
        {
          statusCode: 401,
          statusText: 'Unauthorized',
          code: 'UNAUTHORIZED',
          headers: {},
          body: null,
          type: 'api_error',
        }
      );
    }
  }

  /**
   * Availability is proven on demand by the engine, so any NZB we have not seen
   * is reported as `cached` (playable). Previously-resolved NZBs are reported
   * with `library: true` plus their stored streamable file list, and previously-
   * failed NZBs are reported as `failed` so the caller skips them. Under the
   * strict damage policy, `degraded` entries are reported the same way so
   * damaged releases drop out of results in favour of clean ones. Lookups are
   * keyed by whatever hash the search minted (`hashNzbUrl`) and resolved
   * through the alias table onto content-hash-keyed library rows, so a post
   * that failed via one indexer is reported failed for every indexer's URL of
   * it (once that URL has been seen once).
   */
  async checkNzbs(
    nzbs: { name?: string; hash?: string }[]
  ): Promise<DebridDownload[]> {
    this.assertAuthorised();
    if (usenetEngineConfig().providers.length === 0) {
      logger.warn(
        'no usenet providers configured; treating all nzbs as unavailable'
      );
      return [];
    }

    const hashes = nzbs.map((n) => n.hash).filter((h): h is string => !!h);
    const library = await UsenetLibraryRepository.getManyResolved(hashes).catch(
      (err): Map<string, UsenetLibraryEntry> => {
        logger.warn({ err }, 'failed to read usenet library; assuming empty');
        return new Map();
      }
    );

    const probed = await storedFilesByPost(
      [...library.values()].map((e) => e.nzbHash)
    ).catch(() => new Map<string, Map<string, StoredInfo>>());

    const policy = appConfig.usenet.damagePolicy;
    return nzbs.map(({ name, hash }) => {
      const entry = hash ? library.get(hash) : undefined;
      if (
        entry?.status === 'failed' ||
        shouldSkipDegraded(entry?.status, policy)
      ) {
        return {
          id: hash ?? name ?? 'unknown',
          hash,
          name: entry?.name ?? name,
          status: 'failed' as const,
          library: true,
        };
      }
      const posted = entry ? probed.get(entry.nzbHash) : undefined;
      const files: DebridFile[] | undefined = entry?.files.length
        ? toDebridFiles(entry.files).map((file) => {
            const stored = storedFileInfo(posted, file);
            return stored
              ? {
                  ...file,
                  mediaInfo: toWireMediaInfo(stored.info),
                  mediaInfoSource: stored.source,
                }
              : file;
          })
        : undefined;
      return {
        id: hash ?? name ?? 'unknown',
        hash,
        name: entry?.name ?? name,
        size: entry?.size,
        status: 'cached' as const,
        library: !!entry,
        files,
      };
    });
  }

  /**
   * Retryable 404 for a degraded entry hidden by the strict damage policy
   */
  private throwDegradedSkipped(hash: string): never {
    logger.debug({ hash }, 'skipping nzb: degraded under strict damage policy');
    throw new DebridError('release is degraded and damage policy is strict', {
      statusCode: 404,
      statusText: 'Not Found',
      code: 'NOT_FOUND',
      headers: {},
      body: null,
      type: 'api_error',
    });
  }

  /**
   * Build the internal byte-serving URL for the selected file. The actual NZB
   * fetch, inspection, and seekable streaming happen in the route handler; here
   * we only authorise, validate that providers exist, and mint the (encrypted)
   * stream token.
   */
  async resolve(
    playbackInfo: PlaybackInfo,
    filename: string,
    _cacheAndPlay?: boolean,
    autoRemoveDownloads?: boolean,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    const startedAt = Date.now();
    this.assertAuthorised();
    if (playbackInfo.type === 'torrent') {
      return this.torrents.resolve(playbackInfo, filename, signal);
    }

    if (usenetEngineConfig().providers.length === 0) {
      throw new DebridError('No usenet providers are configured', {
        statusCode: 503,
        statusText: 'Service Unavailable',
        code: 'SERVICE_UNAVAILABLE',
        headers: {},
        body: null,
        type: 'api_error',
      });
    }

    const shapedFromUrl = playbackInfo.nzb
      ? canonicalNzbHash(playbackInfo.nzb)
      : undefined;
    const nzbHash = shapedFromUrl?.stable
      ? shapedFromUrl.hash
      : playbackInfo.hash;

    const resolved = await UsenetLibraryRepository.getResolved(nzbHash).catch(
      () => undefined
    );
    const existing = resolved?.entry;

    if (!playbackInfo.nzb) {
      const entry =
        existing ??
        (playbackInfo.serviceItemId
          ? (
              await UsenetLibraryRepository.getResolved(
                playbackInfo.serviceItemId
              ).catch(() => undefined)
            )?.entry
          : undefined);
      if (entry?.nzbUrl) {
        playbackInfo.nzb = entry.nzbUrl;
      }
    }

    if (!playbackInfo.nzb) {
      throw new DebridError('native usenet requires an NZB URL', {
        statusCode: 400,
        statusText: 'Bad Request',
        code: 'NO_MATCHING_FILE',
        headers: {},
        body: null,
        type: 'api_error',
      });
    }

    if (existing?.status === 'failed') {
      // Short-circuit on a cached failure WITHOUT re-checking providers. Logged
      // so a fast "previously failed" rejection is distinguishable from a fresh
      // inspect failure (delete the library entry to force a re-inspect).
      logger.debug(
        {
          hash: nzbHash,
          failReason: existing.failReason,
          errorCode: existing.errorCode,
          failCount: existing.failCount,
          failedAt: existing.lastUsedAt,
        },
        'skipping nzb: cached failure (delete the library entry to retry)'
      );
      // ensure the release is marked dead in the blocklist if it was previously failed
      markReleaseDeadForCode(
        existing.errorCode,
        playbackInfo.releaseKey,
        nzbContentKey(resolved?.contentHash)
      );
      throw new DebridError('nzb previously failed on all providers', {
        statusCode: 404,
        statusText: 'Not Found',
        code: 'DOWNLOAD_FAILED',
        headers: {},
        body: null,
        type: 'api_error',
      });
    }

    // The strict lens skips degraded entries unless this content is being
    // streamed right now
    const policy = appConfig.usenet.damagePolicy;
    if (
      shouldSkipDegraded(
        existing?.status,
        policy,
        hasRecentStreamActivity(resolved?.contentHash ?? nzbHash)
      )
    ) {
      this.throwDegradedSkipped(nzbHash);
    }

    if (
      playbackInfo.releaseKey &&
      (await ReleaseBlocklistRepository.isLocallyBlocked(
        playbackInfo.releaseKey
      ).catch(() => false))
    ) {
      // Only this instance's own verdicts block resolve; remote-sourced ones
      // filter at list time and an explicit attempt is allowed through so a
      // success can retract them.
      logger.debug(
        { hash: nzbHash, releaseKey: playbackInfo.releaseKey },
        'skipping nzb: release is blocklisted by this instance'
      );
      throw new DebridError('release is blocklisted by this instance', {
        statusCode: 404,
        statusText: 'Not Found',
        code: 'NOT_FOUND',
        headers: {},
        body: null,
        type: 'api_error',
      });
    }

    const {
      files,
      nzbHash: contentHash,
      status,
    } = await resolveFileList(
      playbackInfo,
      resolved?.contentHash ?? nzbHash,
      this.owner,
      existing?.files.length ? toDebridFiles(existing.files) : undefined,
      signal
    );
    signal?.throwIfAborted();

    // The import (or rekey) may have just revealed a degraded entry.
    const entryStatus = status ?? existing?.status;
    if (
      shouldSkipDegraded(
        entryStatus,
        policy,
        hasRecentStreamActivity(contentHash)
      )
    ) {
      this.throwDegradedSkipped(contentHash);
    }

    const selected = await selectStreamFile(playbackInfo, filename, files);
    if (!selected) {
      throw new DebridError('no matching file found in nzb', {
        statusCode: 400,
        statusText: 'Bad Request',
        code: 'NO_MATCHING_FILE',
        headers: {},
        body: { availableFiles: files.map((f) => f.name) },
        type: 'api_error',
      });
    }

    UsenetLibraryRepository.touch(contentHash).catch(() => {});

    const chosenFilename = selected.name ?? filename;
    const streamToken: UsenetStreamToken = {
      nzb: playbackInfo.nzb,
      hash: contentHash,
      fileIndex: selected.index,
      innerPath: selected.path,
      filename: chosenFilename,
      releaseKey: playbackInfo.releaseKey,
      indexer: playbackInfo.indexer,
      infoUrl: playbackInfo.infoUrl,
      owner: this.owner,
      imdbId: playbackInfo.metadata?.imdbId ?? undefined,
      tmdbId: playbackInfo.metadata?.tmdbId ?? undefined,
      tvdbId: playbackInfo.metadata?.tvdbId ?? undefined,
      season: playbackInfo.metadata?.season,
      episode: playbackInfo.metadata?.episode,
    };
    const token = encodeUsenetStreamToken(streamToken);

    warmUsenetStreamTarget({
      hash: contentHash,
      fileIndex: selected.index,
      innerPath: selected.path,
    });
    const url = appConfig.bootstrap.baseUrl + engineStreamPath(token);
    logger.debug(
      {
        hash: contentHash,
        filename: chosenFilename,
        fileIndex: selected.index,
        innerPath: selected.path,
        latency: Date.now() - startedAt,
        files: files.map((f) => f.name),
      },
      'minted native usenet stream url'
    );

    return url;
  }

  /**
   * Manually add an NZB by URL: fetch, parse, inspect, and persist as a `manual`
   * library entry (lifecycle queued → inspecting → available|failed). Used by
   * the dashboard's manual-add dropzone / URL field.
   */
  async addNzb(nzb: string, name: string): Promise<DebridDownload> {
    this.assertAuthorised();
    const entry = await addUsenetNzb({ url: nzb, name, owner: this.owner });
    return libraryEntryToDownload(entry);
  }

  /** Entry projection with the strict lens applied. */
  private entryToDownload(
    entry: Parameters<typeof libraryEntryToDownload>[0]
  ): DebridDownload {
    const download = libraryEntryToDownload(entry);
    if (shouldSkipDegraded(entry.status, appConfig.usenet.damagePolicy)) {
      download.status = 'failed';
    }
    return download;
  }

  /**
   * List previously-added/resolved library entries (drives the built-in library
   * addon's catalog). With an `id`, returns just that entry.
   */
  async listNzbs(id?: string): Promise<DebridDownload[]> {
    this.assertAuthorised();
    if (id) {
      const entry = (await UsenetLibraryRepository.getResolved(id))?.entry;
      return entry ? [this.entryToDownload(entry)] : [];
    }
    const entries = await UsenetLibraryRepository.listForLibrary(LIBRARY_LIMIT);
    return entries.map((entry) => this.entryToDownload(entry));
  }

  /** Fetch a single library entry (file list included) by NZB hash. */
  async getNzb(nzbId: string): Promise<DebridDownload> {
    this.assertAuthorised();
    const entry = (await UsenetLibraryRepository.getResolved(nzbId))?.entry;
    if (!entry) {
      throw new DebridError('nzb not found in library', {
        statusCode: 404,
        statusText: 'Not Found',
        code: 'NOT_FOUND',
        headers: {},
        body: null,
        type: 'api_error',
      });
    }
    return this.entryToDownload(entry);
  }

  /** Remove a library entry by NZB hash (any alias of it works). */
  async removeNzb(nzbId: string): Promise<void> {
    this.assertAuthorised();
    const resolved = await UsenetLibraryRepository.getResolved(nzbId);
    await deleteUsenetLibraryEntry(resolved?.entry.nzbHash ?? nzbId);
  }

  /**
   * The native library is backed directly by the DB (UsenetLibraryRepository),
   * so {@link listNzbs} is always live — there is no per-token cache to
   * invalidate. Implemented so the built-in library refresh action is supported
   * rather than erroring.
   */
  async refreshLibraryCache(): Promise<void> {
    this.assertAuthorised();
  }

  async checkMagnets(magnets: string[]): Promise<DebridDownload[]> {
    this.assertAuthorised();
    return this.torrents.check(magnets);
  }

  knownStatus(torrent: {
    hash?: string;
    seeders?: number;
    private?: boolean;
  }): DebridDownload['status'] | undefined {
    this.assertAuthorised();
    return this.torrents.knownStatus(torrent);
  }

  async listMagnets(): Promise<DebridDownload[]> {
    this.assertAuthorised();
    return this.torrents.list(LIBRARY_LIMIT);
  }

  async addMagnet(magnet: string): Promise<DebridDownload> {
    this.assertAuthorised();
    return this.torrents.add(magnet);
  }

  async addTorrent(file: Buffer): Promise<DebridDownload> {
    this.assertAuthorised();
    return this.torrents.addFile(file);
  }

  async getMagnet(magnetId: string): Promise<DebridDownload> {
    this.assertAuthorised();
    return this.torrents.get(magnetId);
  }

  /** Links from `resolve` play as they are. */
  async generateTorrentLink(link: string): Promise<string> {
    return link;
  }

  async removeMagnet(magnetId: string): Promise<void> {
    this.assertAuthorised();
    await this.torrents.remove(magnetId);
  }
}
