import { parseFileTags } from '../parser/file.js';
import {
  parseTorrentTitle,
  type ParsedResult,
} from '@aiostreams/release-parser';
import {
  deflateRecord,
  inflateRecord,
} from '../db/repositories/media-info-codec.js';
import { regexTest } from '../utils/regex.js';

/**
 * CPU-bound work that runs in the worker. Keep this module's imports light and
 * free of config, as the worker loads all of them.
 */
export const jobs = {
  parseTitles: (names: string[]) => names.map((n) => parseTorrentTitle(n)),
  parseFiles: (
    groups: { name: string; title?: ParsedResult; files: string[] }[]
  ) =>
    groups.map(({ name, title, files }) => {
      const parsed = title ?? parseTorrentTitle(name);
      return {
        title: title ? undefined : parsed,
        tags: files.map((file) => parseFileTags(file, parsed)),
      };
    }),
  inflateRecords: (packed: PackedBuffers) => unjoin(packed).map(inflateRecord),
  deflateRecords: (texts: string[]) => join(texts.map(deflateRecord)),
  /** For each name, the positions of the patterns it matches. */
  matchPatterns: ({
    patterns,
    names,
    progress,
  }: {
    patterns: (RegExp | null)[];
    names: string[];
    progress?: Int32Array;
  }) => {
    const matches = names.map((): number[] => []);
    for (let i = 0; i < patterns.length; i++) {
      const regex = patterns[i];
      if (!regex) continue;
      if (progress) {
        Atomics.store(progress, 1, performance.now());
        Atomics.store(progress, 0, i);
      }
      for (let j = 0; j < names.length; j++) {
        if (regexTest(regex, names[j])) matches[j].push(i);
      }
    }
    if (progress) Atomics.store(progress, 0, -1);
    return matches;
  },
};

export type Jobs = typeof jobs;
export type JobName = keyof Jobs;

/** Many buffers as one that can be transferred instead of copied. */
export interface PackedBuffers {
  bytes: Uint8Array<ArrayBuffer>;
  lengths: number[];
}

export function join(buffers: Uint8Array[]): PackedBuffers {
  const lengths = buffers.map((b) => b.length);
  // Not from Buffer's pool, which can't be transferred.
  const bytes = new Uint8Array(lengths.reduce((sum, n) => sum + n, 0));
  let at = 0;
  for (const buffer of buffers) {
    bytes.set(buffer, at);
    at += buffer.length;
  }
  return { bytes, lengths };
}

export function unjoin({ bytes, lengths }: PackedBuffers): Buffer[] {
  let at = 0;
  return lengths.map((length) => {
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset + at, length);
    at += length;
    return buffer;
  });
}

export function transferables(value: unknown): ArrayBuffer[] {
  const bytes = (value as PackedBuffers | undefined)?.bytes;
  return bytes instanceof Uint8Array ? [bytes.buffer] : [];
}
