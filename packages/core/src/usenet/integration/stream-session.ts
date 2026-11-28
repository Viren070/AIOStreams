import { Readable } from 'node:stream';
import type { Socket } from 'node:net';
import { createHash } from 'node:crypto';
import type { Dispatcher } from 'undici';
import { createLogger } from '../../logging/logger.js';
import { contentDisposition } from '../../utils/disposition.js';
import { DebridError } from '../../debrid/base.js';
import { UsenetLibraryRepository } from '../../db/index.js';
import { handOff, stopHanded } from '../../engine/index.js';
import { noteLibraryUse } from '../../engine/use.js';
import {
  filePath,
  onReleaseStanding,
  usenetEngine,
  usenetEngineConfig,
  type UsenetEngine,
} from '../engine/index.js';
import { type UsenetStreamToken, decodeUsenetStreamToken } from './tokens.js';
import {
  classifyAvailability,
  classifyNoStreamable,
  noEngine,
  toDebridError,
} from './errors.js';
import { noteCheck } from './standing.js';
import { condemnArrDownload } from './arr-bridge.js';
import { markReleaseDeadForCode } from '../../release-blocklist/feedback.js';
import { nzbContentKey } from '../../release-blocklist/keys.js';
import {
  streamRegistry,
  usenetTargetKey,
  type StreamHandle,
} from '../../stream-sessions/index.js';
import {
  fetchNzb,
  identifyNzb,
  canonicaliseNzbHash,
  selectLibraryFile,
} from './library.js';
import { extractNzbPassword } from './naming.js';
import {
  indexerLabelFor,
  recordGrabOutcome,
  grabHttpStatus,
  grabErrorMessage,
} from './grab-metrics.js';
import {
  noteStreamActivity,
  noteStreamOpen,
  pruneStreamActivity,
} from './damage-policy.js';

const logger = createLogger('usenet/stream');

export interface OpenedUsenetStream {
  /** Readable producing the requested byte range. */
  stream: Readable;
  /** Total decoded size of the file in bytes. */
  size: number;
  /** Inclusive start of the served range. */
  start: number;
  /** Exclusive end of the served range. */
  end: number;
  /** Best-effort filename for Content-Disposition. */
  filename: string;
  /** Strong validator for the resolved file */
  etag: string;
  /** Stable Last-Modified companion to {@link etag}. */
  lastModified: Date;
}

/**
 * Fallback `Last-Modified`
 */
const USENET_LAST_MODIFIED = new Date('2024-01-01T00:00:00Z');

/** Strong, stable ETag for a resolved stream at a known size. */
export function usenetStreamEtag(
  token: UsenetStreamToken,
  size: number
): string {
  const digest = createHash('sha1')
    .update(
      `${token.hash}:${token.fileIndex ?? 'auto'}:${token.innerPath ?? ''}`
    )
    .digest('hex')
    .slice(0, 20);
  return `"u-${digest}-${size.toString(16)}"`;
}

/**
 * Serve-path guard for a release the engine just found unplayable, so a
 * player retrying the same URL doesn't import and fail it again at once.
 */
const failingReleases = new Map<string, number>();
const FAILING_STREAM_TTL_MS = 30_000;

/** The canonical content hash for a token's hash, once its NZB showed it. */
const canonicalHashes = new Map<string, string>();
/** Single-flight adds of a release the engine doesn't know. */
const adding = new Map<string, Promise<string>>();

onReleaseStanding((hash, damage) => {
  // A rebuild may still make it whole, and one that did lifts the guard.
  if (damage.verdict === 'failed' && !damage.repair?.running) {
    failingReleases.set(hash, Date.now() + FAILING_STREAM_TTL_MS);
  } else if (damage.verdict === 'clean' || damage.verdict === 'degraded') {
    failingReleases.delete(hash);
  }
});

const pruneTimer = setInterval(() => {
  const now = Date.now();
  for (const [hash, until] of failingReleases) {
    if (until <= now) failingReleases.delete(hash);
  }
  pruneStreamActivity(now);
}, 30_000);
pruneTimer.unref?.();

function isFailing(hash: string): boolean {
  const until = failingReleases.get(hash);
  if (until === undefined) return false;
  if (until > Date.now()) return true;
  failingReleases.delete(hash);
  return false;
}

function serviceError(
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

/**
 * Gives the engine a release it has never seen, from the token's NZB, as a
 * library entry made before the engine existed needs on its first open.
 * Resolves to the release's content hash.
 */
export function addToEngine(
  engine: UsenetEngine,
  decoded: Pick<
    UsenetStreamToken,
    'hash' | 'nzb' | 'filename' | 'indexer' | 'releaseKey'
  >
): Promise<string> {
  const pending = adding.get(decoded.hash);
  if (pending) return pending;
  const add = (async () => {
    let xml: Buffer;
    try {
      xml = await fetchNzb(decoded.nzb);
    } catch (err) {
      recordGrabOutcome({
        indexer: indexerLabelFor(decoded.indexer, decoded.nzb),
        outcome: 'failed',
        errorCode: 'nzb_fetch_failed',
        httpStatus: grabHttpStatus(err),
        errorMessage: grabErrorMessage(err),
      });
      throw err;
    }
    const parsed = await identifyNzb(
      xml,
      indexerLabelFor(decoded.indexer, decoded.nzb)
    );
    // Tokens minted before the content-hash rekey carry a search-time hash.
    const hash = await canonicaliseNzbHash(
      decoded.hash,
      parsed.hash,
      decoded.nzb
    );
    const entry = await UsenetLibraryRepository.get(hash).catch(
      () => undefined
    );
    const password =
      entry?.password ?? extractNzbPassword(parsed.meta, decoded.filename);
    const release = await engine.add(xml, password);
    noteCheck(hash, release.damage);
    if (release.unavailable) {
      throw serviceError(
        `Providers unavailable: ${release.unavailable}`,
        503,
        'SERVICE_UNAVAILABLE'
      );
    }
    if (!release.streamable) {
      const { reason, code } =
        classifyAvailability(release) ?? classifyNoStreamable(release);
      await UsenetLibraryRepository.markFailed(
        hash,
        reason,
        entry?.name ?? decoded.filename,
        code
      ).catch(() => {});
      markReleaseDeadForCode(code, decoded.releaseKey, nzbContentKey(hash));
      condemnArrDownload(hash, 'failed');
      throw serviceError(reason, 404, 'NOT_FOUND');
    }
    canonicalHashes.set(decoded.hash, hash);
    return hash;
  })().finally(() => adding.delete(decoded.hash));
  adding.set(decoded.hash, add);
  return add;
}

/** The engine's selector for the token's file: an inner path or a posted file's index. */
async function selectorFor(
  decoded: UsenetStreamToken,
  hash: string
): Promise<string> {
  if (decoded.innerPath) return decoded.innerPath;
  if (decoded.fileIndex !== undefined) return String(decoded.fileIndex);
  const entry = await UsenetLibraryRepository.get(hash).catch(() => undefined);
  const file = entry && selectLibraryFile(entry);
  if (!file)
    throw serviceError('no file to play in this release', 404, 'NOT_FOUND');
  return file.path ?? String(file.index);
}

/** The engine's answer for the token's file, importing the release when it must. */
async function request(
  engine: UsenetEngine,
  decoded: UsenetStreamToken,
  range: string | undefined,
  head: boolean,
  signal?: AbortSignal
): Promise<{ res: Dispatcher.ResponseData; hash: string; selector: string }> {
  let hash = canonicalHashes.get(decoded.hash) ?? decoded.hash;
  let selector = await selectorFor(decoded, hash);
  let res = await engine.file(hash, selector, { range, head, signal });
  // Asked after, as a HEAD answer has no body to say the release isn't added.
  if (res.statusCode === 404 && !(await engine.get(hash))) {
    await res.body.dump();
    hash = await addToEngine(engine, decoded);
    selector = await selectorFor(decoded, hash);
    res = await engine.file(hash, selector, { range, head, signal });
  }
  return { res, hash, selector };
}

async function failure(res: Dispatcher.ResponseData): Promise<DebridError> {
  const data = (await res.body.json().catch(() => ({}))) as { error?: string };
  const message = data.error ?? `the usenet engine answered ${res.statusCode}`;
  if (res.statusCode === 404) return serviceError(message, 404, 'NOT_FOUND');
  if (res.statusCode === 503) {
    return serviceError(message, 503, 'SERVICE_UNAVAILABLE');
  }
  if (res.statusCode === 504) return serviceError(message, 504, 'TIMEOUT');
  return serviceError(message, 502, 'BAD_GATEWAY');
}

function rangeHeader(
  start: number | undefined,
  end: number | undefined,
  suffixLength: number | undefined
): string | undefined {
  if (suffixLength !== undefined) return `bytes=-${suffixLength}`;
  if (start === undefined && end === undefined) return undefined;
  return `bytes=${start ?? 0}-${end !== undefined ? end - 1 : ''}`;
}

/** Where the response's bytes sit in the file. */
function placed(res: Dispatcher.ResponseData): {
  size: number;
  start: number;
  end: number;
} {
  const part = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
    String(res.headers['content-range'])
  );
  if (part) {
    return {
      start: Number(part[1]),
      end: Number(part[2]) + 1,
      size: Number(part[3]),
    };
  }
  const unsatisfied = /^bytes \*\/(\d+)$/.exec(
    String(res.headers['content-range'])
  );
  if (unsatisfied) {
    const size = Number(unsatisfied[1]);
    return { size, start: size, end: size };
  }
  const length = Number(res.headers['content-length'] ?? 0);
  return { size: length, start: 0, end: length };
}

async function lastModifiedOf(hash: string): Promise<Date> {
  const entry = await UsenetLibraryRepository.get(hash).catch(() => undefined);
  return entry?.addedAt ? new Date(entry.addedAt) : USENET_LAST_MODIFIED;
}

/** Warms the file a resolve picked, as a season pack's episode isn't the one an import warms. */
export function warmUsenetStreamTarget(target: {
  hash: string;
  fileIndex?: number;
  innerPath?: string;
}): void {
  void (async () => {
    const engine = await usenetEngine();
    const selector =
      target.innerPath ??
      (target.fileIndex !== undefined ? String(target.fileIndex) : undefined);
    if (engine && selector) await engine.warm(target.hash, selector);
  })().catch(() => undefined);
}

/**
 * A resolved file as byte ranges, for readers other than a player. Reads go
 * through the engine's stream of the file, so they share its cache.
 */
export async function openUsenetFile(decoded: UsenetStreamToken): Promise<{
  size: number;
  open(start: number, end: number, signal: AbortSignal): Promise<Readable>;
}> {
  const engine = await usenetEngine();
  if (!engine) throw noEngine();
  const { res, hash, selector } = await request(
    engine,
    decoded,
    undefined,
    true
  );
  if (res.statusCode >= 400) throw await failure(res);
  await res.body.dump();
  const size = Number(res.headers['content-length'] ?? 0);
  return {
    size,
    open: async (start, end, signal) => {
      const range = await engine.file(hash, selector, {
        range: `bytes=${start}-${end - 1}`,
        background: true,
        signal,
      });
      if (range.statusCode >= 400) throw await failure(range);
      return range.body;
    },
  };
}

/**
 * Core entry point for the byte-serving route: decode a stream token, open
 * the selected file's range from the engine, and return a {@link Readable}
 * for the requested half-open byte range `[start, end)`. The server route
 * handles HTTP concerns (Range parsing, headers).
 */
export interface OpenUsenetStreamOptions {
  start?: number;
  end?: number;
  /** Serve the last N bytes (`bytes=-N`); overrides start/end. */
  suffixLength?: number;
  /** Only the headers are wanted. */
  head?: boolean;
  signal?: AbortSignal;
  /** Client address, for stream accounting. */
  clientIp?: string;
  /** Opened through the share tree (FUSE/NFS/WebDAV): no connection caps. */
  share?: boolean;
}

export async function openNativeUsenetStream(
  opts: OpenUsenetStreamOptions & { token: string }
): Promise<OpenedUsenetStream> {
  opts.signal?.throwIfAborted();
  const decoded = decodeUsenetStreamToken(opts.token);
  if (!decoded) {
    throw new DebridError('invalid or tampered usenet stream token', {
      statusCode: 400,
      statusText: 'Bad Request',
      code: 'BAD_REQUEST',
      headers: {},
      body: null,
      type: 'api_error',
    });
  }
  return openUsenetStream(decoded, opts);
}

/**
 * Open a stream for an already-decoded token. In-process callers (the WebDAV
 * provider) build the token themselves and skip the encrypted round trip.
 */
export async function openUsenetStream(
  decoded: UsenetStreamToken,
  opts: OpenUsenetStreamOptions = {}
): Promise<OpenedUsenetStream> {
  opts.signal?.throwIfAborted();
  const handle = admit(decoded, opts);

  let opened: { res: Dispatcher.ResponseData; hash: string };
  try {
    const engine = await usenetEngine();
    if (!engine) throw noEngine();
    const range = rangeHeader(opts.start, opts.end, opts.suffixLength);
    opened = await request(engine, decoded, range, !!opts.head, opts.signal);
    if (opened.res.statusCode >= 400 && opened.res.statusCode !== 416) {
      throw await failure(opened.res);
    }
  } catch (err) {
    handle.close();
    throw toDebridError(err);
  }
  const { res, hash } = opened;
  const close = noteStreamOpen(hash);
  noteStreamActivity(hash);
  noteLibraryUse('usenet', hash);
  const { size, start, end } = placed(res);
  const filename = decoded.filename;
  handle.setInfo({ size, filename, start });

  let stream: Readable = res.body;
  if (res.statusCode === 416) {
    await res.body.dump();
    stream = Readable.from([]);
  }
  // Intercept push rather than listening for 'data', which would flip the
  // stream into flowing mode before the response attaches and lose chunks.
  const push = stream.push.bind(stream);
  stream.push = (chunk: unknown, encoding?: BufferEncoding): boolean => {
    const length = (chunk as { length?: number } | null)?.length;
    if (typeof length === 'number' && length > 0) handle.addBytes(length);
    return push(chunk as never, encoding);
  };
  handle.attach(stream);
  stream.once('close', () => {
    handle.close();
    close();
  });

  return {
    stream,
    size,
    start,
    end,
    filename,
    etag: usenetStreamEtag(decoded, size),
    lastModified: await lastModifiedOf(hash),
  };
}

/**
 * Gives the engine the player's socket to answer this request, so the bytes
 * skip Node. False when the socket can't go, for the caller to serve it with
 * {@link openUsenetStream}.
 */
export async function handOffUsenetStream(
  decoded: UsenetStreamToken,
  player: {
    socket: Socket;
    method: string;
    headers: [string, string][];
    clientIp?: string;
    disposition: 'inline' | 'attachment';
  }
): Promise<boolean> {
  const handle = admit(decoded, { clientIp: player.clientIp });
  let size: number;
  let hash: string;
  let selector: string;
  let engine: UsenetEngine | undefined;
  try {
    engine = await usenetEngine();
    if (!engine) throw noEngine();
    // Asked first so a release the engine doesn't know is imported, and a
    // failure still gets this route's answer.
    const opened = await request(engine, decoded, undefined, true);
    if (opened.res.statusCode >= 400) throw await failure(opened.res);
    await opened.res.body.dump();
    size = Number(opened.res.headers['content-length'] ?? 0);
    ({ hash, selector } = opened);
  } catch (err) {
    handle.close();
    throw toDebridError(err);
  }
  const close = noteStreamOpen(hash);
  noteLibraryUse('usenet', hash);
  handle.setInfo({ size, filename: decoded.filename });
  const lastModified = await lastModifiedOf(hash);
  let reported = 0;
  const program = engine.program;
  const id = handOff(player.socket, player, {
    program,
    path: filePath(hash, selector),
    extra: [
      ['ETag', usenetStreamEtag(decoded, size)],
      ['Last-Modified', lastModified.toUTCString()],
      [
        'Content-Disposition',
        contentDisposition(player.disposition, decoded.filename),
      ],
    ],
    progress: (bytes, start) => {
      handle.addBytes(bytes - reported);
      reported = bytes;
      handle.setInfo({ start });
    },
    closed: (bytes) => {
      handle.addBytes(bytes - reported);
      handle.close();
      close();
    },
  });
  if (!id) {
    handle.close();
    close();
    return false;
  }
  handle.onKill(() => stopHanded(program, id));
  return true;
}

/** Refuses a stream the instance won't serve now, else opens its session read. */
function admit(
  decoded: UsenetStreamToken,
  opts: OpenUsenetStreamOptions
): StreamHandle {
  if (usenetEngineConfig().providers.length === 0) {
    throw serviceError(
      'no usenet providers are configured',
      503,
      'SERVICE_UNAVAILABLE'
    );
  }
  const known = canonicalHashes.get(decoded.hash) ?? decoded.hash;
  if (isFailing(known)) {
    throw serviceError(
      'this release is currently unstreamable (data missing on every provider)',
      503,
      'SERVICE_UNAVAILABLE'
    );
  }

  // Before the NZB is fetched and parsed, so a refused stream costs nothing.
  const admitted = streamRegistry.open({
    transport: 'usenet',
    username: decoded.owner ?? '',
    share: opts.share,
    clientIp: opts.clientIp,
    targetKey: usenetTargetKey(
      decoded.hash,
      decoded.fileIndex,
      decoded.innerPath
    ),
    filename: decoded.filename,
    start: opts.start,
  });
  if (!admitted.ok) {
    logger.info(
      {
        username: decoded.owner,
        hash: decoded.hash,
        reason: admitted.verdict.reason,
      },
      'usenet stream refused'
    );

    const forbidden =
      admitted.verdict.reason === 'banned' ||
      admitted.verdict.reason === 'blocked';
    const outOfSlots =
      admitted.verdict.reason === 'connection_user' ||
      admitted.verdict.reason === 'connection_global';
    throw new DebridError(admitted.verdict.message ?? 'stream not permitted', {
      statusCode: forbidden ? 403 : 429,
      statusText: forbidden ? 'Forbidden' : 'Too Many Requests',
      code: forbidden
        ? 'FORBIDDEN'
        : outOfSlots
          ? 'TOO_MANY_ACTIVE_CONNECTIONS'
          : 'TOO_MANY_REQUESTS',
      headers: {},
      body: null,
      type: 'api_error',
    });
  }
  return admitted.handle;
}
