import { config as appConfig } from '../config/index.js';
import { createLogger } from '../utils/index.js';
import type { ParsedId } from '../utils/id-parser.js';
import type { AnimeEntry } from '../anime-database/types.js';
import { getEnrichedImdbId } from '../anime-database/enrich.js';
import { IdMappingDataset } from './id-mappings.js';

const logger = createLogger('id-resolution');

export interface ResolvedIds {
  imdbId?: string;
  tmdbId?: number;
  tvdbId?: number;
}

function animeTmdbId(entry: AnimeEntry | null, mediaType: 'movie' | 'series') {
  // TMDB movie and TV IDs are separate namespaces. Only fall back to the
  // legacy single ID for records without any typed mapping.
  const { movieId, tvId } = entry?.tmdb ?? {};
  if (movieId !== undefined || tvId !== undefined) {
    return mediaType === 'movie' ? movieId : tvId;
  }
  const id = entry?.mappings?.themoviedbId;
  return id ? Number(id) : undefined;
}

export function resolveCrossProviderIds(
  parsedId: ParsedId,
  animeEntry: AnimeEntry | null,
  mediaType: 'movie' | 'series'
): ResolvedIds {
  let tmdbId =
    parsedId.type === 'themoviedbId'
      ? Number(parsedId.value)
      : animeTmdbId(animeEntry, mediaType);
  let imdbId =
    parsedId.type === 'imdbId'
      ? parsedId.value.toString()
      : getEnrichedImdbId(parsedId, animeEntry);
  let tvdbId =
    parsedId.type === 'thetvdbId'
      ? Number(parsedId.value)
      : animeEntry?.mappings?.thetvdbId && mediaType === 'series'
        ? Number(animeEntry.mappings.thetvdbId)
        : undefined;

  if (
    appConfig.metadata.idMappings.enabled &&
    (!imdbId || !tvdbId || !tmdbId)
  ) {
    try {
      const mapped = IdMappingDataset.getInstance().resolve(mediaType, {
        imdbId,
        tvdbId,
        tmdbId,
      });
      imdbId = imdbId ?? mapped.imdbId;
      tvdbId = tvdbId ?? mapped.tvdbId;
      tmdbId = tmdbId ?? mapped.tmdbId;
    } catch (error) {
      logger.debug(`ID mapping lookup failed for ${parsedId.fullId}: ${error}`);
    }
  }

  return { imdbId, tmdbId, tvdbId };
}
