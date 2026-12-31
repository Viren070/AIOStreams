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

    const titleLanguages = getTitleLanguagesForUrl(EASYNEWS_BASE, this.id);
    const queries = this.buildQueries(parsedId, metadata, {
      addYear: parsedId.mediaType === 'movie',
      addSeasonEpisode: parsedId.mediaType === 'series',
      titleLanguages,
    });

    if (queries.length === 0) {
      return [];
    }

    logger.info(`Performing Easynews search`, { queries });

    const isAuthError = (error: unknown) =>
      error instanceof EasynewsApiError && error.status === 401;
    const validResults: EasynewsSearchResult[] = [];
    const search = async (searchQueries: string[]) => {
      const searchPromises = searchQueries.map(async (query) => {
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
          if (isAuthError(error)) throw error;
          if (error instanceof EasynewsApiError) {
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

      const allResults = await Promise.all(searchPromises);

      const newResults = allResults.filter(
        (r): r is EasynewsSearchResult => r !== null
      );
      validResults.push(...newResults);
      return newResults.flatMap((r) => r.results);
    };

    let items = await search(queries);
    items =
      (await this.searchFallbackQueries(parsedId, metadata, items, {
        search,
        nameOf: (item) => item.title,
        titleLanguages,
        tried: queries,
        isFatal: isAuthError,
      })) ?? items;

    if (validResults.length === 0) {
      return [];
    }

    // use download info from first successful result
    const downloadInfo = validResults[0].downloadInfo;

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
