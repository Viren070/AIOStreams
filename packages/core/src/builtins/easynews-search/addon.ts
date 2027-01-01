/**
 * Easynews Search Addon
 *
 * Provides NZB search results from Easynews for usenet-based debrid services.
 */

import { z } from 'zod';
import { ParsedId } from '../../utils/id-parser.js';
import {
  constants,
  createLogger,
  getTimeTakenSincePoint,
  normaliseParsedMediaInfo,
  normaliseAudioTags,
  normaliseEncode,
  normaliseResolution,
} from '../../utils/index.js';
import { config as appConfig } from '../../config/index.js';
import { NZB, Torrent } from '../../debrid/index.js';
import {
  BaseDebridAddon,
  BaseDebridConfigSchema,
  SearchMetadata,
} from '../base/debrid.js';
import { getTitleLanguagesForUrl } from '../utils/general.js';
import { getYearlessQueries } from '../utils/yearless.js';
import { hashNzbUrl } from '../../debrid/utils.js';
import EasynewsApi, {
  EasynewsApiError,
  EasynewsSearchItem,
  EasynewsSearchResult,
  EasynewsAuthSchema,
  EASYNEWS_BASE,
} from './api.js';
import { BuiltinProxy } from '../../proxy/builtin.js';

const logger = createLogger('easynews');

function easynewsAudioTag(acodec?: string, title?: string): string | undefined {
  const [tag] = normaliseAudioTags(acodec, undefined);
  if (tag === 'DTS' && title && /dts[\s._-]?(hd|x|es)\b/i.test(title)) {
    return undefined;
  }
  return tag;
}

function easynewsEncode(vcodec?: string): string | undefined {
  if (!vcodec) return undefined;
  return normaliseEncode({ codec: vcodec });
}

export const EasynewsSearchAddonConfigSchema = BaseDebridConfigSchema.extend({
  authentication: z.string(),
  paginate: z.boolean().default(false),
  apiVersion: z.enum(['2.0', '3.0']).default('3.0'),
  aiostreamsAuth: z.string().optional(), // Optional AIOStreams auth for rate limit bypass
});

export type EasynewsSearchAddonConfig = z.infer<
  typeof EasynewsSearchAddonConfigSchema
>;

/**
 * Easynews Search built-in addon
 */
export class EasynewsSearchAddon extends BaseDebridAddon<EasynewsSearchAddonConfig> {
  readonly id = 'easynews';
  readonly name = 'Easynews';
  readonly version = '1.0.0';
  readonly logger = logger;
  readonly auth: z.infer<typeof EasynewsAuthSchema>;
  readonly api: EasynewsApi;
  readonly encodedAiostreamsAuth?: string;

  constructor(config: EasynewsSearchAddonConfig, clientIp?: string) {
    super(config, EasynewsSearchAddonConfigSchema, clientIp);

    // Pre-encode aiostreamsAuth if provided (for static URLs)
    if (config.aiostreamsAuth) {
      this.encodedAiostreamsAuth = Buffer.from(config.aiostreamsAuth).toString(
        'base64url'
      );
    }

    if (
      config.services.some(
        (s) =>
          ![
            constants.TORBOX_SERVICE,
            constants.NZBDAV_SERVICE,
            constants.ALTMOUNT_SERVICE,
            constants.NNTP_SERVICE,
            constants.EASYNEWS_SERVICE,
            constants.STREMTHRU_NEWZ_SERVICE,
            constants.AIOSTREAMS_SERVICE,
          ].includes(s.id)
      )
    ) {
      throw new Error(
        'The Easynews addon only supports TorBox, NZB DAV, Altmount, Easynews, and NNTP services'
      );
    }

    const auth = EasynewsAuthSchema.parse(
      JSON.parse(Buffer.from(config.authentication, 'base64').toString())
    );
    this.auth = auth;

    this.api = new EasynewsApi(
      auth.username,
      auth.password,
      this.userData.apiVersion
    );
  }

  protected async _searchNzbs(parsedId: ParsedId): Promise<NZB[]> {
    // validate aiostreams auth if provided
    if (this.userData.aiostreamsAuth) {
      BuiltinProxy.validateAuth(this.userData.aiostreamsAuth);
    }
    const metadata = await this.getSearchMetadata();
    if (!metadata.primaryTitle) {
      return [];
    }

    const queries = this.buildQueries(parsedId, metadata, {
      addYear: parsedId.mediaType === 'movie',
      addSeasonEpisode: parsedId.mediaType === 'series',
      titleLanguages: getTitleLanguagesForUrl(EASYNEWS_BASE, this.id),
    });

    if (queries.length === 0) {
      return [];
    }

    let rateLimited = false;
    const runQueries = async (queryList: string[]) => {
      logger.info(`Performing Easynews search`, { queries: queryList });
      const searchPromises = queryList.map(async (query) => {
        const start = Date.now();
        try {
          const result = await this.api.search({
            query,
            paginate: this.userData.paginate,
          });
          logger.info(
            `Easynews search for "${query}" took ${getTimeTakenSincePoint(start)}`,
            { results: result.results.length }
          );
          return result;
        } catch (error) {
          if (error instanceof EasynewsApiError) {
            if (error.status === 429) rateLimited = true;
            if (error.status === 401) {
              throw error;
            }
            logger.error(`Easynews API error: ${error.message}`, {
              status: error.status,
            });
          } else {
            logger.error(
              `Easynews search error: ${error instanceof Error ? error.message : String(error)}`
            );
          }
          return null;
        }
      });

      return (await Promise.all(searchPromises)).filter(
        (r): r is EasynewsSearchResult => r !== null
      );
    };

    const validResults = await runQueries(queries);
    if (validResults.length === 0) {
      return [];
    }

    const resultItems = validResults.flatMap((r) => r.results);
    const uniqueInitialCount = new Set(resultItems.map((item) => item.hash))
      .size;
    const yearlessFallback = appConfig.builtins.scrape.yearlessMovieFallback;

    if (
      parsedId.mediaType === 'movie' &&
      metadata.year &&
      yearlessFallback.enabled &&
      !rateLimited &&
      uniqueInitialCount < yearlessFallback.resultThreshold
    ) {
      const yearlessQueries = getYearlessQueries(queries, metadata.year);

      if (yearlessQueries.length > 0) {
        logger.info(
          'Year-constrained Easynews movie search returned too few unique results; retrying without year',
          {
            uniqueResults: uniqueInitialCount,
            threshold: yearlessFallback.resultThreshold,
            queries: yearlessQueries,
          }
        );
        try {
          validResults.push(...(await runQueries(yearlessQueries)));
        } catch (error) {
          logger.warn(
            'Yearless movie fallback failed; keeping initial results',
            {
              error: error instanceof Error ? error.message : String(error),
            }
          );
        }
      }
    }

    // use download info from first successful result
    const downloadInfo = validResults[0].downloadInfo;
    const items = validResults.flatMap((r) => r.results);

    // Deduplicate by hash
    const seenHashes = new Set<string>();
    const uniqueItems: EasynewsSearchItem[] = [];
    for (const item of items) {
      if (!seenHashes.has(item.hash)) {
        seenHashes.add(item.hash);
        uniqueItems.push(item);
      }
    }

    // convert to NZB format
    const nzbs: NZB[] = uniqueItems.map((item) => {
      const nzbUrl = this.api.generateNzbUrl(
        item,
        appConfig.bootstrap.baseUrl,
        this.encodedAiostreamsAuth
      );
      const age = this.api.calculateAge(item.posted);
      const easynewsUrl = this.api.generateEasynewsDlUrl(item, downloadInfo);

      const audioTag = easynewsAudioTag(item.acodec, item.title);
      const hasLanguages = !!(item.audioLangs?.length || item.subLangs?.length);
      const parsedMediaInfo = normaliseParsedMediaInfo({
        mediaInfoQuality: hasLanguages ? 'indexer' : undefined,
        languages: item.audioLangs?.length ? item.audioLangs : undefined,
        subtitles: item.subLangs?.length ? item.subLangs : undefined,
        audioTags: audioTag ? [audioTag] : undefined,
        encode: easynewsEncode(item.vcodec),
        resolution: normaliseResolution(item.xres, item.yres),
        bitrate: item.bps,
        duration: item.duration,
      });

      return {
        confirmed: false,
        hash: hashNzbUrl(nzbUrl),
        nzb: nzbUrl,
        easynewsUrl,
        age,
        title: item.title,
        indexer: 'Easynews',
        size: item.size,
        type: 'usenet',
        parsedMediaInfo,
      };
    });

    logger.info(`Found ${nzbs.length} unique NZBs from Easynews`, {
      downloadInfo,
    });
    return nzbs;
  }

  /**
   * Search for torrents - not applicable for Easynews
   */
  protected async _searchTorrents(parsedId: ParsedId): Promise<Torrent[]> {
    return [];
  }
}

export default EasynewsSearchAddon;
