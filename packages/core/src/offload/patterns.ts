import { offload } from './index.js';

/** Fewer than this are tested faster than they can be handed over. */
const MIN_NAMES = 20;
/** Small enough that jobs from other requests get their turn. */
const CHUNK = 100;

/**
 * Tests names against patterns in the worker: for each name, the positions of
 * the patterns it matches, in order. Any name it did not reach is left out.
 */
export async function matchPatterns(
  patterns: string[],
  names: Iterable<string>
): Promise<Map<string, number[]>> {
  const found = new Map<string, number[]>();
  const wanted = [...new Set(names)];
  if (wanted.length < MIN_NAMES) return found;
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const chunk = wanted.slice(i, i + CHUNK);
    const matches = await offload('matchPatterns', { patterns, names: chunk });
    if (!matches) break;
    chunk.forEach((name, at) => found.set(name, matches[at]));
  }
  return found;
}
