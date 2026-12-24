import type { ParsedStream } from '../db/schemas.js';
import { regexTest } from '../utils/regex.js';
import { breathe, offload, patternBlocked } from './index.js';

const MIN_NAMES = 20;
const CHUNK = 100;
const SLICE_MS = 8;

export function streamAttributes(stream: ParsedStream) {
  return [
    stream.filename,
    stream.parsedFile?.releaseGroup,
    stream.indexer,
    stream.folderName,
  ];
}

/**
 * For each distinct name, the positions of the patterns it matches, in order.
 * `skipped` holds those that were too slow to test, so they say nothing.
 */
export async function matchPatterns(
  patterns: RegExp[],
  names: Iterable<string>
) {
  const found = new Map<string, number[]>();
  const skipped = new Set<number>();
  const noteSkipped = () =>
    patterns.forEach((p, i) => patternBlocked(p) && skipped.add(i));
  const wanted = [...new Set(names)];
  let sliceStart = performance.now();
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const chunk = wanted.slice(i, i + CHUNK);
    noteSkipped();
    const matches =
      wanted.length >= MIN_NAMES
        ? await offload('matchPatterns', { patterns, names: chunk })
        : undefined;
    noteSkipped();
    if (matches) {
      chunk.forEach((name, at) => found.set(name, matches[at]));
      continue;
    }
    for (const name of chunk) {
      const hits: number[] = [];
      for (let j = 0; j < patterns.length; j++) {
        if (performance.now() - sliceStart >= SLICE_MS) {
          await breathe();
          noteSkipped();
          sliceStart = performance.now();
        }
        const regex = patterns[j];
        if (!skipped.has(j) && regexTest(regex, name)) hits.push(j);
      }
      found.set(name, hits);
    }
  }
  return { found, skipped };
}
