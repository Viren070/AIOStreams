import type { Dispatcher } from 'undici';
import {
  fileReadHeaders,
  notFound,
  type EngineProgram,
  type FileRead,
} from '../../engine/index.js';
import type { TorrentEngineConfig } from './settings.js';

export interface EngineFile {
  /** Its place in the torrent's file list, which streams open it by. */
  index: number;
  path: string;
  length: number;
}

export interface EngineSwarm {
  connected: number;
  seeds: number;
  downRate: number;
  upRate: number;
  downloaded: number;
  uploaded: number;
  seeding: boolean;
  parked: boolean;
  /** `downloaded` and `uploaded` here count across runs, the swarm's this run. */
  kept: {
    pieces: number;
    written: number;
    completed: boolean;
    downloaded: number;
    uploaded: number;
    seededMs: number;
  } | null;
}

/** `length`, `private` and `files` are null until the metadata arrives. */
export interface EngineTorrent {
  hash: string;
  name: string | null;
  length: number | null;
  private: boolean | null;
  files: EngineFile[] | null;
  swarm: EngineSwarm | null;
}

export interface EngineStatus {
  torrents: number;
  active: number;
  streams: number;
  connected: number;
  downRate: number;
  upRate: number;
  /** Since the program started, removed torrents included. */
  downloaded: number;
  uploaded: number;
  wasted: number;
  cache: EngineCache | null;
}

export interface EngineCache {
  bytes: number;
  budget: number;
  torrents: number;
  /** Bytes read back since the program started. */
  reads: number;
}

export interface Scraped {
  seeders: number | null;
  leechers: number | null;
  /** How it last went when played here. */
  last: string | null;
}

/** A magnet or info hash, with `tracker:` and `dht:` sources. */
export interface TorrentSource {
  source: string;
  sources?: string[];
}

function addPath(waitMs: number, keep?: boolean): string {
  return `/torrent/torrents?wait=${waitMs}${keep ? '&keep=1' : ''}`;
}

export class TorrentEngine {
  constructor(readonly program: EngineProgram) {}

  /**
   * Starts the engine, or starts it again for a changed configuration;
   * `started` says it did, which drops the torrents added before.
   */
  configure(config: TorrentEngineConfig): Promise<{ started: boolean }> {
    return this.program.json('PUT', '/torrent/config', {
      body: JSON.stringify(config),
      type: 'application/json',
    });
  }

  stop(): Promise<void> {
    return this.program.json('DELETE', '/torrent/config');
  }

  /** `keep` keeps all its files too, in the same step. */
  add(
    torrent: TorrentSource,
    waitMs: number,
    opts: { keep?: boolean; signal?: AbortSignal } = {}
  ): Promise<EngineTorrent> {
    return this.program.json('POST', addPath(waitMs, opts.keep), {
      body: JSON.stringify(torrent),
      type: 'application/json',
      signal: opts.signal,
    });
  }

  addFile(
    file: Buffer,
    waitMs: number,
    opts: { keep?: boolean; signal?: AbortSignal } = {}
  ): Promise<EngineTorrent> {
    return this.program.json('POST', addPath(waitMs, opts.keep), {
      body: file,
      type: 'application/x-bittorrent',
      signal: opts.signal,
    });
  }

  /** Bytes on disk: the piece cache, kept torrents' files, and metainfo with records. */
  disk(): Promise<{ cache: number; downloads: number; metadata: number }> {
    return this.program.json('GET', '/torrent/disk');
  }

  async get(hash: string): Promise<EngineTorrent | undefined> {
    return this.program
      .json<EngineTorrent>('GET', `/torrent/torrents/${hash}`)
      .catch(notFound);
  }

  list(): Promise<EngineTorrent[]> {
    return this.program.json('GET', '/torrent/torrents');
  }

  keep(hash: string, files?: number[]): Promise<void> {
    return this.program.json('POST', `/torrent/torrents/${hash}/keep`, {
      body: JSON.stringify({ files }),
      type: 'application/json',
    });
  }

  /** `deleteFiles` also deletes its downloaded files and cached pieces. */
  remove(hash: string, deleteFiles: boolean): Promise<void> {
    return this.program.json(
      'DELETE',
      `/torrent/torrents/${hash}${deleteFiles ? '?files=1' : ''}`
    );
  }

  async metainfo(hash: string): Promise<Buffer | undefined> {
    const res = await this.program.request(
      'GET',
      `/torrent/torrents/${hash}/metainfo`
    );
    if (res.statusCode === 404) {
      await res.body.dump();
      return undefined;
    }
    return Buffer.from(await res.body.arrayBuffer());
  }

  scrape(
    torrents: TorrentSource[],
    withinMs: number
  ): Promise<Record<string, Scraped>> {
    return this.program.json('POST', '/torrent/scrape', {
      body: JSON.stringify({ torrents, within: withinMs }),
      type: 'application/json',
    });
  }

  status(): Promise<EngineStatus> {
    return this.program.json('GET', '/torrent/status');
  }

  static filePath(hash: string, index: number): string {
    return `/torrent/torrents/${hash}/files/${index}`;
  }

  /** The file's bytes for `range`, answered as the program answers it. */
  file(
    hash: string,
    index: number,
    opts: FileRead = {}
  ): Promise<Dispatcher.ResponseData> {
    return this.program.request(
      opts.head ? 'HEAD' : 'GET',
      TorrentEngine.filePath(hash, index),
      { headers: fileReadHeaders(opts), signal: opts.signal }
    );
  }
}
