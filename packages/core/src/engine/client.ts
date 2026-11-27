import type { ChildProcess } from 'node:child_process';
import type { Socket } from 'node:net';
import { Pool, type Dispatcher } from 'undici';

/** How long the program gets to close its stores before it is killed. */
const STOP_TIMEOUT = 10_000;
/** Response bytes buffered ahead; larger chunks cost Node less per byte relayed. */
const BODY_BUFFER = 1 << 20;

export class EngineError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

export interface EngineRequest {
  body?: string | Buffer;
  type?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface FileRead {
  range?: string;
  head?: boolean;
  /** Fetches only what it reads, behind every player. */
  background?: boolean;
  signal?: AbortSignal;
}

export function fileReadHeaders(read: FileRead): Record<string, string> {
  return {
    ...(read.range && { range: read.range }),
    // RFC 9218's background urgency.
    ...(read.background && { priority: 'u=7' }),
  };
}

/** A player's request, read from the socket handed over with it. */
export interface HandedStream {
  /** Given back in what the program reports about the stream. */
  id: string;
  /** The program's path that answers it. */
  path: string;
  method: string;
  headers: [string, string][];
  /** Headers the response carries. */
  extra: [string, string][];
}

/** The running `aiostreams-engine serve` program; its API is in the engine repo's README. */
export class EngineProgram {
  readonly #pool: Pool;

  constructor(
    readonly child: ChildProcess,
    address: string,
    private readonly token: string
  ) {
    this.#pool = new Pool(`http://${address}`, { keepAliveTimeout: 30_000 });
  }

  request(
    method: Dispatcher.HttpMethod,
    path: string,
    opts: EngineRequest = {}
  ): Promise<Dispatcher.ResponseData> {
    return this.#pool.request({
      path,
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(opts.type ? { 'content-type': opts.type } : {}),
        ...opts.headers,
      },
      body: opts.body,
      signal: opts.signal,
      highWaterMark: BODY_BUFFER,
    });
  }

  async json<T>(
    method: Dispatcher.HttpMethod,
    path: string,
    opts?: EngineRequest
  ): Promise<T> {
    const res = await this.request(method, path, opts);
    const data = (await res.body.json().catch(() => null)) as T & {
      error?: string;
    };
    if (res.statusCode >= 400) {
      throw new EngineError(
        res.statusCode,
        data?.error ?? `the engine answered ${res.statusCode}`
      );
    }
    return data;
  }

  /** Gives the program the player's socket; `sent` hears whether it went. */
  handOff(
    socket: Socket,
    stream: HandedStream,
    sent: (err: Error | null) => void
  ): void {
    this.child.send({ type: 'stream', ...stream }, socket, {}, sent);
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
      if (this.child.connected) this.child.disconnect();
      this.child.stdin?.end();
    });
  }
}

export function notFound(err: unknown): undefined {
  if (err instanceof EngineError && err.status === 404) return undefined;
  throw err;
}
