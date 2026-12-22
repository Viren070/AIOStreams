import { cacheParsedTitle, uncachedTitles } from '../parser/title.js';
import { offload } from './index.js';

/** Fewer than this parse faster than they can be handed over. */
const MIN_TITLES = 20;
/** Small enough that jobs from other requests get their turn. */
const CHUNK = 250;

/**
 * Parses names in the worker ahead of `parseTorrentTitleCached`, which then
 * finds them cached. Any it did not reach are parsed on use as before.
 */
export async function warmTitles(names: Iterable<string>): Promise<void> {
  const wanted = uncachedTitles(names);
  if (wanted.length < MIN_TITLES) return;
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const chunk = wanted.slice(i, i + CHUNK);
    const parsed = await offload('parseTitles', chunk);
    if (!parsed) return;
    chunk.forEach((name, at) => cacheParsedTitle(name, parsed[at]));
  }
}
