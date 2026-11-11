import { makeRequest } from '../utils/index.js';
import type { RangeReader } from './extract.js';

const TIMEOUT_MS = 15_000;
const DEFAULT_RETRIES = 3;
const DEFAULT_BACKOFF_MS = 1000;

export type Requester = (
  url: string,
  options: {
    timeout: number;
    headers: Record<string, string>;
    forwardIp?: string;
    ignoreRecursion?: boolean;
  }
) => Promise<Response>;

// A server that ignores Range streams from byte 0: reading deeper than this is pointless
const MAX_IGNORED_RANGE_START = 1024 * 1024;

/** Not transient: retrying would hit the same server behaviour. */
class RangeUnsupportedError extends Error {}

/** Bytes [start, start + length) of a body streamed from 0, keeping nothing else. */
async function readWindow(
  res: Response,
  start: number,
  length: number
): Promise<Uint8Array> {
  const end = start + length;
  if (!res.body || start > MAX_IGNORED_RANGE_START) {
    await res.body?.cancel().catch(() => undefined);
    throw new RangeUnsupportedError('Server ignored the Range header');
  }
  const reader = res.body.getReader();
  const out = new Uint8Array(length);
  let offset = 0;
  let filled = 0;
  while (offset < end) {
    const { done, value } = await reader.read();
    if (done) break;
    const from = Math.max(start - offset, 0);
    const to = Math.min(end - offset, value.length);
    if (to > from) {
      out.set(value.subarray(from, to), offset + from - start);
      filled += to - from;
    }
    offset += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return out.subarray(0, filled);
}

/**
 * Reads byte ranges of one URL. The URL is a signed link: it never appears in
 * errors or logs. `request` is injectable for tests; production uses makeRequest.
 */
export function createHttpRangeReader(
  url: string,
  opts: {
    request?: Requester;
    retries?: number;
    backoffMs?: number;
    clientIp?: string;
  } = {}
): RangeReader {
  const request = opts.request ?? (makeRequest as Requester);
  const retries = opts.retries ?? DEFAULT_RETRIES;
  const backoffMs = opts.backoffMs ?? DEFAULT_BACKOFF_MS;

  async function attempt(start: number, length: number): Promise<Uint8Array> {
    const res = await request(url, {
      timeout: TIMEOUT_MS,
      headers: { Range: `bytes=${start}-${start + length - 1}` },
      forwardIp: opts.clientIp,
      // Hundreds of ranged reads of one URL are expected, not recursion
      ignoreRecursion: true,
    });
    if (res.status !== 206 && res.status !== 200) {
      // An unread body keeps the keep-alive socket busy, so the retry would open another
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`Range request failed: HTTP ${res.status}`);
    }
    if (res.status === 206) return new Uint8Array(await res.arrayBuffer());
    // 200 means the server ignored Range and streams from byte 0: stop once enough arrived
    return readWindow(res, start, length);
  }

  return {
    async read(start, length) {
      let lastError: unknown;
      for (let i = 0; i <= retries; i++) {
        if (i > 0 && backoffMs > 0) {
          await new Promise((r) => setTimeout(r, backoffMs));
        }
        try {
          return await attempt(start, length);
        } catch (e) {
          if (e instanceof RangeUnsupportedError) throw e;
          lastError = e;
        }
      }
      throw new Error(
        lastError instanceof Error ? lastError.message : 'Range request failed'
      );
    },
  };
}
