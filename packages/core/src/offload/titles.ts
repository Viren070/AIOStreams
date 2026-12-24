import { cacheParsedFile, hasParsedFile } from '../parser/file.js';
import {
  cacheParsedTitle,
  cachedTitle,
  parsedTitleCacheMaxEntries,
  stripRepostSuffixes,
  uncachedTitles,
} from '../parser/title.js';
import { offload } from './index.js';

/** Fewer than this parse faster than they can be handed over. */
const MIN_TITLES = 20;
/** Small enough that jobs from other requests get their turn. */
export const TITLE_BATCH_SIZE = 250;

/**
 * Parses names in the worker ahead of `parseTorrentTitleCached`, which then
 * finds them cached. Any it did not reach are parsed on use as before.
 */
export async function warmTitles(names: Iterable<string>): Promise<void> {
  const wanted = uncachedTitles(names);
  if (wanted.length < MIN_TITLES) return;
  for (let i = 0; i < wanted.length; i += TITLE_BATCH_SIZE) {
    const chunk = wanted.slice(i, i + TITLE_BATCH_SIZE);
    const parsed = await offload('parseTitles', chunk);
    if (!parsed) return;
    chunk.forEach((name, at) => cacheParsedTitle(name, parsed[at]));
  }
}

/** Several filenames can share a stripped title, but each has its own tags. */
export async function warmFiles(filenames: Iterable<string>): Promise<void> {
  const grouped = new Map<string, string[]>();
  const limit = parsedTitleCacheMaxEntries() / 2;
  let count = 0;
  for (const file of new Set(filenames)) {
    const name = stripRepostSuffixes(file);
    const title = cachedTitle(name);
    if (title && hasParsedFile(file, title)) continue;
    const files = grouped.get(name);
    if (files) files.push(file);
    else grouped.set(name, [file]);
    if (++count >= limit) break;
  }
  if (count < MIN_TITLES) return;
  const wanted = Array.from(grouped, ([name, files]) => ({
    name,
    files,
    title: cachedTitle(name),
  }));
  for (let i = 0; i < wanted.length; i += TITLE_BATCH_SIZE) {
    const groups = wanted.slice(i, i + TITLE_BATCH_SIZE);
    const results = await offload('parseFiles', groups);
    if (!results) return;
    groups.forEach(({ name, files, title }, at) => {
      const result = results[at];
      cacheParsedTitle(name, title ?? result.title!);
      const local = cachedTitle(name)!;
      files.forEach((file, j) => cacheParsedFile(file, local, result.tags[j]));
    });
  }
}
