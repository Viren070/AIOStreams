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

/** For each distinct name, the positions of the patterns it matches, in order. */
export async function matchPatterns(
  patterns: RegExp[],
  names: Iterable<string>
) {
  const found = new Map<string, number[]>();
  const wanted = [...new Set(names)];
  let sliceStart = performance.now();
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const chunk = wanted.slice(i, i + CHUNK);
    const matches =
      wanted.length >= MIN_NAMES
        ? await offload('matchPatterns', { patterns, names: chunk })
        : undefined;
    if (matches) {
      chunk.forEach((name, at) => found.set(name, matches[at]));
      continue;
    }
    for (const name of chunk) {
      const hits: number[] = [];
      for (let j = 0; j < patterns.length; j++) {
        if (performance.now() - sliceStart >= SLICE_MS) {
          await breathe();
          sliceStart = performance.now();
        }
        const regex = patterns[j];
        if (!patternBlocked(regex) && regexTest(regex, name)) hits.push(j);
      }
      found.set(name, hits);
    }
  }
  return { found, complete: !patterns.some(patternBlocked) };
}
