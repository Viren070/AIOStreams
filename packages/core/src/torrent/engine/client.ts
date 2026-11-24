import type { ChildProcess } from 'node:child_process';
import { Pool, type Dispatcher } from 'undici';

/** How long the program gets to close its stores before it is killed. */
const STOP_TIMEOUT = 10_000;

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

export class TorrentEngineError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'TorrentEngineError';
  }
}

/** The running `engine serve` program; its API is in the engine repo's README. */
export class TorrentEngine {
  readonly #pool: Pool;

  constructor(
    readonly child: ChildProcess,
    address: string,
    private readonly token: string
  ) {
    this.#pool = new Pool(`http://${address}`, { keepAliveTimeout: 30_000 });
  }

  add(
    torrent: TorrentSource,
    waitMs: number,
    signal?: AbortSignal
  ): Promise<EngineTorrent> {
    return this.#json('POST', `/torrents?wait=${waitMs}`, {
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
    return this.#json('POST', `/torrents?wait=${waitMs}`, {
      body: file,
      type: 'application/x-bittorrent',
      signal,
    });
  }

  async get(hash: string): Promise<EngineTorrent | undefined> {
    return this.#json<EngineTorrent>('GET', `/torrents/${hash}`).catch(
      notFound
    );
  }

  list(): Promise<EngineTorrent[]> {
    return this.#json('GET', '/torrents');
  }

  keep(hash: string, files?: number[]): Promise<void> {
    return this.#json('POST', `/torrents/${hash}/keep`, {
      body: JSON.stringify({ files }),
      type: 'application/json',
    });
  }

  /** `deleteFiles` also deletes its downloaded files and cached pieces. */
  remove(hash: string, deleteFiles: boolean): Promise<void> {
    return this.#json(
      'DELETE',
      `/torrents/${hash}${deleteFiles ? '?files=1' : ''}`
    );
  }

  async metainfo(hash: string): Promise<Buffer | undefined> {
    const res = await this.#request('GET', `/torrents/${hash}/metainfo`);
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
    return this.#json('POST', '/scrape', {
      body: JSON.stringify({ torrents, within: withinMs }),
      type: 'application/json',
    });
  }

  status(): Promise<EngineStatus> {
    return this.#json('GET', '/status');
  }

  /** The file's bytes for `range`, answered as the program answers it. */
  file(
    hash: string,
    index: number,
    range: string | undefined,
    head: boolean,
    signal: AbortSignal
  ): Promise<Dispatcher.ResponseData> {
    return this.#pool.request({
      path: `/torrents/${hash}/files/${index}`,
      method: head ? 'HEAD' : 'GET',
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(range ? { range } : {}),
      },
      signal,
    });
  }

  /** Its stdin closing is how the program knows to stop. */
  stop(): Promise<void> {
    void this.#pool.close();
    if (this.child.exitCode !== null) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.child.kill();
        resolve();
      }, STOP_TIMEOUT);
      this.child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      this.child.stdin?.end();
    });
  }

  #request(
    method: Dispatcher.HttpMethod,
    path: string,
    opts: { body?: string | Buffer; type?: string; signal?: AbortSignal } = {}
  ): Promise<Dispatcher.ResponseData> {
    return this.#pool.request({
      path,
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(opts.type ? { 'content-type': opts.type } : {}),
      },
      body: opts.body,
      signal: opts.signal,
    });
  }

  async #json<T>(
    method: Dispatcher.HttpMethod,
    path: string,
    opts?: { body?: string | Buffer; type?: string; signal?: AbortSignal }
  ): Promise<T> {
    const res = await this.#request(method, path, opts);
    const data = (await res.body.json().catch(() => null)) as T & {
      error?: string;
    };
    if (res.statusCode >= 400) {
      throw new TorrentEngineError(
        res.statusCode,
        data?.error ?? `the torrent engine answered ${res.statusCode}`
      );
    }
    return data;
  }
}

function notFound(err: unknown): undefined {
  if (err instanceof TorrentEngineError && err.status === 404) return undefined;
  throw err;
}
