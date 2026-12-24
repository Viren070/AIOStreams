/**
 * Helpers that apply anime-database knowledge to a parsed Stremio id, in place.
 */
import { precedingEpisodes } from './episode-numbers.js';
import {
  getExternalEntryEpisode,
  usesTvdbSeasonRule,
} from './episode-coordinates.js';
import type { ParsedId } from '../utils/id-parser.js';
import { createLogger } from '../logging/logger.js';
import { AnimeSeason, type AnimeEntry, type TmdbHints } from './types.js';

const logger = createLogger('anime-database:enrich');

/** Legacy records can identify a TV mapping by its season coordinates. */
export function isTvTmdbMapping(mapping: TmdbHints | undefined): boolean {
  if (mapping?.type !== undefined) return mapping.type === 'tv';
  return mapping?.seasonNumber != null || mapping?.seasonId != null;
}

/** Id types whose episode numbers count within the anime entry. */
const ENTRY_EPISODE_ID_TYPES = ['malId', 'kitsuId', 'anilistId', 'anidbId'];

/**
 * Extract a season number from any anime synonym matching `Season N` or `S N`.
 * Returns the captured number as a string.
 */
export function getSeasonFromSynonyms(
  synonyms: readonly string[]
): string | undefined {
  const re = /(?:season|s)\s(\d+)/i;
  for (const s of synonyms) {
    const m = s.match(re);
    if (m) return m[1].toString().trim();
  }
  return undefined;
}

/**
 * Mutate `parsedId` so its `season` / `episode` reflect the best available
 * mapping from the anime database for the underlying id system.
 */
export function enrichParsedIdWithAnimeEntry(
  parsedId: ParsedId,
  animeEntry: AnimeEntry
): void {
  const original = { season: parsedId.season, episode: parsedId.episode };
  let enriched = false;

  const imdbId = animeEntry.mappings?.imdbId;
  let episodeOffsetApplied = false;

  // Per-cour episode-range mapping for split-season anime via Anime-Lists XML.
  if (
    parsedId.episode &&
    ENTRY_EPISODE_ID_TYPES.includes(parsedId.type) &&
    animeEntry.episodeMappings &&
    animeEntry.episodeMappings.length > 0
  ) {
    const episodeNum = Number(parsedId.episode);
    const mapping = animeEntry.episodeMappings.find(
      (m) =>
        m.start !== undefined &&
        m.end !== undefined &&
        episodeNum >= m.start &&
        episodeNum <= m.end
    );

    if (mapping) {
      const mappedSeason = mapping.tvdbSeason;
      const shouldApplyEpisodeOffset = imdbId && ['tt1528406'].includes(imdbId);

      if (
        mappedSeason &&
        shouldApplyEpisodeOffset &&
        mapping.offset !== undefined
      ) {
        parsedId.season = mappedSeason.toString();
        parsedId.episode = (episodeNum + mapping.offset).toString();
        enriched = true;
        episodeOffsetApplied = true;
        logger.debug(
          {
            id: `${parsedId.type}:${parsedId.value}`,
            originalEpisode: episodeNum,
            mappedSeason: parsedId.season,
            mappedEpisode: parsedId.episode,
            ...mapping,
          },
          'applied episode mapping'
        );
      }
    }
  }

  if (!parsedId.season) {
    parsedId.season =
      animeEntry.imdb?.seasonNumber?.toString() ??
      (typeof animeEntry.tvdb?.seasonNumber === 'number'
        ? animeEntry.tvdb.seasonNumber.toString()
        : undefined) ??
      animeEntry.trakt?.seasonNumber?.toString() ??
      getSeasonFromSynonyms(animeEntry.synonyms ?? []) ??
      animeEntry.tmdb?.seasonNumber?.toString();

    if (parsedId.season) enriched = true;
  }

  // Apply the fromEpisode offset only if the per-cour episodeMappings pass
  // didn't already shift the episode.
  if (
    parsedId.episode &&
    ENTRY_EPISODE_ID_TYPES.includes(parsedId.type) &&
    !episodeOffsetApplied
  ) {
    const fromEpisode =
      animeEntry.imdb?.fromEpisode ?? animeEntry.tvdb?.fromEpisode;
    if (fromEpisode && fromEpisode !== 1) {
      parsedId.episode = (
        fromEpisode +
        Number(parsedId.episode) -
        1
      ).toString();
      enriched = true;
    }
  }

  if (enriched) {
    logger.debug(
      {
        original: `${parsedId.type}:${parsedId.value}${original.season ? `:${original.season}` : ''}${original.episode ? `:${original.episode}` : ''}`,
        enriched: `${parsedId.type}:${parsedId.value}${parsedId.season ? `:${parsedId.season}` : ''}${parsedId.episode ? `:${parsedId.episode}` : ''}`,
      },
      'enriched anime ID'
    );
  }
}

/** The IMDb show an id's enriched season and episode are numbered in. */
export function getEnrichedImdbId(
  parsedId: ParsedId,
  entry: AnimeEntry | null
): string | undefined {
  if (ENTRY_EPISODE_ID_TYPES.includes(parsedId.type) && entry?.imdb?.id) {
    return entry.imdb.id;
  }
  return entry?.mappings?.imdbId?.toString();
}

type SeasonCounts = { season_number: number; episode_count: number }[];

/** An IMDb-numbered or enriched episode counted from the entry's first. */
function getEntryEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry,
  seasons: SeasonCounts
): number | undefined {
  const start =
    entry.imdb?.seasonNumber ??
    entry.tvdb?.seasonNumber ??
    entry.trakt?.seasonNumber ??
    entry.tmdb?.seasonNumber;
  if (!start || !parsedId.season || !parsedId.episode) return undefined;
  const season = Number(parsedId.season);
  const episode = Number(parsedId.episode);

  // Same-season enrichment needs only the entry offset, even without counts.
  const before =
    season === start ? 0 : precedingEpisodes(seasons, start, season);
  if (before === undefined) return getExternalEntryEpisode(parsedId, entry);
  const from =
    (parsedId.type === 'imdbId'
      ? entry.imdb?.seasonNumber != null
        ? entry.imdb.fromEpisode
        : undefined
      : (entry.imdb?.fromEpisode ?? entry.tvdb?.fromEpisode)) ?? 1;
  const offset =
    from > 1 && (season > start || (season === start && episode >= from))
      ? from - 1
      : 0;
  return before + episode - offset;
}

function getProviderEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry | null,
  seasons: SeasonCounts,
  hints: { seasonNumber?: number | 'a' | null; fromEpisode?: number | null }
): { seasonNumber: number; episodeNumber: number } {
  const season = Number(parsedId.season);
  let episodeNumber = Number(parsedId.episode);
  if (!entry) return { seasonNumber: season, episodeNumber };
  const seasonNumber =
    typeof hints.seasonNumber === 'number' ? hints.seasonNumber : season;
  const fromEpisode = hints.fromEpisode ?? undefined;
  if (seasonNumber !== season) {
    const local =
      parsedId.type === 'imdbId' ||
      ENTRY_EPISODE_ID_TYPES.includes(parsedId.type)
        ? (getEntryEpisode(parsedId, entry, seasons) ?? episodeNumber)
        : episodeNumber;
    episodeNumber = (fromEpisode ?? 1) + local - 1;
  } else if (fromEpisode && episodeNumber < fromEpisode) {
    episodeNumber = fromEpisode + episodeNumber - 1;
  }
  return { seasonNumber, episodeNumber };
}

export function getTmdbEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry | null,
  seasons: SeasonCounts
): { seasonNumber: number; episodeNumber: number } {
  return getProviderEpisode(parsedId, entry, seasons, entry?.tmdb ?? {});
}

const SEASON_START_MONTH: Record<string, number> = {
  [AnimeSeason.WINTER]: 0,
  [AnimeSeason.SPRING]: 3,
  [AnimeSeason.SUMMER]: 6,
  [AnimeSeason.FALL]: 9,
};

/**
 * Whether `date` falls in the cour an entry's anime season names, allowing
 * for early premieres and cours that run on.
 */
export function airsInAnimeSeason(
  date: string | undefined,
  animeSeason: AnimeEntry['animeSeason']
): boolean {
  if (!date || !animeSeason?.year) return false;
  const month = SEASON_START_MONTH[animeSeason.season];
  if (month === undefined) return false;
  const aired = new Date(date).getTime();
  if (Number.isNaN(aired)) return false;
  const start = Date.UTC(animeSeason.year, month, 1);
  const days = (aired - start) / (24 * 60 * 60 * 1000);
  return days >= -45 && days <= 135;
}

/**
 * The requested episode as TVDB numbers it, when TVDB counts this cour in a
 * season of its parent show. Only a different season is returned: within the
 * requested season the two numberings cannot be told apart.
 */
export function getTvdbEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry | null,
  seasons: SeasonCounts
): { seasonNumber: number; episodeNumber: number } | undefined {
  if (typeof entry?.tvdb?.seasonNumber !== 'number') return undefined;
  if (!parsedId.season || !parsedId.episode) return undefined;
  const season = Number(parsedId.season);
  // specials numbering differs everywhere, so a mapping there can't be trusted
  if (season < 1 || entry.tvdb.seasonNumber < 1) return undefined;
  if (
    entry.tvdb.seasonNumber === season ||
    parsedId.type === 'thetvdbId' ||
    usesTvdbSeasonRule(parsedId, entry)
  )
    return undefined;
  return getProviderEpisode(parsedId, entry, seasons, entry.tvdb);
}
