import type { Dispatcher } from 'undici';
import { notFound, type EngineProgram } from '../../engine/index.js';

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

export class TorrentEngine {
  constructor(readonly program: EngineProgram) {}

  add(
    torrent: TorrentSource,
    waitMs: number,
    signal?: AbortSignal
  ): Promise<EngineTorrent> {
    return this.program.json('POST', `/torrents?wait=${waitMs}`, {
      body: JSON.stringify(torrent),
      type: 'application/json',
      signal,
    });
  }

  addFile(
    file: Buffer,
    waitMs: number,
    signal?: AbortSignal
  ): Promise<EngineTorrent> {
    return this.program.json('POST', `/torrents?wait=${waitMs}`, {
      body: file,
      type: 'application/x-bittorrent',
      signal,
    });
  }

  async get(hash: string): Promise<EngineTorrent | undefined> {
    return this.program
      .json<EngineTorrent>('GET', `/torrents/${hash}`)
      .catch(notFound);
  }

  list(): Promise<EngineTorrent[]> {
    return this.program.json('GET', '/torrents');
  }

  keep(hash: string, files?: number[]): Promise<void> {
    return this.program.json('POST', `/torrents/${hash}/keep`, {
      body: JSON.stringify({ files }),
      type: 'application/json',
    });
  }

  /** `deleteFiles` also deletes its downloaded files and cached pieces. */
  remove(hash: string, deleteFiles: boolean): Promise<void> {
    return this.program.json(
      'DELETE',
      `/torrents/${hash}${deleteFiles ? '?files=1' : ''}`
    );
  }

  async metainfo(hash: string): Promise<Buffer | undefined> {
    const res = await this.program.request('GET', `/torrents/${hash}/metainfo`);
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
    return this.program.json('POST', '/scrape', {
      body: JSON.stringify({ torrents, within: withinMs }),
      type: 'application/json',
    });
  }

  status(): Promise<EngineStatus> {
    return this.program.json('GET', '/status');
  }

  /** The file's bytes for `range`, answered as the program answers it. */
  file(
    hash: string,
    index: number,
    range: string | undefined,
    head: boolean,
    signal?: AbortSignal
  ): Promise<Dispatcher.ResponseData> {
    return this.program.request(
      head ? 'HEAD' : 'GET',
      `/torrents/${hash}/files/${index}`,
      { headers: range ? { range } : undefined, signal }
    );
  }
}
