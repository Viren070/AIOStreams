import type { ParsedId } from '../utils/id-parser.js';
import type { AnimeEntry } from './types.js';
import {
  getExternalEntryEpisode,
  mappedEntryEpisode,
  readEpisodeCoordinate,
} from './episode-coordinates.js';

type Counts = { season_number: number; episode_count: number }[];

export interface EpisodeNumbers {
  absoluteEpisode?: number;
  relativeAbsoluteEpisode?: number;
  /** A series-wide number suitable for comparing dual-number anime files. */
  animeAbsoluteEpisode?: number;
}

/** Require a complete, unique prefix, independent of ordering and specials.
 * A direct entry start can anchor a new season missing from the catalog. */
export function precedingEpisodes(
  seasons: Counts,
  start: number,
  season: number,
  anchored = false
): number | undefined {
  if (
    !Number.isSafeInteger(start) ||
    start < 1 ||
    !Number.isSafeInteger(season) ||
    season < start
  )
    return undefined;
  const seen = new Set<number>();
  let total = 0;
  for (const { season_number: number, episode_count: count } of seasons) {
    if (number < start || number > season) continue;
    if (!Number.isSafeInteger(number) || seen.has(number)) return undefined;
    seen.add(number);
    if (number === season) continue;
    if (!Number.isSafeInteger(count) || count < 1) return undefined;
    total += count;
  }
  if (!seen.delete(season) && !anchored) return undefined;
  return seen.size === season - start && Number.isSafeInteger(total)
    ? total
    : undefined;
}

export function resolveAnimeEpisodes(
  id: ParsedId,
  entry: AnimeEntry,
  seasons: Counts = [],
  requested?: number,
  continuous = false
): EpisodeNumbers {
  const season = readEpisodeCoordinate(id.season);
  const episode = readEpisodeCoordinate(id.episode);
  const local = requested ?? getExternalEntryEpisode(id, entry);
  if (!season || !episode) return { relativeAbsoluteEpisode: local };

  const start = readEpisodeCoordinate(
    entry.imdb?.seasonNumber ??
      entry.tvdb?.seasonNumber ??
      entry.trakt?.seasonNumber ??
      entry.tmdb?.seasonNumber
  );
  const root =
    start === 1 &&
    (entry.imdb?.fromEpisode ??
      entry.tvdb?.fromEpisode ??
      entry.tmdb?.fromEpisode ??
      1) === 1;
  const native = id.type === 'thetvdbId' || id.type === 'themoviedbId';
  const range =
    native || id.type === 'imdbId'
      ? mappedEntryEpisode(
          entry.episodeMappings,
          season,
          episode,
          id.type === 'themoviedbId' ? 'tmdbSeason' : 'tvdbSeason'
        )
      : undefined;
  const anchored = start === season && local !== undefined;
  const prefix = precedingEpisodes(seasons, 1, season, anchored);
  const partPrefix =
    start &&
    (start === 1
      ? prefix
      : precedingEpisodes(seasons, start, season, anchored));
  const row = seasons.find((s) => s.season_number === season);
  const overflow = !!row && episode > row.episode_count;
  const omissions =
    id.type === 'imdbId' && !overflow && !continuous
      ? entry.imdb?.nonImdbEpisodes
      : undefined;
  const adjust = (n: number) =>
    n + (omissions?.filter((ep) => ep < n).length ?? 0);
  let absolute = continuous
    ? episode
    : prefix === undefined
      ? undefined
      : adjust(prefix + episode);
  const relative =
    local ??
    (partPrefix && !continuous ? adjust(partPrefix + episode) : undefined);

  // An entry-local number is global only if the entry starts with the show.
  // Native bounded rules take precedence over another provider's season table.
  const mapped = root && range !== undefined && local === range;
  const entryId = ['malId', 'kitsuId', 'anidbId', 'anilistId'].includes(
    id.type
  );
  const direct = entryId && root && season === 1;
  if (mapped && (native || absolute === undefined)) absolute = range;
  if (direct) absolute = requested ?? episode;

  const reliableTable =
    row &&
    Number.isSafeInteger(row.episode_count) &&
    !overflow &&
    (!root || range === undefined || range === absolute);
  const verified =
    direct ||
    (mapped && (native || range === absolute)) ||
    reliableTable ||
    continuous;
  return {
    absoluteEpisode: absolute,
    relativeAbsoluteEpisode: relative,
    animeAbsoluteEpisode: verified ? absolute : undefined,
  };
}
