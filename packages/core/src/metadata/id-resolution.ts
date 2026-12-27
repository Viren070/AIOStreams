import { config as appConfig } from '../config/index.js';
import { createLogger } from '../utils/index.js';
import type { ParsedId } from '../utils/id-parser.js';
import type { AnimeEntry } from '../anime-database/types.js';
import {
  getEnrichedImdbId,
  isTvTmdbMapping,
} from '../anime-database/enrich.js';
import { IdMappingDataset } from './id-mappings.js';

const logger = createLogger('id-resolution');

export interface ResolvedIds {
  imdbId?: string;
  tmdbId?: number;
  tvdbId?: number;
}

export function resolveCrossProviderIds(
  parsedId: ParsedId,
  animeEntry: AnimeEntry | null,
  mediaType: 'movie' | 'series'
): ResolvedIds {
  let tmdbId =
    parsedId.type === 'themoviedbId'
      ? Number(parsedId.value)
      : animeEntry?.mappings?.themoviedbId &&
          !(mediaType === 'movie' && isTvTmdbMapping(animeEntry.tmdb))
        ? Number(animeEntry.mappings.themoviedbId)
        : undefined;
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

  // A movie mapping anchored on the IMDb ID is stronger than a legacy
  // anime mapping whose TMDB media type was never stored.
  const preferMovieMapping =
    mediaType === 'movie' &&
    parsedId.type !== 'themoviedbId' &&
    !!imdbId &&
    !!animeEntry &&
    !animeEntry.tmdb?.type;

  if (
    appConfig.metadata.idMappings.enabled &&
    (!imdbId || !tvdbId || !tmdbId || preferMovieMapping)
  ) {
    try {
      const mapped = IdMappingDataset.getInstance().resolve(mediaType, {
        imdbId,
        tvdbId,
        tmdbId: preferMovieMapping ? undefined : tmdbId,
      });
      imdbId = imdbId ?? mapped.imdbId;
      tvdbId = tvdbId ?? mapped.tvdbId;
      tmdbId = preferMovieMapping
        ? (mapped.tmdbId ?? tmdbId)
        : (tmdbId ?? mapped.tmdbId);
    } catch (error) {
      logger.debug(`ID mapping lookup failed for ${parsedId.fullId}: ${error}`);
    }
  }

  return { imdbId, tmdbId, tvdbId };
}
