import {
  BaseDebridAddon,
  BaseDebridConfig,
  BaseDebridConfigSchema,
  SearchMetadata,
} from '../base/debrid.js';
import {
  createLogger,
  getTimeTakenSincePoint,
  ParsedId,
} from '../../utils/index.js';
import { config as appConfig } from '../../config/index.js';
import KnabenAPI, { KnabenCategory, knabenApiUrl } from './api.js';
import type { KnabenSearchHit } from './api.js';
import { NZB, Torrent } from '../../debrid/utils.js';
import {
  extractInfoHashFromMagnet,
  extractTrackersFromMagnet,
  validateInfoHash,
} from '../utils/debrid.js';
import { createQueryLimit, getTitleLanguagesForUrl } from '../utils/general.js';

const logger = createLogger('knaben');

const hashOf = (hit: KnabenSearchHit) =>
  validateInfoHash(
    hit.hash ??
      (hit.magnetUrl ? extractInfoHashFromMagnet(hit.magnetUrl) : undefined)
  );

const BLACKLISTED_CATEGORIES = [
  KnabenCategory.AnimeLiterature,
  KnabenCategory.AnimeMusic,
  KnabenCategory.AnimeMusicVideo,
];

const MOVIE_CATEGORIES = [
  KnabenCategory.Movies,
  KnabenCategory.MoviesHD,
  KnabenCategory.MoviesSD,
  KnabenCategory.MoviesUHD,
  KnabenCategory.MoviesDVD,
  KnabenCategory.MoviesForeign,
  KnabenCategory.MoviesBollywood,
  KnabenCategory.Movies3D,
  KnabenCategory.MoviesOther,
];

const TV_CATEGORIES = [
  KnabenCategory.TV,
  KnabenCategory.TVHD,
  KnabenCategory.TVSD,
  KnabenCategory.TVUHD,
  KnabenCategory.TVDocumentary,
  KnabenCategory.TVForeign,
  KnabenCategory.TVSport,
  KnabenCategory.TVCartoon,
  KnabenCategory.TVOther,
];

const ANIME_CATEGORIES = [
  KnabenCategory.Anime,
  KnabenCategory.AnimeSubbed,
  KnabenCategory.AnimeDubbed,
  KnabenCategory.AnimeDualAudio,
  KnabenCategory.AnimeRaw,
  KnabenCategory.AnimeNonEnglishTranslated,
];

export class KnabenAddon extends BaseDebridAddon<BaseDebridConfig> {
  readonly id = 'knaben';
  readonly name = 'Knaben';
  readonly version = '1.0.0';
  readonly logger = logger;
  readonly api: KnabenAPI;

  constructor(userData: BaseDebridConfig, clientIp?: string) {
    super(userData, BaseDebridConfigSchema, clientIp);
    this.api = new KnabenAPI();
  }

  protected async _searchNzbs(_parsedId: ParsedId): Promise<NZB[]> {
    return [];
  }

  protected async _searchTorrents(parsedId: ParsedId): Promise<Torrent[]> {
    const queryLimit = createQueryLimit();
    let categories: number[] = [];
    const metadata = await this.getSearchMetadata();
    if (!metadata.primaryTitle) {
      return [];
    }

    const titleLanguages = getTitleLanguagesForUrl(knabenApiUrl, this.id);
    const queries = this.buildQueries(parsedId, metadata, { titleLanguages });

    if (queries.length === 0) {
      return [];
    }

    categories = [
      ...(parsedId.mediaType === 'movie' ? MOVIE_CATEGORIES : []),
      ...(parsedId.mediaType === 'series' || metadata.isAnime
        ? TV_CATEGORIES
        : []),
      ...(metadata.isAnime ? ANIME_CATEGORIES : []),
    ];

    logger.info(`Performing knaben search`, { queries, categories });

    const search = async (searchQueries: string[]) => {
      const searchPromises = searchQueries.map((q) =>
        queryLimit(async () => {
          const start = Date.now();
          const { hits } = await this.api.search({
            query: q,
            categories,
          });
          logger.info(
            `Knaben search for ${q} took ${getTimeTakenSincePoint(start)}`,
            {
              results: hits.length,
            }
          );
          return hits;
        })
      );

      const allResults = await Promise.all(searchPromises);
      return allResults
        .flat()
        .filter(
          (hit) =>
            !BLACKLISTED_CATEGORIES.some((category) =>
              hit.categoryId.includes(category)
            )
        );
    };

    let hits = await search(queries);
    hits =
      (await this.searchFallbackQueries(parsedId, metadata, hits, {
        search,
        nameOf: (hit) => hit.title,
        titleLanguages,
        tried: queries,
        isUsable: (hit) => !!(hashOf(hit) || hit.link),
      })) ?? hits;

    const seenTorrents = new Set<string>();
    const torrents: Torrent[] = [];
    for (const hit of hits) {
      const hash = hashOf(hit);
      if (!hash && !hit.link) {
        logger.warn(
          `Knaben search hit has no hash or download url: ${JSON.stringify(hit)}`
        );
        continue;
      }
      const key = hash ?? hit.link ?? '';
      if (seenTorrents.has(key)) {
        continue;
      }
      seenTorrents.add(key);
      let sources: string[] = [];
      if (hit.magnetUrl) {
        sources = extractTrackersFromMagnet(hit.magnetUrl);
      }
      const age = Math.floor(
        (Date.now() - new Date(hit.date).getTime()) / (1000 * 60 * 60)
      );
      torrents.push({
        hash: hash ?? undefined,
        downloadUrl: hit.link ?? undefined,
        sources,
        age,
        indexer: hit.tracker,
        seeders: hit.seeders,
        title: hit.title,
        size: hit.bytes,
        type: 'torrent',
      });
    }
    return torrents;
  }
}
