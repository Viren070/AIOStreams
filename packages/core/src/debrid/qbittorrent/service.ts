import path from 'node:path';
import pLimit from 'p-limit';
import {
  appConfig,
  constants,
  createLogger,
  encryptString,
  ServiceId,
} from '../../utils/index.js';
import {
  type DebridDownload,
  type DebridServiceConfig,
  type PlaybackInfo,
  type TorrentDebridService,
} from '../base.js';
import {
  parseFileNames,
  selectableFileNames,
  selectFileInTorrentOrNZB,
  type Torrent,
} from '../utils.js';
import { fileToAdd, readTorrentFile } from '../../torrent/metainfo/index.js';
import { engineStreamPath } from '../../engine/urls.js';
import type { TorrentFile, TorrentInfo } from '../../qbittorrent/api.js';
import {
  failure,
  isOurs,
  parseQbittorrentCredential,
  QbittorrentClient,
  QBITTORRENT_TAG,
  type QbittorrentCredential,
} from './client.js';
import type { QbittorrentStreamToken } from './stream.js';

function encodeQbittorrentStreamToken(token: QbittorrentStreamToken): string {
  const enc = encryptString(JSON.stringify({ kind: 'qbittorrent', ...token }));
  if (!enc.success) {
    throw new Error('failed to encrypt qBittorrent stream token');
  }
  return enc.data;
}

const logger = createLogger('debrid:qbittorrent');

/** How long one look at a client serves the checks after it. */
const SNAPSHOT_FOR = 10_000;
const RESOLVE_WITHIN = 20_000;
const POLL = 1_000;
const FILE_PRIORITY_SETTLE = 1_000;
const BROKEN = new Set(['error', 'missingFiles']);
const AWAITING_METADATA = new Set(['metaDL', 'forcedMetaDL']);
const STOPPED = new Set(['pausedDL', 'stoppedDL']);

interface Seen {
  at: number;
  torrent: TorrentInfo | null;
  files?: TorrentFile[];
}

const seen = new Map<string, Map<string, Seen>>();

function seenFor(key: string): Map<string, Seen> {
  let map = seen.get(key);
  if (!map) {
    map = new Map();
    seen.set(key, map);
  }
  return map;
}

function toDownload(
  torrent: TorrentInfo,
  files: TorrentFile[] | undefined
): DebridDownload {
  return {
    id: torrent.hash,
    hash: torrent.hash,
    name: torrent.name,
    size: torrent.size,
    private: torrent.private,
    addedAt: new Date(torrent.added_on * 1000).toISOString(),
    status: BROKEN.has(torrent.state)
      ? 'failed'
      : AWAITING_METADATA.has(torrent.state)
        ? 'downloading'
        : 'cached',
    library: true,
    seeders: torrent.num_complete >= 0 ? torrent.num_complete : undefined,
    files: files?.map((f) => ({
      id: f.index,
      index: f.index,
      name: path.posix.basename(f.name.replace(/\\/g, '/')),
      path: f.name,
      size: f.size,
      complete: f.progress >= 1,
    })),
  };
}

function magnetOf(info: PlaybackInfo & { type: 'torrent' }): string {
  const params = [`xt=urn:btih:${info.hash}`];
  if (info.title) params.push(`dn=${encodeURIComponent(info.title)}`);
  for (const tracker of info.sources) {
    if (tracker.includes('://'))
      params.push(`tr=${encodeURIComponent(tracker)}`);
  }
  return `magnet:?${params.join('&')}`;
}

/**
 * A user's own qBittorrent as a service: a torrent plays from its files while
 * it downloads there, and stays there to seed under qBittorrent's own rules.
 * Only a play adds one, so failover, preloading and precaching pass it by.
 */
export class QbittorrentService implements TorrentDebridService {
  readonly serviceName: ServiceId = constants.QBITTORRENT_SERVICE;
  readonly capabilities = { torrents: true, usenet: false };
  private readonly credential: QbittorrentCredential;
  private readonly client: QbittorrentClient;

  constructor(private readonly config: DebridServiceConfig) {
    this.credential = parseQbittorrentCredential(config.token);
    this.client = new QbittorrentClient(this.credential);
  }

  /** Cached when in the client with the matched file whole; one with errors is hidden. */
  async checkMagnets(hashes: string[]): Promise<DebridDownload[]> {
    const now = Date.now();
    const known = seenFor(this.client.key);
    for (const [hash, s] of known) {
      if (now - s.at > SNAPSHOT_FOR) known.delete(hash);
    }
    const wanted = [...new Set(hashes.map((h) => h.toLowerCase()))];
    const stale = wanted.filter((h) => !known.has(h));
    if (stale.length) {
      const found = new Map(
        (await this.client.info({ hashes: stale })).map((t) => [t.hash, t])
      );
      const limit = pLimit(4);
      await Promise.all(
        stale.map((hash) =>
          limit(async () => {
            const torrent = found.get(hash) ?? null;
            const files =
              torrent && !AWAITING_METADATA.has(torrent.state)
                ? await this.client.files(hash).catch(() => undefined)
                : undefined;
            known.set(hash, { at: now, torrent, files });
          })
        )
      );
    }
    return wanted.flatMap((hash) => {
      const s = known.get(hash);
      return s?.torrent ? [toDownload(s.torrent, s.files)] : [];
    });
  }

  async resolve(
    info: PlaybackInfo,
    filename: string,
    _cacheAndPlay: boolean,
    _autoRemoveDownloads?: boolean,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    if (info.type !== 'torrent') {
      throw failure(400, 'BAD_REQUEST', 'qBittorrent only plays torrents');
    }
    const hash = info.hash.toLowerCase();
    const until = Date.now() + RESOLVE_WITHIN;
    let [torrent] = await this.client.info({ hashes: [hash] });
    if (!torrent) {
      await this.add({ ...info, hash });
      torrent = await this.waitFor(hash, () => true, until, signal);
    }
    if (BROKEN.has(torrent.state)) {
      throw failure(502, 'BAD_GATEWAY', `qBittorrent reports ${torrent.state}`);
    }
    torrent = await this.waitFor(
      hash,
      (t) => !AWAITING_METADATA.has(t.state),
      until,
      signal
    );
    const files = await this.client.files(hash);
    const file = await this.choose(torrent, files, info, filename);
    await this.prioritise(torrent, files, file);
    seenFor(this.client.key).delete(hash);
    const name = path.posix.basename(file.name.replace(/\\/g, '/'));
    const token = encodeQbittorrentStreamToken({
      credential: this.config.token,
      hash,
      fileIndex: file.index,
      filename: name,
      private: torrent.private ?? info.private,
      sources: info.sources.length ? info.sources : undefined,
    });
    logger.debug({ hash, file: file.name }, 'minted qbittorrent stream url');
    return appConfig.bootstrap.baseUrl + engineStreamPath(token, name);
  }

  private async add(info: PlaybackInfo & { type: 'torrent' }): Promise<void> {
    const file = await fileToAdd(info, false);
    if (file) {
      await this.client.add({
        file,
        name: `${info.title ?? info.hash}.torrent`,
      });
    } else if (info.private) {
      throw failure(
        400,
        'STORE_MAGNET_INVALID',
        "a private torrent can't be added without its .torrent"
      );
    } else {
      await this.client.add({ magnet: magnetOf(info) });
    }
    void this.client.reannounce(info.hash).catch(() => {});
  }

  private async waitFor(
    hash: string,
    ready: (torrent: TorrentInfo) => boolean,
    until: number,
    signal?: AbortSignal
  ): Promise<TorrentInfo> {
    for (;;) {
      const [torrent] = await this.client.info({ hashes: [hash] });
      if (torrent && ready(torrent)) return torrent;
      if (Date.now() + POLL > until) {
        throw failure(
          504,
          'TIMEOUT',
          torrent
            ? "qBittorrent didn't get the torrent's details in time"
            : "qBittorrent didn't add the torrent"
        );
      }
      signal?.throwIfAborted();
      await new Promise((r) => setTimeout(r, POLL));
    }
  }

  private async choose(
    torrent: TorrentInfo,
    files: TorrentFile[],
    info: PlaybackInfo & { type: 'torrent' },
    filename: string
  ): Promise<TorrentFile> {
    const named =
      info.fileIndex !== undefined
        ? files.find((f) => f.index === info.fileIndex)
        : undefined;
    if (named) return named;
    const download = toDownload(torrent, files);
    const asTorrent: Torrent = {
      type: 'torrent',
      title: torrent.name,
      hash: torrent.hash,
      size: torrent.size,
      sources: info.sources,
      private: torrent.private,
    };
    const selected = await selectFileInTorrentOrNZB(
      asTorrent,
      download,
      await parseFileNames(selectableFileNames(torrent.name, download.files!)),
      info.metadata,
      { chosenFilename: info.filename ?? filename, chosenIndex: info.index }
    );
    const file = files.find((f) => f.index === selected?.index);
    if (!file) {
      throw failure(400, 'NO_MATCHING_FILE', 'no matching file in the torrent');
    }
    return file;
  }

  /**
   * Torrents AIOStreams added get the played file first, and with only the
   * played file wanted, unfinished files nobody raised are skipped. One the
   * user added is left alone, but for a skipped file being played.
   */
  private async prioritise(
    torrent: TorrentInfo,
    files: TorrentFile[],
    file: TorrentFile
  ): Promise<void> {
    const hash = torrent.hash;
    if (!isOurs(torrent)) {
      if (file.priority === 0) {
        await this.client.setFilePriority(hash, [file.index], 1);
        this.refreshPiecePriority(torrent);
      }
      return;
    }
    let changed = false;
    // Under the 7 qBittorrent gives each file's first and last pieces.
    if (file.priority !== 6) {
      await this.client.setFilePriority(hash, [file.index], 6);
      changed = true;
    }
    if (this.credential.skipOtherFiles) {
      const others = files
        .filter(
          (f) => f.index !== file.index && f.progress < 1 && f.priority === 1
        )
        .map((f) => f.index);
      if (others.length) {
        await this.client.setFilePriority(hash, others, 0);
        changed = true;
      }
    }
    if (changed) this.refreshPiecePriority(torrent);
    if (torrent.state === 'queuedDL') await this.client.forceStart(hash);
    else if (STOPPED.has(torrent.state)) await this.client.start(hash);
  }

  private refreshPiecePriority(torrent: TorrentInfo): void {
    if (!torrent.f_l_piece_prio) return;
    setTimeout(() => {
      this.client.refreshFirstLastPiecePriority(torrent.hash).catch(() => {});
    }, FILE_PRIORITY_SETTLE).unref();
  }

  async listMagnets(): Promise<DebridDownload[]> {
    const torrents = await this.client.info({ tag: QBITTORRENT_TAG });
    return torrents.map((t) => ({
      ...toDownload(t, undefined),
      status: t.progress >= 1 ? 'downloaded' : 'downloading',
    }));
  }

  async getMagnet(id: string): Promise<DebridDownload> {
    const [torrent] = await this.client.info({ hashes: [id.toLowerCase()] });
    if (!torrent) {
      throw failure(404, 'NOT_FOUND', 'the torrent is not in qBittorrent');
    }
    return toDownload(torrent, await this.client.files(torrent.hash));
  }

  async addMagnet(magnet: string): Promise<DebridDownload> {
    await this.client.add({ magnet });
    const hash = /btih:([a-f0-9]{40})/i.exec(magnet)?.[1]?.toLowerCase();
    return { id: hash ?? magnet, hash, status: 'queued' };
  }

  async addTorrent(file: Buffer, name?: string): Promise<DebridDownload> {
    const { hash } = await readTorrentFile(file);
    await this.client.add({ file, name: name ?? `${hash}.torrent` });
    return { id: hash, hash, status: 'queued' };
  }

  async generateTorrentLink(link: string): Promise<string> {
    return link;
  }

  /** Torrents stay in qBittorrent, which decides when seeding is done. */
  async removeMagnet(): Promise<void> {}
}
