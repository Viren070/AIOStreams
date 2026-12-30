import type { ParsedStream } from '../db/schemas.js';

/**
 * Copies streams for a speculative deduplication pass. Deduplicating records
 * metadata on, and merges parsed file fields into, the winner objects, so the
 * pass must not be handed the streams that later passes keep using. The
 * top-level object and `parsedFile` are copied because those are what a pass
 * assigns to.
 */
export function copyForEvaluation(streams: ParsedStream[]): ParsedStream[] {
  return streams.map((s) => ({
    ...s,
    parsedFile: s.parsedFile ? { ...s.parsedFile } : s.parsedFile,
  }));
}
