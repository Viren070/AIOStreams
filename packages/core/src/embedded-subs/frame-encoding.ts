import { inflateSync } from 'node:zlib';
import type { FrameEncoding } from './matroska.js';

// A subtitle line is a few hundred bytes; the cap keeps a crafted frame from inflating without bound
const MAX_FRAME_BYTES = 256 * 1024;

/** The plain frame of a block payload; undefined when it can't be decoded. */
export function decodeFrame(
  encoding: FrameEncoding | undefined,
  payload: Uint8Array
): Uint8Array | undefined {
  if (!encoding) return payload;
  if (encoding.kind === 'header-strip') {
    const frame = new Uint8Array(encoding.header.length + payload.length);
    frame.set(encoding.header);
    frame.set(payload, encoding.header.length);
    return frame;
  }
  if (encoding.kind !== 'zlib') return undefined;
  try {
    return new Uint8Array(
      inflateSync(payload, { maxOutputLength: MAX_FRAME_BYTES })
    );
  } catch {
    return undefined;
  }
}
