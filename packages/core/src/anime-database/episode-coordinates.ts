import type { ParsedId } from '../utils/id-parser.js';
import type { AnimeEntry } from './types.js';

/** Read numeric coordinates without turning null/blank or 'a' into season zero. */
export function readEpisodeCoordinate(value: unknown): number | undefined {
  if (
    typeof value !== 'number' &&
    (typeof value !== 'string' || !/^\d+$/.test(value.trim()))
  )
    return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : undefined;
}

/** Whether the request supplies episode coordinates in a TV provider's scheme. */
export function hasExternalEpisodeCoordinates(id: ParsedId): boolean {
  return (
    !!id.season &&
    !!id.episode &&
    ['imdbId', 'thetvdbId', 'themoviedbId'].includes(id.type)
  );
}

/**
 * Translate an external episode via the entry's source and target starts.
 * Seasonless anime IDs are deliberately left to their existing enrichment path.
 * Undefined means the available hints cannot describe the requested coordinates.
 */
export function mapExternalEpisodeToTmdb(
  id: ParsedId,
  entry: AnimeEntry
): { seasonNumber: number; episodeNumber: number } | undefined {
  if (!hasExternalEpisodeCoordinates(id)) return undefined;
  const season = Number(id.season);
  const episode = Number(id.episode);
  if (!Number.isInteger(season) || !Number.isInteger(episode) || episode < 1) {
    return undefined;
  }
  // Explicit TMDB requests already use the destination's coordinates.
  if (id.type === 'themoviedbId') {
    return { seasonNumber: season, episodeNumber: episode };
  }
  return translateEpisode(id, entry, 'tmdb');
}

export function mapExternalEpisodeToTvdb(id: ParsedId, entry: AnimeEntry) {
  // Native TVDB coordinates and specials keep their original lookup.
  if (id.type === 'thetvdbId' || !(Number(id.season) > 0)) return undefined;
  // An IMDb request can already be in TVDB aired order. Translating
  // through the entry start would turn S02E19 into S01E92.
  if (usesTvdbSeasonRule(id, entry))
    return {
      seasonNumber: Number(id.season),
      episodeNumber: Number(id.episode),
    };
  const mapped = translateEpisode(id, entry, 'tvdb');
  return mapped?.seasonNumber ? mapped : undefined;
}

function translateEpisode(
  id: ParsedId,
  entry: AnimeEntry,
  provider: 'tmdb' | 'tvdb'
) {
  const localEpisode = getExternalEntryEpisode(id, entry);
  if (localEpisode === undefined) return undefined;
  // A provider may split an entry over several seasons. Prefer its exact
  // range to the starting season, and reject ambiguous translations.
  const key = provider === 'tmdb' ? 'tmdbSeason' : 'tvdbSeason';
  let exact: { seasonNumber: number; episodeNumber: number } | undefined;
  for (const rule of entry.episodeMappings ?? []) {
    const seasonNumber = rule[key];
    if (
      !seasonNumber ||
      !Number.isSafeInteger(seasonNumber) ||
      seasonNumber < 1
    )
      continue;
    const episodeNumber = localEpisode + (rule.offset ?? 0);
    if (
      mappedEntryEpisode([rule], seasonNumber, episodeNumber, key) !==
      localEpisode
    )
      continue;
    if (
      exact &&
      (exact.seasonNumber !== seasonNumber ||
        exact.episodeNumber !== episodeNumber)
    )
      return undefined;
    exact = { seasonNumber, episodeNumber };
  }
  if (exact)
    return mappedEntryEpisode(
      entry.episodeMappings,
      exact.seasonNumber,
      exact.episodeNumber,
      key
    ) === localEpisode
      ? exact
      : undefined;

  const target = entry[provider];
  const targetSeason = readEpisodeCoordinate(target?.seasonNumber);
  const targetStart = readEpisodeCoordinate(target?.fromEpisode ?? 1);
  if (targetSeason === undefined || !targetStart) return undefined;
  return {
    seasonNumber: targetSeason,
    episodeNumber: localEpisode + targetStart - 1,
  };
}

export function usesTvdbSeasonRule(id: ParsedId, entry: AnimeEntry): boolean {
  return (
    id.type === 'imdbId' &&
    Number(id.season) > 0 &&
    readEpisodeCoordinate(entry.imdb?.seasonNumber) !== Number(id.season) &&
    mappedEntryEpisode(
      entry.episodeMappings,
      Number(id.season),
      Number(id.episode)
    ) !== undefined
  );
}

// Selection and translation must agree on the same bounded provider rule.
export function mappedEntryEpisode(
  mappings: AnimeEntry['episodeMappings'],
  season: number,
  episode: number,
  provider: 'tvdbSeason' | 'tmdbSeason' = 'tvdbSeason'
): number | undefined {
  if (!Number.isSafeInteger(episode) || episode < 1) return undefined;
  let result: number | undefined;
  for (const mapping of mappings ?? []) {
    const { start, end, offset = 0 } = mapping;
    if (
      mapping.anidbSeason !== 1 ||
      mapping[provider] !== season ||
      mapping.episodes ||
      start === undefined ||
      end === undefined ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      !Number.isSafeInteger(offset) ||
      start < 1 ||
      end < start
    )
      continue;
    const first = start + offset;
    const last = end + offset;
    if (
      !Number.isSafeInteger(first) ||
      !Number.isSafeInteger(last) ||
      first < 1 ||
      episode < first ||
      episode > last
    )
      continue;
    const local = episode - offset;
    if (result !== undefined && result !== local) return undefined;
    result = local;
  }
  return result;
}

/** Episode within the selected anime entry, for external season/episode requests. */
export function getExternalEntryEpisode(
  id: ParsedId,
  entry: AnimeEntry
): number | undefined {
  if (!hasExternalEpisodeCoordinates(id)) return undefined;
  const season = Number(id.season);
  const episode = Number(id.episode);
  if (!Number.isInteger(season) || !Number.isInteger(episode) || episode < 1) {
    return undefined;
  }
  // An IMDb ID may be served by a catalog using TVDB seasons (e.g. S17 for
  // Bleach). Prefer a matching IMDb hint; otherwise require a matching TVDB
  // season rather than applying the offset from an unrelated IMDb season.
  const source =
    id.type === 'themoviedbId'
      ? readEpisodeCoordinate(entry.tmdb?.seasonNumber) === season
        ? entry.tmdb
        : undefined
      : id.type === 'imdbId' &&
          readEpisodeCoordinate(entry.imdb?.seasonNumber) === season
        ? entry.imdb
        : readEpisodeCoordinate(entry.tvdb?.seasonNumber) === season
          ? entry.tvdb
          : undefined;
  if (!source) {
    if (season > 0 && (id.type === 'thetvdbId' || id.type === 'themoviedbId'))
      return mappedEntryEpisode(
        entry.episodeMappings,
        season,
        episode,
        id.type === 'themoviedbId' ? 'tmdbSeason' : 'tvdbSeason'
      );
    return id.type === 'imdbId' &&
      season > 0 &&
      !entry.imdb?.nonImdbEpisodes?.length
      ? mappedEntryEpisode(entry.episodeMappings, season, episode)
      : undefined;
  }
  const sourceStart = readEpisodeCoordinate(source.fromEpisode ?? 1);
  if (
    !Number.isInteger(sourceStart) ||
    sourceStart === undefined ||
    sourceStart < 1 ||
    episode < sourceStart
  ) {
    return undefined;
  }
  // Non-IMDb episodes require a non-linear mapping, not a simple offset.
  if (source === entry.imdb && entry.imdb?.nonImdbEpisodes?.length) {
    return undefined;
  }
  return episode - sourceStart + 1;
}
