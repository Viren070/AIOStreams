import type { Dispatcher } from 'undici';
import {
  fileReadHeaders,
  notFound,
  type EngineProgram,
  type FileRead,
} from '../../engine/index.js';

export interface EngineInnerFile {
  path: string;
  size: number;
  category: string;
  format: string | null;
  streamable: boolean;
  reason: string | null;
  /** What opens it, when it can be streamed. */
  selector: string | null;
}

export interface EnginePostedFile {
  /** Its place in the NZB. */
  index: number;
  name: string | null;
  size: number;
  /** The size is the file's own rather than the NZB's estimate. */
  exact: boolean;
  category: string;
  format: string | null;
  streamable: boolean;
  error: string | null;
  selector: string | null;
  inner: EngineInnerFile[];
}

export type DamageVerdict = 'clean' | 'degraded' | 'failed';

export interface EngineDamage {
  verdict: DamageVerdict | null;
  why: string | null;
  /** Runs of articles gone on every provider: posted file, first article, count. */
  holes: [number, number, number][];
  lost: number;
  /** Selectors of files damaged past what padding covers. */
  unplayable: string[];
  /** Runs of all-zero articles, as a post of a torrent's missing pieces holds. */
  suspect: boolean;
  zeroed: number;
  checking: boolean;
  /** The running check's articles checked so far; only in a release's description. */
  progress?: { sampled: number; total: number } | null;
  checked: {
    sampled: number;
    total: number;
    missing: number;
    complete: boolean;
    fallback: boolean;
  } | null;
  /** The last repair from the release's PAR2 set, or the one waiting or running. */
  repair?: EngineRepair | null;
}

export interface EngineRepair {
  stage: 'checking' | 'recovery' | 'reading' | 'rebuilding';
  /** Bytes read of `total` while reading. */
  done: number;
  total: number;
  /** Waiting or running. */
  running: boolean;
  queued: boolean;
  rebuilt: number | null;
  tookMs: number | null;
  error: string | null;
}

export interface NzbIdentity {
  /** The content hash a release is known by. */
  hash: string;
  /** `<head><meta type>` values. */
  meta: Record<string, string>;
  files: number;
  /** The first file's name, from its subject. */
  name: string | null;
  /** The earliest file date, epoch seconds. */
  posted: number | null;
}

export interface EngineRelease {
  hash: string;
  importMs: number;
  /** Kept from before rather than imported now. */
  kept: boolean;
  streamable: boolean;
  /** Articles asked for and how many were gone, when nearly all were. */
  dead: [number, number] | null;
  /** Why the providers couldn't be asked. */
  unavailable: string | null;
  damage: EngineDamage | null;
  files: EnginePostedFile[];
}

export interface EngineProvider {
  id: string;
  name?: string;
  host: string;
  port: number;
  tls: boolean;
  tlsSkipVerify: boolean;
  user?: string;
  pass?: string;
  connections: number;
  priority: number;
  backup: boolean;
  pipeline: number;
}

export interface UsenetEngineConfig {
  providers: EngineProvider[];
  memory?: number;
  disk?: number;
  prefetchSegments?: number;
  /** Article downloads in flight across providers; zero for no cap beyond connections. */
  maxDownloads?: number;
  /** The share of contended turns playback gets over other work. */
  streamingPriority?: number;
  /** Seconds, as are the other times; zero for no limit. */
  articleTimeout?: number;
  stallTimeout?: number;
  dialTimeout?: number;
  idleTimeout?: number;
  /** Failures in a row that rest a provider, and for how long. */
  breakerThreshold?: number;
  breakerCooldown?: number;
  /** Seconds; zero for never. */
  streamIdleTimeout?: number;
  matroskaHoleFill?: boolean;
  discs?: 'titles' | 'posted';
  /** Rebuild what checks and playback find lost from the release's PAR2 set. */
  repair?: boolean;
  verifyMode?: 'census' | 'sample' | 'none';
  verifySamples?: number;
  verifyBudgetMs?: number;
  censusShadowConcurrency?: number;
  /** Seconds; zero for no limit. */
  censusMaxLifetime?: number;
}

export interface EngineProviderStatus {
  id: string;
  state: 'online' | 'connecting' | 'offline' | 'auth_failed';
  /** Connections open or opening, and those signed in. */
  open: number;
  ready: number;
  /** Connections it may have now; less than configured once the server said it was full. */
  allowed: number;
  /** Commands on its connections. */
  busy: number;
  queued: number;
  tripped: boolean;
  /** Bytes a second one transfer gets. */
  rate: number;
  lastDialError: string | null;
  dialFailedMsAgo?: number | null;
  signedInMsAgo?: number | null;
  articles: number;
  bytes: number;
  missing: number;
  undecodable: number;
  errors: number;
  zeroed: number;
  /** Time with commands on the wire, however many at once. */
  busyMs: number;
  /** Time articles took, from command to last byte. */
  fetchMs: number;
  ttfbMs: number;
  ttfbSamples: number;
}

export interface UsenetEngineStats {
  memory: { held: number; budget: number };
  cache: {
    memoryHits: number;
    diskHits: number;
    misses: number;
    diskBytes: number;
    diskArticles: number;
  };
  releases: number;
  streams: number;
  /** Counters since the engine started. */
  providers: EngineProviderStatus[];
}

export type ProviderTestAnswer =
  { ok: true; latencyMs: number } | { ok: false; code: string; error: string };

export type SpeedTestAnswer =
  | {
      ok: true;
      bytesPerSec: number;
      bytes: number;
      durationMs: number;
      segments: number;
      counters: Pick<
        EngineProviderStatus,
        | 'articles'
        | 'bytes'
        | 'missing'
        | 'undecodable'
        | 'errors'
        | 'busyMs'
        | 'fetchMs'
        | 'ttfbMs'
        | 'ttfbSamples'
      > | null;
    }
  | { ok: false; code: string; error: string };

/** The program's usenet engine. */
export class UsenetEngine {
  constructor(readonly program: EngineProgram) {}

  configure(config: UsenetEngineConfig): Promise<void> {
    return this.program.json('PUT', '/usenet/config', {
      body: JSON.stringify(config),
      type: 'application/json',
    });
  }

  stop(): Promise<void> {
    return this.program.json('DELETE', '/usenet/config');
  }

  /** Parses an NZB without importing it; `keep` keeps it for a later import. */
  identify(
    nzb: Buffer,
    opts: { keep?: boolean; signal?: AbortSignal } = {}
  ): Promise<NzbIdentity> {
    return this.program.json(
      'POST',
      `/usenet/identify${opts.keep ? '?keep=1' : ''}`,
      { body: nzb, type: 'application/x-nzb', signal: opts.signal }
    );
  }

  /** Imports an NZB, or gives the release already imported with that password. */
  add(
    nzb: Buffer,
    password?: string,
    signal?: AbortSignal
  ): Promise<EngineRelease> {
    const query = password ? `?password=${encodeURIComponent(password)}` : '';
    return this.program.json('POST', `/usenet/releases${query}`, {
      body: nzb,
      type: 'application/x-nzb',
      signal,
    });
  }

  get(hash: string): Promise<EngineRelease | undefined> {
    return this.program
      .json<EngineRelease>('GET', `/usenet/releases/${hash}`)
      .catch(notFound);
  }

  remove(hash: string): Promise<void> {
    return this.program.json('DELETE', `/usenet/releases/${hash}`);
  }

  /** Bytes on disk: the article cache, kept NZBs with their records, and rebuilt articles. */
  disk(): Promise<{ cache: number; nzbs: number; rebuilt: number }> {
    return this.program.json('GET', '/usenet/disk');
  }

  async keptNzb(hash: string): Promise<Buffer | undefined> {
    const res = await this.program.request(
      'GET',
      `/usenet/releases/${hash}/nzb`
    );
    if (res.statusCode !== 200) {
      await res.body.dump();
      return undefined;
    }
    return Buffer.from(await res.body.arrayBuffer());
  }

  /** Checks the release's articles again, all or `samples` of them. */
  check(hash: string, samples?: number): Promise<void> {
    const query = samples ? `?samples=${samples}` : '';
    return this.program.json('POST', `/usenet/releases/${hash}/check${query}`);
  }

  /** Fetches the article a first read of the file waits on. */
  warm(hash: string, selector: string): Promise<void> {
    return this.program.json('POST', `${filePath(hash, selector)}/warm`);
  }

  stats(): Promise<UsenetEngineStats> {
    return this.program.json('GET', '/usenet/stats');
  }

  /** Signs in to a provider, saved or not, and times an answer. */
  testProvider(provider: EngineProvider): Promise<ProviderTestAnswer> {
    return this.program.json('POST', '/usenet/providers/test', {
      body: JSON.stringify(provider),
      type: 'application/json',
    });
  }

  /** Fetches the NZB's data articles from a provider alone, as fast as it sends. */
  speedTest(
    provider: EngineProvider,
    nzb: string,
    signal?: AbortSignal
  ): Promise<SpeedTestAnswer> {
    return this.program.json('POST', '/usenet/providers/speedtest', {
      body: JSON.stringify({ provider, nzb }),
      type: 'application/json',
      signal,
    });
  }

  /** The file's bytes for `range`, answered as the program answers it. */
  file(
    hash: string,
    selector: string,
    opts: FileRead = {}
  ): Promise<Dispatcher.ResponseData> {
    return this.program.request(
      opts.head ? 'HEAD' : 'GET',
      filePath(hash, selector),
      { headers: fileReadHeaders(opts), signal: opts.signal }
    );
  }
}

/** The program's path for a file's bytes: a posted file's index, or an inner path. */
export function filePath(hash: string, selector: string): string {
  return `/usenet/releases/${hash}/files/${encodeURIComponent(selector)}`;
}
