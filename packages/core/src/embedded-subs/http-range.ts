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

/** The first `limit` bytes of the body, cancelling the stream after that. */
async function readPrefix(res: Response, limit: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => undefined);
  const out = new Uint8Array(Math.min(total, limit));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, Math.max(0, out.length - at));
    out.set(part, at);
    at += part.length;
  }
  return out;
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
      throw new Error(`Range request failed: HTTP ${res.status}`);
    }
    if (res.status === 206) return new Uint8Array(await res.arrayBuffer());
    // 200 means the server ignored Range and streams from byte 0: stop once enough arrived
    return readPrefix(res, start + length).then((b) =>
      b.subarray(start, start + length)
    );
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
          lastError = e;
        }
      }
      throw new Error(
        lastError instanceof Error ? lastError.message : 'Range request failed'
      );
    },
  };
}
