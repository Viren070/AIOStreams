import pLimit from 'p-limit';
import type { Subtitle } from '../db/schemas.js';
import {
  Cache,
  createLogger,
  getSimpleTextHash,
  makeRequest,
  makeUrlLogSafe,
} from '../utils/index.js';

const logger = createLogger('subtitles');

/** Hosts whose download URLs carry an OpenSubtitles file ID as `/file/<id>`. */
const OPENSUBTITLES_FILE_HOSTS = /(^|\.)(opensubtitles\.(org|com)|strem\.io)$/i;
const OPENSUBTITLES_FILE_ID = /\/file\/(\d+)/;

const CONTENT_FETCH_TIMEOUT_MS = 4000;
const CONTENT_FETCH_CONCURRENCY = 6;
const MAX_SUBTITLE_BYTES = 5 * 1024 * 1024;
const CONTENT_HASH_TTL_S = 24 * 60 * 60;
const FAILED_FETCH_TTL_S = 10 * 60;
/** Longest a subtitle request waits for downloads before answering. */
const CONTENT_DEDUP_BUDGET_MS = 8000;

/** Fingerprint of a subtitle file's text, by URL ('' = could not be read). */
const contentHashCache = Cache.getInstance<string, string>(
  'subtitle_content_hash',
  20000,
  'memory'
);

export type SubtitleTextFetcher = (url: string) => Promise<string | undefined>;

/**
 * Keys that identify the same subtitle file without downloading it: the URL
 * itself, and the OpenSubtitles file ID that several addons (OpenSubtitles v3,
 * SubSense, ...) embed in their download URLs.
 */
export function subtitleIdentityKeys(subtitle: Subtitle): string[] {
  const keys = [`url:${subtitle.url}`];
  try {
    const url = new URL(subtitle.url);
    const fileId = OPENSUBTITLES_FILE_HOSTS.test(url.hostname)
      ? url.pathname.match(OPENSUBTITLES_FILE_ID)?.[1]
      : undefined;
    if (fileId) keys.push(`opensubtitles:${fileId}`);
  } catch {
    // not a valid URL: the raw URL key is all we have
  }
  return keys;
}

/** Drops subtitles that point at the same file, keeping the first one. */
export function dedupeByIdentity(subtitles: Subtitle[]): Subtitle[] {
  const seen = new Set<string>();
  return subtitles.filter((subtitle) => {
    const keys = subtitleIdentityKeys(subtitle);
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

const TIMESTAMP_LINE =
  /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})/;

function toMs(timestamp: string): number {
  const [clock, fraction = '0'] = timestamp.replace(',', '.').split('.');
  const seconds = clock
    .split(':')
    .reduce((total, part) => total * 60 + Number(part), 0);
  return seconds * 1000 + Number(fraction.padEnd(3, '0').slice(0, 3));
}

/**
 * A fingerprint of a subtitle's cues that ignores how the file was packaged:
 * SRT or WebVTT, cue numbers, CRLF, BOM, formatting tags and cue settings.
 * Timings are kept, so the same text synced for a different release stays a
 * separate subtitle. Returns undefined for a body without SRT/VTT cues (an
 * error page, say), so it is kept rather than compared.
 */
export function subtitleFingerprint(text: string): string | undefined {
  const blocks = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/);
  const cues: string[] = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    // lines before the timing line are an SRT index or a WebVTT cue identifier
    const at = lines.findIndex((line) => TIMESTAMP_LINE.test(line));
    if (at === -1) continue;
    const timing = lines[at].match(TIMESTAMP_LINE)!;
    const words = lines
      .slice(at + 1)
      .join(' ')
      // stopping at the next opener keeps these linear on unclosed tags
      .replace(/<[^<>]*>/g, '')
      .replace(/\{\\[^{}]*\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    cues.push(`${toMs(timing[1])}-${toMs(timing[2])} ${words}`);
  }
  return cues.length ? getSimpleTextHash(cues.join('\n')) : undefined;
}

/** Decodes a subtitle file: UTF-8 when valid, otherwise Windows-1252. */
export function decodeSubtitle(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

async function readLimited(
  body: ReadableStream<Uint8Array>,
  limit: number
): Promise<Uint8Array | undefined> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export const fetchSubtitleText: SubtitleTextFetcher = async (url) => {
  const res = await makeRequest(url, { timeout: CONTENT_FETCH_TIMEOUT_MS });
  if (!res.ok) {
    // release the pooled connection instead of waiting for the timeout
    await res.body?.cancel().catch(() => {});
    return undefined;
  }
  if (!res.body) return undefined;
  const bytes = await readLimited(res.body, MAX_SUBTITLE_BYTES);
  return bytes ? decodeSubtitle(bytes) : undefined;
};

async function contentHash(
  url: string,
  fetchText: SubtitleTextFetcher
): Promise<string | undefined> {
  const cached = await contentHashCache.get(url);
  if (cached !== undefined) return cached || undefined;
  let hash = '';
  try {
    const text = await fetchText(url);
    if (text) hash = subtitleFingerprint(text) ?? '';
  } catch (error) {
    logger.debug(
      {
        url: makeUrlLogSafe(url),
        error: error instanceof Error ? error.message : String(error),
      },
      'could not download subtitle for content deduplication'
    );
  }
  // a failed download is retried sooner, but not on every request
  await contentHashCache.set(
    url,
    hash,
    hash ? CONTENT_HASH_TTL_S : FAILED_FETCH_TTL_S
  );
  return hash || undefined;
}

/**
 * Drops subtitles whose text is the same as an earlier subtitle in the same
 * language. Only languages with more than one subtitle are downloaded, at most
 * `maxFiles` files per call and for at most `budgetMs`; a file that cannot be
 * read in time is kept.
 */
export async function dedupeByContent(
  subtitles: Subtitle[],
  maxFiles: number,
  fetchText: SubtitleTextFetcher = fetchSubtitleText,
  budgetMs = CONTENT_DEDUP_BUDGET_MS
): Promise<Subtitle[]> {
  const byLanguage = new Map<string, Subtitle[]>();
  for (const s of subtitles) {
    byLanguage.set(s.lang, [...(byLanguage.get(s.lang) ?? []), s]);
  }
  // Take files from each language in turn, so a long list in one language
  // does not use up the whole limit.
  const groups = [...byLanguage.values()].filter((g) => g.length > 1);
  const candidates: Subtitle[] = [];
  for (let i = 0; candidates.length < maxFiles; i++) {
    const round = groups.filter((g) => i < g.length).map((g) => g[i]);
    if (!round.length) break;
    candidates.push(...round.slice(0, maxFiles - candidates.length));
  }
  const limit = pLimit(CONTENT_FETCH_CONCURRENCY);
  const hashes = new Map<Subtitle, string | undefined>();
  const downloads = Promise.all(
    candidates.map((s) =>
      limit(async () => {
        try {
          hashes.set(s, await contentHash(s.url, fetchText));
        } catch {
          // a cache failure must not break the subtitle response
        }
      })
    )
  );
  // At the deadline, downloads already running finish in the background and
  // fill the cache for the next request; queued ones are dropped. This request
  // keeps the subtitles it could not compare.
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    downloads,
    new Promise((resolve) => {
      timer = setTimeout(resolve, budgetMs);
    }),
  ]);
  clearTimeout(timer);
  if (hashes.size < candidates.length) limit.clearQueue();
  const seen = new Set<string>();
  return subtitles.filter((subtitle) => {
    const hash = hashes.get(subtitle);
    if (!hash) return true;
    const key = `${subtitle.lang}:${hash}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
