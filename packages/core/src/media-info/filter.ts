import { z } from 'zod';
import { createLogger, makeRequest } from '../utils/index.js';

const logger = createLogger('media-info');

const M64 = (1n << 64n) - 1n;
const KINDS: Record<string, bigint> = { btih: 1n, nh1: 2n, wd1: 3n, nu1: 4n };
const HEADER = 36;
const TIMEOUT_MS = 3_000;
const REFRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const MAX_DELTA_PAGES = 5;

interface Filter {
  through: number;
  contains(key: string): boolean;
}

function fmix64(k: bigint): bigint {
  k ^= k >> 33n;
  k = (k * 0xff51afd7ed558ccdn) & M64;
  k ^= k >> 33n;
  k = (k * 0xc4ceb9fe1a85ec53n) & M64;
  k ^= k >> 33n;
  return k;
}

/** The `AIMF` binary fuse filter of every key the community site holds. */
function readFilter(bytes: Buffer): Filter | undefined {
  if (
    bytes.length < HEADER ||
    bytes.toString('latin1', 0, 4) !== 'AIMF' ||
    bytes[4] !== 1
  ) {
    return undefined;
  }
  const seed = bytes.readBigUInt64LE(16);
  const segmentLength = BigInt(bytes.readUInt32LE(24));
  const mask = BigInt(bytes.readUInt32LE(28));
  const segmentCountLength = BigInt(bytes.readUInt32LE(32));
  const fingerprints = bytes.subarray(HEADER);
  if (fingerprints.length < Number(segmentCountLength + 2n * segmentLength)) {
    return undefined;
  }
  return {
    through: Number(bytes.readBigInt64LE(8)),
    contains(key) {
      const colon = key.indexOf(':');
      const kind = KINDS[key.slice(0, colon)];
      if (kind === undefined) return false;
      const head = Buffer.from(
        key.slice(colon + 1, colon + 17),
        'hex'
      ).readBigUInt64LE(0);
      const h = fmix64(((head ^ kind) + seed) & M64);
      const f = Number((h ^ (h >> 32n)) & 0xffn);
      const h0 = (h * segmentCountLength) >> 64n;
      const h1 = ((h0 + segmentLength) ^ ((h >> 18n) & mask)) & 0xffffffffn;
      const h2 = ((h0 + 2n * segmentLength) ^ (h & mask)) & 0xffffffffn;
      return (
        (f ^
          fingerprints[Number(h0)] ^
          fingerprints[Number(h1)] ^
          fingerprints[Number(h2)]) ===
        0
      );
    },
  };
}

const DeltaSchema = z.object({
  through: z.number().int(),
  complete: z.boolean(),
  keys: z.array(z.string()),
});

interface Held {
  base: string;
  filter?: Filter;
  etag?: string;
  through: number;
  /** Keys added since the filter was built. */
  added: Set<string>;
  nextAt: number;
  refreshing?: Promise<void>;
}

let held: Held | undefined;

async function readDelta(h: Held): Promise<void> {
  for (let page = 0; page < MAX_DELTA_PAGES; page++) {
    const response = await makeRequest(
      `${h.base}/v1/media-info/filter/delta?after=${h.through}`,
      { method: 'GET', timeout: TIMEOUT_MS }
    );
    if (!response.ok) throw new Error(`delta returned ${response.status}`);
    const delta = DeltaSchema.parse(await response.json());
    for (const key of delta.keys) h.added.add(key);
    h.through = delta.through;
    if (delta.complete) return;
  }
}

async function refresh(h: Held): Promise<void> {
  try {
    const response = await makeRequest(`${h.base}/v1/media-info/filter`, {
      method: 'GET',
      timeout: TIMEOUT_MS,
      headers: h.etag ? { 'If-None-Match': h.etag } : {},
    });
    if (response.status !== 304) {
      if (!response.ok) throw new Error(`filter returned ${response.status}`);
      const filter = readFilter(Buffer.from(await response.arrayBuffer()));
      if (!filter) throw new Error('not a media info filter');
      h.filter = filter;
      h.etag = response.headers.get('etag') ?? undefined;
      h.through = filter.through;
      h.added = new Set();
    }
    await readDelta(h);
    h.nextAt = Date.now() + REFRESH_MS;
  } catch (err) {
    logger.warn(
      { err: (err as Error)?.message },
      'media info filter refresh failed'
    );
    h.nextAt = Date.now() + RETRY_MS;
  }
}

/** The keys the site at `base` may hold; none until its filter has loaded. */
export async function mayHold(base: string, keys: string[]): Promise<string[]> {
  if (held?.base !== base) {
    held = { base, through: 0, added: new Set(), nextAt: 0 };
  }
  const h = held;
  if (Date.now() >= h.nextAt && !h.refreshing) {
    h.refreshing = refresh(h).finally(() => (h.refreshing = undefined));
  }
  if (!h.filter) await h.refreshing;
  const filter = h.filter;
  if (!filter) return [];
  return keys.filter((key) => h.added.has(key) || filter.contains(key));
}
