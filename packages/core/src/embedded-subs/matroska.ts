/**
 * Pure Matroska (EBML) reader over bytes. No I/O: callers fetch the byte
 * ranges (SeekHead, Tracks, Cues, one block) and hand them in.
 */

const ID = {
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  seek: 0x4dbb,
  seekId: 0x53ab,
  seekPosition: 0x53ac,
  info: 0x1549a966,
  tracks: 0x1654ae6b,
  cues: 0x1c53bb6b,
  timecodeScale: 0x2ad7b1,
  duration: 0x4489,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackType: 0x83,
  codecId: 0x86,
  trackName: 0x536e,
  flagForced: 0x55aa,
  language: 0x22b59c,
  languageBcp47: 0x22b59d,
  contentEncodings: 0x6d80,
  contentEncoding: 0x6240,
  contentEncodingScope: 0x5032,
  contentEncodingType: 0x5033,
  contentCompression: 0x5034,
  contentCompAlgo: 0x4254,
  contentCompSettings: 0x4255,
  cuePoint: 0xbb,
  cueTime: 0xb3,
  cueTrackPositions: 0xb7,
  cueTrack: 0xf7,
  cueClusterPosition: 0xf1,
  cueRelativePosition: 0xf0,
  blockGroup: 0xa0,
  block: 0xa1,
  blockDuration: 0x9b,
  simpleBlock: 0xa3,
} as const;

const DEFAULT_TIMECODE_SCALE_NS = 1_000_000;

/** Ticks to whole milliseconds: SRT timestamps can't hold fractions. */
function ticksToMs(ticks: number, timecodeScaleNs: number): number {
  return Math.round((ticks * timecodeScaleNs) / 1e6);
}

const TRACK_KINDS: Record<number, MkvTrack['kind']> = {
  1: 'video',
  2: 'audio',
  0x11: 'subtitle',
};

export interface MkvTrack {
  number: number;
  kind: 'video' | 'audio' | 'subtitle' | 'other';
  codecId: string;
  language: string;
  name?: string;
  forced: boolean;
  /** How block data is stored; absent when blocks hold the plain frame. */
  encoding?: FrameEncoding;
}

export type FrameEncoding =
  | { kind: 'zlib' }
  | { kind: 'header-strip'; header: Uint8Array }
  | { kind: 'unsupported' };

export interface CueRef {
  timeMs: number;
  clusterPosition: number;
  relativePosition: number;
  durationMs?: number;
}

interface Vint {
  value: number;
  length: number;
}

/** Reads an EBML variable-length integer; `keepMarker` is for element ids. */
function readVint(
  b: Uint8Array,
  at: number,
  keepMarker = false
): Vint | undefined {
  const first = b[at];
  if (first === undefined || first === 0) return undefined;
  const length = Math.clz32(first) - 23; // leading zeros of the byte, +1
  if (at + length > b.length) return undefined;
  let value = keepMarker ? first : first & (0xff >> length);
  for (let k = 1; k < length; k++) value = value * 256 + b[at + k]!;
  return { value, length };
}

interface Child {
  id: number;
  start: number;
  end: number;
}

/** Child elements in [from, to); stops quietly at truncated data. */
function* children(
  b: Uint8Array,
  from: number,
  to: number = b.length
): Generator<Child> {
  const limit = Math.min(to, b.length);
  let at = from;
  while (at < limit) {
    const id = readVint(b, at, true);
    if (!id) return;
    const size = readVint(b, at + id.length);
    if (!size) return;
    const start = at + id.length + size.length;
    yield { id: id.value, start, end: Math.min(start + size.value, b.length) };
    at = start + size.value;
  }
}

function uint(b: Uint8Array, c: Child): number {
  let v = 0;
  for (let i = c.start; i < c.end; i++) v = v * 256 + b[i]!;
  return v;
}

function text(b: Uint8Array, c: Child): string {
  return new TextDecoder().decode(b.subarray(c.start, c.end));
}

function float(b: Uint8Array, c: Child): number | undefined {
  const view = new DataView(b.buffer, b.byteOffset + c.start, c.end - c.start);
  if (view.byteLength === 4) return view.getFloat32(0);
  if (view.byteLength === 8) return view.getFloat64(0);
  return undefined;
}

/** Header length and body size of the element starting at byte 0. */
export function elementBody(header: Uint8Array): {
  headerLength: number;
  size: number;
} {
  const id = readVint(header, 0, true);
  const size = id && readVint(header, id.length);
  if (!id || !size) throw new Error('Invalid EBML element header');
  return { headerLength: id.length + size.length, size: size.value };
}

/** Locates the Segment and its SeekHead entries from the first bytes of the file. */
export function readSegmentLayout(head: Uint8Array): {
  segmentStart: number;
  positions: { info?: number; tracks?: number; cues?: number };
} {
  const segment = [...children(head, 0)].find((c) => c.id === ID.segment);
  if (!segment) throw new Error('Matroska Segment not found');
  const positions: { info?: number; tracks?: number; cues?: number } = {};
  const byId = new Map<number, keyof typeof positions>([
    [ID.info, 'info'],
    [ID.tracks, 'tracks'],
    [ID.cues, 'cues'],
  ]);
  // Segment size may exceed the window, so children() is bounded by it.
  for (const top of children(head, segment.start)) {
    if (top.id !== ID.seekHead) continue;
    for (const seek of children(head, top.start, top.end)) {
      if (seek.id !== ID.seek) continue;
      let target: number | undefined;
      let position: number | undefined;
      for (const f of children(head, seek.start, seek.end)) {
        if (f.id === ID.seekId) target = uint(head, f);
        else if (f.id === ID.seekPosition) position = uint(head, f);
      }
      const key = target === undefined ? undefined : byId.get(target);
      if (key && position !== undefined) positions[key] = position;
    }
    break;
  }
  return { segmentStart: segment.start, positions };
}

export function parseInfo(body: Uint8Array): {
  timecodeScaleNs: number;
  durationMs?: number;
} {
  let timecodeScaleNs = DEFAULT_TIMECODE_SCALE_NS;
  let rawDuration: number | undefined;
  for (const c of children(body, 0)) {
    if (c.id === ID.timecodeScale) timecodeScaleNs = uint(body, c);
    else if (c.id === ID.duration) rawDuration = float(body, c);
  }
  return rawDuration === undefined
    ? { timecodeScaleNs }
    : { timecodeScaleNs, durationMs: ticksToMs(rawDuration, timecodeScaleNs) };
}

const ENCODING_TYPE_COMPRESSION = 0;
const SCOPE_BLOCK_DATA = 1;
const ALGO_ZLIB = 0;
const ALGO_HEADER_STRIPPING = 3;

/** The encoding applied to block data, from a track's ContentEncodings. */
function parseFrameEncoding(
  body: Uint8Array,
  encodings: Child
): FrameEncoding | undefined {
  const found: FrameEncoding[] = [];
  for (const e of children(body, encodings.start, encodings.end)) {
    if (e.id !== ID.contentEncoding) continue;
    let scope = SCOPE_BLOCK_DATA;
    let type = ENCODING_TYPE_COMPRESSION;
    let algo = ALGO_ZLIB;
    let settings = new Uint8Array(0);
    for (const f of children(body, e.start, e.end)) {
      if (f.id === ID.contentEncodingScope) scope = uint(body, f);
      else if (f.id === ID.contentEncodingType) type = uint(body, f);
      else if (f.id === ID.contentCompression) {
        for (const c of children(body, f.start, f.end)) {
          if (c.id === ID.contentCompAlgo) algo = uint(body, c);
          else if (c.id === ID.contentCompSettings)
            settings = body.slice(c.start, c.end);
        }
      }
    }
    if (!(scope & SCOPE_BLOCK_DATA)) continue;
    if (type !== ENCODING_TYPE_COMPRESSION) found.push({ kind: 'unsupported' });
    else if (algo === ALGO_ZLIB) found.push({ kind: 'zlib' });
    else if (algo === ALGO_HEADER_STRIPPING)
      found.push({ kind: 'header-strip', header: settings });
    else found.push({ kind: 'unsupported' });
  }
  // Chained encodings are legal but unseen in subtitle tracks
  return found.length > 1 ? { kind: 'unsupported' } : found[0];
}

export function parseTracks(body: Uint8Array): MkvTrack[] {
  const tracks: MkvTrack[] = [];
  for (const entry of children(body, 0)) {
    if (entry.id !== ID.trackEntry) continue;
    let number = 0;
    let type = 0;
    let codecId = '';
    let language: string | undefined;
    let bcp47: string | undefined;
    let name: string | undefined;
    let forced = false;
    let encoding: FrameEncoding | undefined;
    for (const f of children(body, entry.start, entry.end)) {
      if (f.id === ID.trackNumber) number = uint(body, f);
      else if (f.id === ID.trackType) type = uint(body, f);
      else if (f.id === ID.codecId) codecId = text(body, f);
      else if (f.id === ID.language) language = text(body, f);
      else if (f.id === ID.languageBcp47) bcp47 = text(body, f);
      else if (f.id === ID.trackName) name = text(body, f);
      else if (f.id === ID.flagForced) forced = uint(body, f) === 1;
      else if (f.id === ID.contentEncodings)
        encoding = parseFrameEncoding(body, f);
    }
    tracks.push({
      number,
      kind: TRACK_KINDS[type] ?? 'other',
      codecId,
      language: bcp47 ?? language ?? 'eng',
      ...(name !== undefined && { name }),
      forced,
      ...(encoding && { encoding }),
    });
  }
  return tracks;
}

/** Cue entries for one track; entries without CueRelativePosition are skipped. */
export function parseCues(
  body: Uint8Array,
  trackNumber: number,
  timecodeScaleNs: number
): CueRef[] {
  const refs: CueRef[] = [];
  for (const point of children(body, 0)) {
    if (point.id !== ID.cuePoint) continue;
    let cueTime = 0;
    const positions: Child[] = [];
    for (const f of children(body, point.start, point.end)) {
      if (f.id === ID.cueTime) cueTime = uint(body, f);
      else if (f.id === ID.cueTrackPositions) positions.push(f);
    }
    for (const p of positions) {
      let track: number | undefined;
      let clusterPosition: number | undefined;
      let relativePosition: number | undefined;
      for (const f of children(body, p.start, p.end)) {
        if (f.id === ID.cueTrack) track = uint(body, f);
        else if (f.id === ID.cueClusterPosition)
          clusterPosition = uint(body, f);
        else if (f.id === ID.cueRelativePosition)
          relativePosition = uint(body, f);
      }
      if (
        track === trackNumber &&
        clusterPosition !== undefined &&
        relativePosition !== undefined
      ) {
        refs.push({
          timeMs: ticksToMs(cueTime, timecodeScaleNs),
          clusterPosition,
          relativePosition,
        });
      }
    }
  }
  return refs;
}

/** Block payload after the track vint, 16-bit timecode and flags byte. */
function blockPayload(
  block: Uint8Array,
  trackNumber: number
): Uint8Array | undefined {
  const track = readVint(block, 0);
  if (!track || track.value !== trackNumber) return undefined;
  return block.subarray(track.length + 3);
}

/**
 * Finds the block of `trackNumber` in a window that starts 5 bytes after
 * cluster start + relative position. A Cluster header is 5..12 bytes, so the
 * block begins at one of offsets 0..7 of the window. BlockDuration is
 * returned in milliseconds using `timecodeScaleNs`. When the block runs past
 * the window, `missingBytes` says how much more to read and the payload is cut.
 */
export function findBlock(
  window: Uint8Array,
  trackNumber: number,
  timecodeScaleNs: number = DEFAULT_TIMECODE_SCALE_NS
):
  | { payload: Uint8Array; durationMs?: number; missingBytes?: number }
  | undefined {
  for (let offset = 0; offset <= 7; offset++) {
    const id = readVint(window, offset, true);
    const size = id && readVint(window, offset + id.length);
    if (!id || !size) continue;
    const start = offset + id.length + size.length;
    const end = Math.min(start + size.value, window.length);
    const missing = start + size.value - end;
    const cut = missing > 0 && { missingBytes: missing };
    if (id.value === ID.simpleBlock) {
      const payload = blockPayload(window.subarray(start, end), trackNumber);
      if (payload) return { payload, ...cut };
    } else if (id.value === ID.blockGroup) {
      let payload: Uint8Array | undefined;
      let durationMs: number | undefined;
      for (const f of children(window, start, end)) {
        if (f.id === ID.block)
          payload = blockPayload(window.subarray(f.start, f.end), trackNumber);
        else if (f.id === ID.blockDuration)
          durationMs = ticksToMs(uint(window, f), timecodeScaleNs);
      }
      if (payload)
        return {
          payload,
          ...(durationMs !== undefined && { durationMs }),
          ...cut,
        };
    }
  }
  return undefined;
}
