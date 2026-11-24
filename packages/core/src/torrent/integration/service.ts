import path from 'node:path';
import { appConfig, createLogger, makeRequest } from '../../utils/index.js';
import {
  TorrentLibraryRepository,
  type TorrentLibraryEntry,
} from '../../db/index.js';
import {
  DebridError,
  type DebridDownload,
  type DebridFile,
  type PlaybackInfo,
} from '../../debrid/base.js';
import {
  parseFileNames,
  selectableFileNames,
  selectFileInTorrentOrNZB,
  type Torrent,
} from '../../debrid/utils.js';
import { onTorrentEngineStart, torrentEngine } from '../engine/host.js';
import type { EngineTorrent, TorrentEngine } from '../engine/client.js';
import { encodeTorrentStreamToken } from './tokens.js';
import { trackerCounts } from './seeders.js';
import { removeLibraryTorrent } from './library.js';

const logger = createLogger('torrent');

/** How long a resolve waits for a torrent's metadata from its swarm. */
const METADATA_WAIT = 20_000;
const TORRENT_FILE_TIMEOUT = 15_000;
/** How a torrent last went that says it won't play. */
const FAILED = new Set(['noPeers', 'noMetadata', 'unavailable']);

type TorrentPlaybackInfo = PlaybackInfo & { type: 'torrent' };

/** Kept torrents carry on downloading and seeding each time the program starts. */
onTorrentEngineStart((engine) => {
  void TorrentLibraryRepository.kept()
    .then(async (entries) => {
      for (const entry of entries) {
        if (entry.torrentFile) {
          await engine.addFile(Buffer.from(entry.torrentFile, 'base64'), 0);
        } else {
          await engine.add({ source: entry.hash, sources: entry.sources }, 0);
        }
        await engine.keep(entry.hash);
      }
    })
    .catch((err) => logger.warn({ err }, 'failed to add back kept torrents'));
});

function failure(
  message: string,
  statusCode: number,
  code: DebridError['code']
): DebridError {
  return new DebridError(message, {
    statusCode,
    statusText: message,
    code,
    headers: {},
    body: null,
    type: 'api_error',
  });
}

async function engineOrFail(): Promise<TorrentEngine> {
  const engine = await torrentEngine();
  if (!engine) {
    throw failure(
      'the torrent engine is not running',
      503,
      'SERVICE_UNAVAILABLE'
    );
  }
  return engine;
}

function files(entry: TorrentLibraryEntry): DebridFile[] {
  return entry.files.map((f) => ({
    index: f.index,
    name: path.posix.basename(f.path),
    path: f.path,
    size: f.size,
  }));
}

function toDownload(
  entry: TorrentLibraryEntry,
  status: DebridDownload['status']
): DebridDownload {
  return {
    id: entry.hash,
    hash: entry.hash,
    name: entry.name,
    size: entry.size,
    private: entry.private,
    addedAt: new Date(entry.addedAt).toISOString(),
    status,
    library: true,
    files: files(entry),
  };
}

/** The torrent half of the AIOStreams service: torrents streamed from their swarms. */
export class NativeTorrents {
  constructor(private readonly owner?: string) {}

  /**
   * Torrents in the library are cached; the rest are when their trackers report
   * enough seeders, and failed when they recently found nothing to play here.
   */
  async check(hashes: string[]): Promise<DebridDownload[]> {
    const wanted = hashes.map((h) => h.toLowerCase());
    const library = await TorrentLibraryRepository.getMany(wanted).catch(
      (err) => {
        logger.warn({ err }, 'failed to read the torrent library');
        return new Map<string, TorrentLibraryEntry>();
      }
    );
    const counts = await trackerCounts(
      wanted.filter((h) => !library.has(h)).map((source) => ({ source }))
    );
    const threshold = appConfig.torrent.seederThreshold;
    return wanted.map((hash) => {
      const entry = library.get(hash);
      if (entry) return toDownload(entry, 'cached');
      const found = counts.get(hash);
      const status = FAILED.has(found?.last ?? '')
        ? 'failed'
        : (found?.seeders ?? -1) >= threshold
          ? 'cached'
          : 'unknown';
      return { id: hash, hash, status };
    });
  }

  async resolve(
    info: TorrentPlaybackInfo,
    filename: string,
    signal?: AbortSignal
  ): Promise<string> {
    const hash = (info.serviceItemId ?? info.hash).toLowerCase();
    const entry =
      (await TorrentLibraryRepository.get(hash)) ??
      (await this.#fetch({ ...info, hash }, signal));
    void TorrentLibraryRepository.touch(hash).catch(() => {});
    const file = await this.#choose(entry, info, filename);
    const token = encodeTorrentStreamToken({
      hash,
      fileIndex: file.index!,
      filename: file.name ?? filename,
      sources: entry.sources.length ? entry.sources : undefined,
      owner: this.owner,
    });
    logger.debug(
      { hash, file: file.path ?? file.name, index: file.index },
      'minted torrent stream url'
    );
    return `${appConfig.bootstrap.baseUrl}/api/v1/torrent/stream/${token}`;
  }

  /** Adds a magnet or info hash, waiting for its file list. */
  async add(magnet: string): Promise<DebridDownload> {
    const engine = await engineOrFail();
    const torrent = await engine.add({ source: magnet }, METADATA_WAIT);
    return toDownload(
      await this.#save(engine, torrent, [], undefined),
      'cached'
    );
  }

  /** Adds the `.torrent` at `url`, waiting for its file list. */
  async addFile(url: string): Promise<DebridDownload> {
    const engine = await engineOrFail();
    const file = await downloadTorrentFile(url);
    const torrent = await engine.addFile(file, METADATA_WAIT);
    return toDownload(await this.#save(engine, torrent, [], file), 'cached');
  }

  async list(): Promise<DebridDownload[]> {
    const entries = await TorrentLibraryRepository.list();
    return entries.map((e) => toDownload(e, 'downloaded'));
  }

  async get(id: string): Promise<DebridDownload> {
    const entry = await TorrentLibraryRepository.get(id.toLowerCase());
    if (!entry) {
      throw failure('torrent not found in library', 404, 'NOT_FOUND');
    }
    return toDownload(entry, 'downloaded');
  }

  remove(id: string): Promise<void> {
    return removeLibraryTorrent(id);
  }

  async #fetch(
    info: TorrentPlaybackInfo,
    signal?: AbortSignal
  ): Promise<TorrentLibraryEntry> {
    const engine = await engineOrFail();
    if (info.private && !appConfig.torrent.privateTorrents) {
      throw failure('private torrents are off', 403, 'FORBIDDEN');
    }
    const file =
      info.private && info.downloadUrl
        ? await downloadTorrentFile(info.downloadUrl, signal)
        : undefined;
    const torrent = file
      ? await engine.addFile(file, METADATA_WAIT, signal)
      : await engine.add(
          { source: info.hash, sources: info.sources },
          METADATA_WAIT,
          signal
        );
    return this.#save(engine, torrent, info.sources, file);
  }

  /** Private torrents are kept, so they download whole and seed to the goals. */
  async #save(
    engine: TorrentEngine,
    torrent: EngineTorrent,
    sources: string[],
    file: Buffer | undefined
  ): Promise<TorrentLibraryEntry> {
    if (!torrent.files) {
      throw failure(
        "no peers sent the torrent's details in time",
        404,
        'DOWNLOAD_FAILED'
      );
    }
    const isPrivate = torrent.private === true;
    if (isPrivate && !appConfig.torrent.privateTorrents) {
      await engine.remove(torrent.hash, false).catch(() => {});
      throw failure('private torrents are off', 403, 'FORBIDDEN');
    }
    const entry: TorrentLibraryEntry = {
      hash: torrent.hash,
      name: torrent.name ?? torrent.hash,
      size: torrent.length ?? 0,
      files: torrent.files.map((f) => ({
        index: f.index,
        path: f.path,
        size: f.length,
      })),
      sources,
      private: isPrivate,
      kept: isPrivate,
      torrentFile: isPrivate ? file?.toString('base64') : undefined,
      owner: this.owner,
      addedAt: Date.now(),
      lastUsedAt: Date.now(),
    };
    await TorrentLibraryRepository.save(entry);
    if (entry.kept) await engine.keep(entry.hash);
    return entry;
  }

  async #choose(
    entry: TorrentLibraryEntry,
    info: TorrentPlaybackInfo,
    filename: string
  ): Promise<DebridFile> {
    const list = files(entry);
    const named =
      info.fileIndex !== undefined &&
      list.find((f) => f.index === info.fileIndex);
    if (named) return named;
    const torrent: Torrent = {
      type: 'torrent',
      title: entry.name,
      hash: entry.hash,
      size: entry.size,
      sources: entry.sources,
      private: entry.private,
    };
    const file = await selectFileInTorrentOrNZB(
      torrent,
      toDownload(entry, 'downloaded'),
      await parseFileNames(selectableFileNames(entry.name, list)),
      info.metadata,
      { chosenFilename: info.filename ?? filename, chosenIndex: info.index }
    );
    if (!file || file.index === undefined || file.index < 0) {
      throw failure('no matching file in the torrent', 400, 'NO_MATCHING_FILE');
    }
    return file;
  }
}

async function downloadTorrentFile(
  url: string,
  signal?: AbortSignal
): Promise<Buffer> {
  const res = await makeRequest(url, {
    timeout: TORRENT_FILE_TIMEOUT,
    signal,
    context: 'torrent_grabs',
  });
  if (!res.ok) {
    throw failure(
      `the .torrent download answered ${res.status}`,
      502,
      'BAD_GATEWAY'
    );
  }
  return Buffer.from(await res.arrayBuffer());
}
