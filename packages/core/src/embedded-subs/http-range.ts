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
    const bytes = new Uint8Array(await res.arrayBuffer());
    // 200 means the server ignored Range and sent from byte 0
    return res.status === 200 ? bytes.subarray(start, start + length) : bytes;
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
