import pLimit, { type LimitFunction } from 'p-limit';
import {
  parsePlaybackUrl,
  resolveExternalTarget,
  resolvePlaybackTarget,
} from '../main/failover.js';
import {
  createLogger,
  DiskBackedCache,
  getCacheFolder,
  getSimpleTextHash,
} from '../utils/index.js';
import { singleFlight, type SingleFlightCache } from './single-flight.js';
import {
  LOAD_FAILED_MESSAGE,
  messageSrt,
  noLanguageMessage,
  NOT_EXTRACTABLE_MESSAGE,
  NOTICE_AFTER_MS,
  noticeSrt,
} from './domain.js';
import { extractEmbeddedSubtitle, type RangeReader } from './extract.js';
import { createHttpRangeReader } from './http-range.js';
import {
  EmbeddedSubsError,
  parseRdDownloadId,
  type EmbeddedSubsPayload,
} from './payload.js';

const logger = createLogger('embedded-subs');

const MAX_CONCURRENT_EXTRACTIONS = 2;
const CACHE_MEM_BYTES = 8 * 1024 * 1024;
const CACHE_DISK_BYTES = 256 * 1024 * 1024;
const API_KEY_HASH_CHARS = 16;

export interface EmbeddedSubsDeps {
  resolveTarget(url: string): Promise<string | undefined>;
  openReader(url: string): RangeReader;
  cache: SingleFlightCache<string>;
  limit: LimitFunction;
  noticeAfterMs: number;
}

/** A prewarm that would have waited for the limiter; nothing ran, nothing is cached. */
class PrewarmSkipped extends Error {}

// On-demand requests from arrival to result, target resolution included
let requestsInFlight = 0;

/**
 * Prewarms are best effort: they start only on an idle limiter and with no
 * request under way, so they never queue, never pile up, and never get ahead
 * of the subtitle the user picks.
 */
function isIdle(limit: LimitFunction): boolean {
  return limit.activeCount + limit.pendingCount + requestsInFlight === 0;
}

/** An expected outcome served as a message; thrown only so the cache doesn't keep it. */
class MessageOutcome extends Error {
  constructor(readonly srt: string) {
    super('message outcome');
  }
}

// Tail of the extractions queued per RD download id
const fileQueues = new Map<string, Promise<unknown>>();

/**
 * Runs `fn` after the extractions already queued for the same file: one Range
 * connection per file next to the video (spec §4.4). Waiting holds no global slot.
 */
function oneExtractionPerFile<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const previous = fileQueues.get(id);
  const run = previous ? previous.then(fn) : fn();
  const tail = run.catch(() => undefined);
  fileQueues.set(id, tail);
  void tail.then(() => {
    if (fileQueues.get(id) === tail) fileQueues.delete(id);
  });
  return run;
}

/** Resolves only the primary target, without the failover chain. */
export function resolveDirectUrl(
  clientIp?: string
): (url: string) => Promise<string | undefined> {
  return async (url) => {
    // Raw RD download links are already direct; probing them fails
    // (Content-Type application/force-download).
    if (parseRdDownloadId(url)) return url;
    const target = parsePlaybackUrl(url);
    return target
      ? resolvePlaybackTarget(target, { clientIp })
      : resolveExternalTarget(url, { clientIp });
  };
}

/** The SRT for `payload`, from the cache or one shared extraction. */
async function loadEmbeddedSubtitle(
  payload: EmbeddedSubsPayload,
  deps: EmbeddedSubsDeps,
  mode: 'request' | 'prewarm' = 'request'
): Promise<string> {
  const direct = await deps.resolveTarget(payload.target);
  if (!direct) throw new EmbeddedSubsError('SOURCE_UNAVAILABLE');
  const id = parseRdDownloadId(direct);
  if (!id) throw new EmbeddedSubsError('NOT_REAL_DEBRID');

  const key = `${getSimpleTextHash(payload.apiKey).slice(0, API_KEY_HASH_CHARS)}:${id}:${payload.iso6392}`;
  const extract = () =>
    oneExtractionPerFile(id, () =>
      deps.limit(async () => {
        const outcome = await extractEmbeddedSubtitle(
          deps.openReader(direct),
          payload.iso6392
        );
        switch (outcome.kind) {
          case 'no-language':
            throw new MessageOutcome(
              messageSrt(noLanguageMessage(payload.name))
            );
          case 'incomplete-index':
          case 'unsupported-encoding':
            throw new MessageOutcome(
              messageSrt(NOT_EXTRACTABLE_MESSAGE, outcome.durationMs)
            );
          case 'subtitles':
            // Every block window failed: a transient read problem, not an empty track
            if (outcome.lines === 0) {
              throw new EmbeddedSubsError(
                'SOURCE_UNAVAILABLE',
                'no subtitle line could be read'
              );
            }
            return outcome.srt;
        }
      })
    );

  if (mode === 'prewarm') {
    // Checked again here: the limiter may have filled up while the target resolved.
    // A file with an extraction queued is skipped too, so a prewarm never sits
    // between a request and the next one for that file.
    return deps.cache.fetch(key, async () => {
      if (!isIdle(deps.limit) || fileQueues.has(id)) throw new PrewarmSkipped();
      return extract();
    });
  }
  return deps.cache.fetch(key, extract).catch((e: unknown) => {
    // Joined a prewarm that was skipped: run the extraction for this request
    if (e instanceof PrewarmSkipped) return deps.cache.fetch(key, extract);
    throw e;
  });
}

/** Never rejects: messages and failures become a one-cue SRT. */
function loadOrMessage(
  payload: EmbeddedSubsPayload,
  deps: EmbeddedSubsDeps
): Promise<string> {
  requestsInFlight++;
  return loadEmbeddedSubtitle(payload, deps)
    .catch((e: unknown) => {
      if (e instanceof MessageOutcome) return e.srt;
      logFailure(payload, e);
      return messageSrt(LOAD_FAILED_MESSAGE);
    })
    .finally(() => requestsInFlight--);
}

function logFailure(payload: EmbeddedSubsPayload, e: unknown): void {
  // Resolver errors may quote the signed URL: log only what kind of failure it was
  logger.debug(
    {
      lang: payload.iso6392,
      reason:
        e instanceof EmbeddedSubsError
          ? e.code
          : e instanceof Error
            ? e.name
            : typeof e,
    },
    'embedded subtitle extraction failed'
  );
}

/**
 * The SRT for `payload`. A slow extraction answers with the notice after
 * `noticeAfterMs` and keeps running, so a later request finds it cached.
 */
export async function serveEmbeddedSubtitle(
  payload: EmbeddedSubsPayload,
  deps: EmbeddedSubsDeps
): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  const notice = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve(noticeSrt()), deps.noticeAfterMs);
  });
  try {
    return await Promise.race([loadOrMessage(payload, deps), notice]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Starts the extraction in the background so the first request finds it ready.
 * Skipped, before resolving the target, unless the limiter is idle.
 */
export function prewarmEmbeddedSubtitle(
  payload: EmbeddedSubsPayload,
  deps: EmbeddedSubsDeps
): void {
  if (!isIdle(deps.limit)) return;
  loadEmbeddedSubtitle(payload, deps, 'prewarm').catch((e: unknown) => {
    if (e instanceof PrewarmSkipped || e instanceof MessageOutcome) return;
    logFailure(payload, e);
  });
}

let cache: SingleFlightCache<string> | undefined;
const limit = pLimit(MAX_CONCURRENT_EXTRACTIONS);

export function defaultEmbeddedSubsDeps(clientIp?: string): EmbeddedSubsDeps {
  // Built on first use: the cache directory comes from app config
  cache ??= singleFlight(
    new DiskBackedCache<string>({
      name: 'embedded-subs',
      dir: getCacheFolder(),
      maxMemBytes: CACHE_MEM_BYTES,
      maxDiskBytes: CACHE_DISK_BYTES,
      serialize: (v) => Buffer.from(v, 'utf8'),
      deserialize: (b) => b.toString('utf8'),
      sizeOf: (v) => Buffer.byteLength(v, 'utf8'),
    })
  );
  return {
    resolveTarget: resolveDirectUrl(clientIp),
    openReader: (url) => createHttpRangeReader(url, { clientIp }),
    cache,
    limit,
    noticeAfterMs: NOTICE_AFTER_MS,
  };
}
