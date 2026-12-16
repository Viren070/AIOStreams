import { cuesToSrt } from '../jellyfin/subtitles.js';
import {
  blockText,
  cuesFromBlocks,
  isCueIndexComplete,
  isTextSubtitle,
  matchesLanguage,
  preferFullTrack,
} from './domain.js';
import { decodeFrame } from './frame-encoding.js';
import {
  elementBody,
  findBlock,
  parseCues,
  parseInfo,
  parseTracks,
  readSegmentLayout,
} from './matroska.js';

/** Port: reads `length` bytes of the media file starting at `start` (fewer at EOF). */
export interface RangeReader {
  read(start: number, length: number): Promise<Uint8Array>;
}

export type ExtractOutcome =
  | { kind: 'subtitles'; srt: string; lines: number }
  | { kind: 'no-language' }
  | { kind: 'incomplete-index'; durationMs?: number }
  /** The track's blocks are encrypted or compressed in a way this reader doesn't decode. */
  | { kind: 'unsupported-encoding'; durationMs?: number };

const HEAD_BYTES = 64 * 1024;
const ELEMENT_HEADER_BYTES = 16;
const BLOCK_WINDOW_BYTES = 4096 + 8;
// The window starts 5 bytes after cluster start + relative position
const BLOCK_WINDOW_SKIP = 5;
// A text line never comes near this; a bigger claim is a misread header
const MAX_BLOCK_BYTES = 256 * 1024;
// Real Cues of a 2 h film are ~150 KB; anything bigger is a corrupt header
const MAX_INDEX_ELEMENT_BYTES = 8 * 1024 * 1024;
const DEFAULT_TIMECODE_SCALE_NS = 1_000_000;

/** Body of the element at `position`: one 16-byte header read, then one body read. */
async function readElementBody(
  reader: RangeReader,
  position: number
): Promise<Uint8Array | undefined> {
  const header = await reader.read(position, ELEMENT_HEADER_BYTES);
  let body: { headerLength: number; size: number };
  try {
    body = elementBody(header);
  } catch {
    return undefined;
  }
  if (body.size > MAX_INDEX_ELEMENT_BYTES) return undefined;
  return reader.read(position + body.headerLength, body.size);
}

/** Extracts the text subtitle track in `iso6392` (a full one over a forced one) as SRT; reads are sequential. */
export async function extractEmbeddedSubtitle(
  reader: RangeReader,
  iso6392: string
): Promise<ExtractOutcome> {
  // Read failures propagate: only an unparsable head means "no such track"
  const head = await reader.read(0, HEAD_BYTES);
  let layout: ReturnType<typeof readSegmentLayout>;
  try {
    layout = readSegmentLayout(head);
  } catch {
    return { kind: 'no-language' };
  }
  const { segmentStart, positions } = layout;
  if (positions.tracks === undefined) return { kind: 'no-language' };

  const infoBody =
    positions.info === undefined
      ? undefined
      : await readElementBody(reader, segmentStart + positions.info);
  const info = infoBody
    ? parseInfo(infoBody)
    : { timecodeScaleNs: DEFAULT_TIMECODE_SCALE_NS };

  const tracksBody = await readElementBody(
    reader,
    segmentStart + positions.tracks
  );
  const track = tracksBody
    ? preferFullTrack(
        parseTracks(tracksBody).filter(
          (t) =>
            t.kind === 'subtitle' &&
            isTextSubtitle(t.codecId) &&
            matchesLanguage(t.language, iso6392)
        )
      )
    : undefined;
  if (!track) return { kind: 'no-language' };

  const duration = info.durationMs !== undefined && {
    durationMs: info.durationMs,
  };
  if (track.encoding?.kind === 'unsupported') {
    return { kind: 'unsupported-encoding', ...duration };
  }
  const incomplete: ExtractOutcome = { kind: 'incomplete-index', ...duration };
  if (positions.cues === undefined) return incomplete;
  const cuesBody = await readElementBody(reader, segmentStart + positions.cues);
  if (!cuesBody) return incomplete;
  const cues = parseCues(cuesBody, track.number, info.timecodeScaleNs);
  if (!isCueIndexComplete(cues.length, info.durationMs)) return incomplete;

  const blocks: { timeMs: number; durationMs?: number; text: string }[] = [];
  for (const cue of cues) {
    const at =
      segmentStart +
      cue.clusterPosition +
      cue.relativePosition +
      BLOCK_WINDOW_SKIP;
    const find = async (length: number) =>
      findBlock(
        await reader.read(at, length),
        track.number,
        info.timecodeScaleNs
      );
    let block = await find(BLOCK_WINDOW_BYTES);
    // A block longer than the window is read again whole, never served cut
    if (block?.missingBytes) {
      const whole = BLOCK_WINDOW_BYTES + block.missingBytes;
      block = whole <= MAX_BLOCK_BYTES ? await find(whole) : undefined;
    }
    if (!block || block.missingBytes) continue;
    const frame = decodeFrame(track.encoding, block.payload);
    // A whole block that doesn't decode means the track isn't understood: no SRT with holes
    if (!frame) return { kind: 'unsupported-encoding', ...duration };
    blocks.push({
      timeMs: cue.timeMs,
      ...(block.durationMs !== undefined && { durationMs: block.durationMs }),
      text: blockText(track.codecId, frame),
    });
  }
  const subtitleCues = cuesFromBlocks(blocks);
  return {
    kind: 'subtitles',
    srt: cuesToSrt(subtitleCues),
    lines: subtitleCues.length,
  };
}
