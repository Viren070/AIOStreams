import { z } from 'zod';
import { createLogger, makeRequest } from '../utils/index.js';

const logger = createLogger('media-info');

const KINDS: Record<string, number> = { btih: 1, nh1: 2, wd1: 3, nu1: 4 };
const HEADER = 36;
const TIMEOUT_MS = 3_000;
const REFRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const MAX_DELTA_PAGES = 5;
const TWO_16 = 65536;
const TWO_32 = 4294967296;

interface Filter {
  through: number;
  contains(key: string): boolean;
}

// On 32-bit halves: BigInt is several times slower per key.
function mul64(
  ah: number,
  al: number,
  bh: number,
  bl: number
): [number, number] {
  const a0 = al & 0xffff;
  const a1 = al >>> 16;
  const b0 = bl & 0xffff;
  const b1 = bl >>> 16;
  const p00 = a0 * b0;
  const mid = a0 * b1 + a1 * b0 + (p00 >>> 16);
  const lo = ((mid & 0xffff) << 16) | (p00 & 0xffff);
  const carry = Math.floor(mid / TWO_16) + a1 * b1;
  return [(carry + Math.imul(ah, bl) + Math.imul(al, bh)) >>> 0, lo >>> 0];
}

function fmix64(hi: number, lo: number): [number, number] {
  lo = (lo ^ (hi >>> 1)) >>> 0;
  [hi, lo] = mul64(hi, lo, 0xff51afd7, 0xed558ccd);
  lo = (lo ^ (hi >>> 1)) >>> 0;
  [hi, lo] = mul64(hi, lo, 0xc4ceb9fe, 0x1a85ec53);
  return [hi, (lo ^ (hi >>> 1)) >>> 0];
}

/** `floor((x * n + add) / 2^32)`, exact for 32-bit `x`, `n` and `add`. */
function mulShift(x: number, n: number, add: number): number {
  const r = x * Math.floor(n / TWO_16);
  const high = Math.floor(r / TWO_16);
  return (
    high +
    Math.floor(((r - high * TWO_16) * TWO_16 + x * (n % TWO_16) + add) / TWO_32)
  );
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
  const seedLo = bytes.readUInt32LE(16);
  const seedHi = bytes.readUInt32LE(20);
  const segmentLength = bytes.readUInt32LE(24);
  const mask = bytes.readUInt32LE(28);
  const segmentCountLength = bytes.readUInt32LE(32);
  const fingerprints = bytes.subarray(HEADER);
  if (fingerprints.length < segmentCountLength + 2 * segmentLength) {
    return undefined;
  }
  return {
    through: Number(bytes.readBigInt64LE(8)),
    contains(key) {
      const colon = key.indexOf(':');
      const kind = KINDS[key.slice(0, colon)];
      if (kind === undefined) return false;
      const head = Buffer.from(key.slice(colon + 1, colon + 17), 'hex');
      if (head.length < 8) return false;
      const sum = ((head.readUInt32LE(0) ^ kind) >>> 0) + seedLo;
      const [hi, lo] = fmix64(
        (head.readUInt32LE(4) + seedHi + (sum >= TWO_32 ? 1 : 0)) >>> 0,
        sum >>> 0
      );
      const f = (lo ^ hi) & 0xff;
      const h0 = mulShift(
        hi,
        segmentCountLength,
        mulShift(lo, segmentCountLength, 0)
      );
      const h1 =
        ((h0 + segmentLength) ^ (((hi << 14) | (lo >>> 18)) & mask)) >>> 0;
      const h2 = ((h0 + 2 * segmentLength) ^ (lo & mask)) >>> 0;
      return (f ^ fingerprints[h0] ^ fingerprints[h1] ^ fingerprints[h2]) === 0;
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
