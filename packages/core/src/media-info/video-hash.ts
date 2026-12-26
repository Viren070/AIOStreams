import type { Readable } from 'node:stream';
import { Cache, createLogger } from '../utils/index.js';
import type { FileReader } from './loopback.js';

const logger = createLogger('media-info');

const CHUNK_BYTES = 64 * 1024;
const WORD_BYTES = 8;
const TTL = 7 * 24 * 60 * 60;
/** For the whole read, which goes on for later requests once a wait ends. */
const READ_TIMEOUT_MS = 30_000;

/** What subtitle addons match a file by. */
export interface VideoHash {
  hash: string;
  /** The file's own size, as a listed one can be the release's or rounded. */
  size: number;
}

// In memory, as reading one again costs little.
const cache = Cache.getInstance<string, VideoHash>(
  'media-info:video-hash',
  10_000,
  'memory'
);
const reading = new Map<string, Promise<VideoHash | undefined>>();

async function readExactly(
  file: FileReader,
  start: number,
  signal: AbortSignal
): Promise<Buffer> {
  const stream: Readable = await file.open(start, start + CHUNK_BYTES, signal);
  const chunks: Buffer[] = [];
  let length = 0;
  // Leaving the loop destroys the stream, so a server can't send more than asked.
  for await (const chunk of stream) {
    chunks.push(chunk as Buffer);
    length += (chunk as Buffer).length;
    if (length >= CHUNK_BYTES) break;
  }
  if (length < CHUNK_BYTES) {
    throw new Error(`read ${length} of ${CHUNK_BYTES} bytes at ${start}`);
  }
  return Buffer.concat(chunks).subarray(0, CHUNK_BYTES);
}

/**
 * OpenSubtitles' hash: the file's size plus its first and last 64 KB summed as
 * little-endian 64-bit words. Nothing for a file too small to have both.
 */
export async function hashVideo(
  file: FileReader,
  signal: AbortSignal
): Promise<VideoHash | undefined> {
  if (!(file.size >= CHUNK_BYTES * 2)) return undefined;
  const ends = await Promise.all([
    readExactly(file, 0, signal),
    readExactly(file, file.size - CHUNK_BYTES, signal),
  ]);
  let sum = BigInt(file.size);
  for (const end of ends) {
    for (let at = 0; at < CHUNK_BYTES; at += WORD_BYTES) {
      sum += end.readBigUInt64LE(at);
    }
  }
  return {
    hash: BigInt.asUintN(64, sum).toString(16).padStart(16, '0'),
    size: file.size,
  };
}

/**
 * The hash kept under `key`, else one read through `open`. Never throws, and a
 * failed read is not kept.
 */
export async function videoHashOf(
  key: string,
  open: (signal: AbortSignal) => Promise<FileReader | undefined>,
  waitMs: number
): Promise<VideoHash | undefined> {
  const kept = await cache.get(key).catch(() => undefined);
  if (kept) return kept;
  let work = reading.get(key);
  if (!work) {
    work = read(key, open).finally(() => reading.delete(key));
    reading.set(key, work);
  }
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), waitMs);
  });
  return Promise.race([work, waited]).finally(() => clearTimeout(timer));
}

async function read(
  key: string,
  open: (signal: AbortSignal) => Promise<FileReader | undefined>
): Promise<VideoHash | undefined> {
  const startedAt = Date.now();
  const abort = new AbortController();
  const timer = setTimeout(
    () => abort.abort(new Error('timed out')),
    READ_TIMEOUT_MS
  );
  const aborted = new Promise<never>((_, reject) =>
    abort.signal.addEventListener('abort', () => reject(abort.signal.reason), {
      once: true,
    })
  );
  const work = async () => {
    const file = await open(abort.signal);
    return file ? await hashVideo(file, abort.signal) : undefined;
  };
  try {
    const result = await Promise.race([work(), aborted]);
    if (result) {
      await cache.set(key, result, TTL).catch(() => undefined);
      logger.debug(
        { ...result, latency: Date.now() - startedAt },
        'video hash read'
      );
    }
    return result;
  } catch (err) {
    logger.debug(
      { err: (err as Error)?.message, latency: Date.now() - startedAt },
      'could not read a video hash'
    );
    return undefined;
  } finally {
    clearTimeout(timer);
    // Ends the other read when one of the two failed.
    abort.abort(new Error('ended'));
  }
}
