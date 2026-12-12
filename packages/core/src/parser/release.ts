import type { ParsedResult } from '@aiostreams/release-parser';
import {
  recoverAnimeRelease,
  type AnimeReleaseMetadata,
} from './anime-release.js';
import { technicalReleaseTag } from './release-tags.js';
import { decodeReleaseName, stripRepostSuffixes } from './title.js';

export interface ReleaseMetadata extends AnimeReleaseMetadata {
  mediaType?: string;
}

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const aliasKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[ ._:-]+/g, ' ');

// A naked group must identify subs/raws, rather than arbitrary leading words.
const groupPrefix =
  '(?:\\[([A-Za-z][A-Za-z0-9_-]{0,39})\\][ ._-]*|((?:[A-Za-z][A-Za-z0-9_-]{1,35}(?:Subs|Raws?)|(?:Subs|Raws?)[A-Za-z0-9_-]{2,35}))[ ._-]+)?';
const leadingReleaseGroup = new RegExp(`^${groupPrefix}`, 'i');
const datedMovieSuffix = new RegExp(
  String.raw`[ ._-]+(?:\(((?:19|20)\d{2})\)|((?:19|20)\d{2}))(?:[ ._-]+(?:${technicalReleaseTag}))*$`,
  'i'
);
const movieAliasKey = (title: string) =>
  title
    .toLowerCase()
    .replace(/&(?:amp|#0*38|#x0*26);/g, '&')
    .replaceAll('&', ' and ')
    .replace(/[ ._,:-]+/g, ' ')
    .trim();

/** With an explicit year and technical tail, compare the whole raw title. */
function recoverDatedMovieTitle(
  stem: string,
  parsed: ParsedResult,
  titles: string[]
): ParsedResult {
  if (!parsed.year || !parsed.title || parsed.episodes?.length) return parsed;

  const group = parsed.group;
  const tailGroup = group && stem.match(/-([a-z][a-z0-9]{1,39})$/i)?.[1];
  const names = [stem];
  if (
    group &&
    tailGroup &&
    tailGroup.toLowerCase() === group.toLowerCase() &&
    !/^(?:Sample|Trailer|Preview|Bonus|Extras?|Featurette|Clip)$/i.test(
      tailGroup
    )
  ) {
    names.push(stem.slice(0, -tailGroup.length - 1));
  }

  const keys = new Set<string>();
  for (const name of names) {
    const tail = datedMovieSuffix.exec(name);
    if (!tail || (tail[1] ?? tail[2]) !== parsed.year) continue;
    const rawTitle = name.slice(0, tail.index);
    keys.add(movieAliasKey(rawTitle));
    const prefix = leadingReleaseGroup.exec(rawTitle)?.[0];
    if (prefix) keys.add(movieAliasKey(rawTitle.slice(prefix.length)));
  }
  if (!keys.size) return parsed;

  const parsedKey = movieAliasKey(parsed.title);
  const aliases = titles.filter(
    (title) => title.trim().length >= 4 && keys.has(movieAliasKey(title))
  );
  const first = aliases[0];
  if (
    !first ||
    !parsedKey ||
    !movieAliasKey(first).startsWith(`${parsedKey} `) ||
    aliases.some((title) => movieAliasKey(title) !== movieAliasKey(first))
  )
    return parsed;

  return { ...parsed, title: first };
}

/**
 * Recover an entire known movie title, including numbers the parser called
 * episodes. The full name must be an exact alias with only recognised release
 * decorations. A dated title may also have a technical tail.
 * The caller explicitly identifies a movie request. Years/countries and the
 * shared parser result are left intact for the normal validation paths.
 */
export function recoverMovieRelease(
  name: string,
  parsed: ParsedResult,
  metadata?: ReleaseMetadata
): ParsedResult {
  if (
    metadata?.mediaType !== 'movie' ||
    !metadata.titles?.length ||
    parsed.seasons?.length ||
    parsed.volumes?.length ||
    parsed.date ||
    (parsed.episodes?.length ?? 0) > 1
  )
    return parsed;

  const stem = decodeReleaseName(name.split(/[\\/]/).pop() ?? name)
    .replace(/\.(?:mkv|mp4|avi|webm|m4v|ogm)$/i, '')
    .trim();
  const resolution = '(?:360|480|540|576|720|1080|1440|2160)p';
  const suffix = `(?:(?:[ ._-]+|(?<=[\\]\\)]))(?:${resolution}|\\(${resolution}\\)|\\[${resolution}\\]|\\[[a-fA-F0-9]{8}\\]|(?:19|20)\\d{2}))*`;
  const candidates: { title: string; group?: string }[] = [];
  for (const title of new Set(metadata.titles)) {
    if (title.trim().length < 4) continue;
    const pattern = title
      .trim()
      .split(/[ ._:-]+/)
      .map(escapeRegex)
      .join('[ ._:-]+');
    const match = stem.match(
      new RegExp(`^${groupPrefix}${pattern}${suffix}$`, 'i')
    );
    if (!match) continue;
    // Only clear an episode number that appears inside the exact movie title.
    if (
      parsed.episodes?.length &&
      !title
        .match(/\d+/g)
        ?.some((number) => Number(number) === parsed.episodes![0])
    )
      continue;
    candidates.push({ title, group: match[1] || match[2] || parsed.group });
  }
  const first = candidates[0];
  if (!first) {
    return recoverDatedMovieTitle(
      stripRepostSuffixes(stem),
      parsed,
      metadata.titles
    );
  }
  if (
    candidates.some(
      (candidate) => aliasKey(candidate.title) !== aliasKey(first.title)
    )
  )
    return parsed;
  return {
    ...parsed,
    title: first.title,
    episodes: [],
    episodeTitle: undefined,
    group: first.group,
  };
}

/** NZB discovery, filtering and playback use the same interpretation. */
export function recoverNzbRelease(
  name: string,
  parsed: ParsedResult,
  metadata?: ReleaseMetadata
): ParsedResult {
  return metadata?.mediaType === 'movie'
    ? recoverMovieRelease(name, parsed, metadata)
    : recoverAnimeRelease(name, parsed, metadata);
}
