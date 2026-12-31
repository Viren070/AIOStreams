import type { ParsedFile } from '../db/schemas.js';
import { foldTitleAccents } from './recovery-title.js';
import { technicalReleaseTag } from './release-tags.js';
import { decodeReleaseName, parseTorrentTitleCached } from './title.js';

type SeriesFields = Pick<
  ParsedFile,
  'title' | 'seasons' | 'episodes' | 'episodeTitle' | 'year' | 'date'
>;
interface SeriesRequest {
  titles: string[];
  season?: number;
  episode?: number;
  episodeTitles?: readonly { title: string }[];
}

// Keep word boundaries. A substring or a fuzzy title match cannot authorize recovery.
const key = (s: string) =>
  foldTitleAccents(s)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[ ._,:–—-]+/g, ' ')
    .trim();
// Index aliases once per metadata list, including joined hyphenated words.
const indexes = new WeakMap<string[], Map<string, string>>();
function seriesIndex(titles: string[]) {
  let index = indexes.get(titles);
  if (!index) {
    index = new Map();
    for (const title of titles) {
      index.set(key(title), title);
      if (title.includes('-'))
        index.set(key(title.replace(/(\p{L})-(?=\p{L})/gu, '$1')), title);
    }
    indexes.set(titles, index);
  }
  return index;
}

const coordinates = /[ ._-]s(\d{1,3})(?:e(\d{1,4}))?(?=[ ._-]|$)/i;
const technical = new RegExp(
  String.raw`[ ._-][[(]?(?:${technicalReleaseTag})(?=[ ._\])\-]|$)`,
  'i'
);
const yearToken = /(?<![\p{L}\d])(?:19|20)\d{2}(?![\p{L}\d])/gu;

/**
 * Only the original basename can establish which side of SxxEyy a tag belongs
 * to. Keep request-specific changes out of the shared filename parser cache.
 */
export function recoverSeriesRelease<T extends SeriesFields>(
  filename: string,
  parsed: T,
  request: SeriesRequest,
  folderName?: string
): T {
  if (
    !parsed.title ||
    parsed.date ||
    request.season == null ||
    parsed.seasons?.length !== 1 ||
    parsed.seasons[0] !== request.season ||
    (parsed.episodes?.length ?? 0) > 1
  )
    return parsed;

  const name = decodeReleaseName(filename.split(/[\\/]/).pop() ?? '')
    .replace(/\.(?:mkv|mp4|avi|webm|m4v|ogm)$/i, '')
    .replace(/^\[[a-z][a-z0-9_-]{0,39}\][ ._-]*/i, '');
  const marker = coordinates.exec(name);
  if (!marker || Number(marker[1]) !== request.season) return parsed;
  const episode = marker[2] ? Number(marker[2]) : undefined;
  if (
    episode !== parsed.episodes?.[0] ||
    (episode !== undefined && episode !== request.episode)
  )
    return parsed;
  const rest = name.slice(marker.index + marker[0].length);
  if (coordinates.test(rest) || /^[ ._-]*e\d+\b/i.test(rest)) return parsed;

  const head = name.slice(0, marker.index).replace(/[ ._-]+$/, '');
  const rawKey = key(head);
  const parsedKey = key(parsed.title);
  if (!parsedKey) return parsed;
  const date = head.match(/[ ._-]+(?:\(((?:19|20)\d\d)\)|((?:19|20)\d\d))$/);
  const datedKey =
    date && (date[1] ?? date[2]) === parsed.year
      ? key(head.slice(0, date.index))
      : undefined;
  const aliases = seriesIndex(request.titles);
  const knownKey = aliases.has(rawKey) ? rawKey : datedKey;
  if (!knownKey) return parsed;
  const known = aliases.get(knownKey);
  if (
    !known ||
    (knownKey !== parsedKey && !knownKey.startsWith(parsedKey + ' '))
  )
    return parsed;
  // Let reconcileParsedName handle a year stripped from the series name.
  // Restoring just the title here would leave its year as a release date.
  if (parsed.year && knownKey === parsedKey + ' ' + parsed.year) return parsed;
  const result = knownKey === parsedKey ? parsed : { ...parsed, title: known };

  if (episode === undefined || !request.episodeTitles?.length) return result;
  const boundary = rest.search(technical);
  const text = key(boundary < 0 ? rest : rest.slice(0, boundary));
  if (!/\p{L}/u.test(text)) return result;
  const expected = request.episodeTitles.find((t) => key(t.title) === text);
  if (!expected) return result;
  const previous = key(parsed.episodeTitle ?? '');
  if (previous && previous !== text && !text.startsWith(previous + ' '))
    return result;

  // A year outside the verified episode text may identify a remake. Never
  // drop it, replace it with the requested year, or consume a folder's year.
  const years = name.match(yearToken);
  const episodeYear =
    parsed.year &&
    text.split(' ').includes(parsed.year) &&
    years?.length === 1 &&
    years[0] === parsed.year;
  if (!episodeYear && (!previous || previous === text)) return result;
  // The merged parse prefers the file year. Fall back to the real folder
  // year if that field actually came from the episode name.
  const folderYear =
    episodeYear && folderName
      ? parseTorrentTitleCached(folderName).year
      : undefined;
  return {
    ...result,
    episodeTitle: expected.title,
    year: episodeYear ? folderYear : parsed.year,
  };
}
