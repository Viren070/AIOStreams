import { inflateSync } from 'node:zlib';
import type { FrameEncoding } from './matroska.js';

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
    return new Uint8Array(inflateSync(payload));
  } catch {
    return undefined;
  }
}
