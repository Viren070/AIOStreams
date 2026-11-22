import { z } from 'zod';
import {
  constants,
  createLogger,
  BuiltinServiceId,
  Env,
  appConfig,
  Cache,
  getSimpleTextHash,
  encryptString,
  toUrlSafeBase64,
  fromUrlSafeBase64,
  ParsedMediaInfo,
} from '../utils/index.js';
import { promises as fs } from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import {
  DebridFile,
  DebridDownload,
  PlaybackInfo,
  ServiceAuth,
  FileInfo,
  TitleMetadata,
} from './base.js';
import {
  normaliseTitle,
  preprocessTitle,
  titleMatch,
} from '../parser/utils.js';
import { normaliseCountryCode } from '../utils/countries.js';
import { partial_ratio } from 'fuzzball';
import { ParsedResult } from '@aiostreams/release-parser';
import { parseTorrentTitleCached } from '../parser/title.js';
import { unwrapProxyUrl } from '../proxy/token.js';
import { ServiceCapabilityToggles } from '../db/schemas.js';

const logger = createLogger('debrid');

/**
 * Clean an NZB URL by stripping query parameters, ampersand parameters, and fragments.
 */
export function cleanNzbUrl(url: string): string {
  let cleaned = url;
  const qIndex = cleaned.indexOf('?');
  if (qIndex !== -1) {
    cleaned = cleaned.substring(0, qIndex);
  } else {
    const aIndex = cleaned.indexOf('&');
    if (aIndex !== -1) {
      cleaned = cleaned.substring(0, aIndex);
    }
  }
  const hIndex = cleaned.indexOf('#');
  if (hIndex !== -1) {
    cleaned = cleaned.substring(0, hIndex);
  }
  return cleaned;
}

/**
 * Known NZB download URL shapes that have identifiers in query parameters.
 */
const NZB_URL_SHAPES: ReadonlyArray<{
  pathSuffix: string;
  /** Params retained in the hashed URL; all must be present for a match. */
  keep: readonly string[];
  matches?: (params: URLSearchParams) => boolean;
  /** The kept params stay the same from one search to the next. */
  stable: boolean;
}> = [
  {
    // newznab t=get / t=g requests. `t` is kept as part of the canonical form,
    // not because it identifies the release.
    pathSuffix: '/api',
    keep: ['t', 'id'],
    matches: (params) => ['get', 'g'].includes(params.get('t')!),
    stable: true,
  },
  // prowlarr nzb urls
  { pathSuffix: '/download', keep: ['link'], stable: false },
  { pathSuffix: '/getnzb', keep: ['id'], stable: true },
];

const md5 = (value: string): string =>
  createHash('md5').update(value).digest('hex');

/** The URL reduced to its identifying params, when it has a known shape. */
function shapeOf(url: string): { url: string; stable: boolean } | undefined {
  try {
    const u = new URL(url);
    const pathName = u.pathname.replace(/\/$/, '');
    for (const shape of NZB_URL_SHAPES) {
      if (!pathName.endsWith(shape.pathSuffix)) continue;
      if (shape.keep.some((key) => !u.searchParams.get(key))) continue;
      if (shape.matches && !shape.matches(u.searchParams)) continue;
      for (const key of Array.from(u.searchParams.keys())) {
        if (!shape.keep.includes(key)) {
          u.searchParams.delete(key);
        }
      }
      return { url: u.toString(), stable: shape.stable };
    }
  } catch {}
  return undefined;
}

function shapedNzbUrl(url: string): string | undefined {
  return shapeOf(url)?.url;
}

/**
 * The default hashes what our proxy fetches, so it survives proxy changes;
 * `clean: false` hashes the URL a remote service receives.
 */
export function hashNzbUrl(url: string, clean: boolean = true): string {
  if (clean) return canonicalNzbHash(url).hash;
  const shaped = shapedNzbUrl(url);
  return md5(shaped ?? url);
}

/**
 * {@link hashNzbUrl}'s default, and whether it names the NZB beyond one
 * search.
 */
export function canonicalNzbHash(url: string): {
  hash: string;
  stable: boolean;
} {
  const source = unwrapProxyUrl(url);
  const shape = shapeOf(source);
  return shape
    ? { hash: md5(shape.url), stable: shape.stable }
    : { hash: md5(cleanNzbUrl(source)), stable: false };
}

/** The hash a service that cleans the URL it is sent files the NZB under. */
export function sentNzbHash(url: string): string {
  return md5(shapedNzbUrl(url) ?? cleanNzbUrl(url));
}

/**
 * A Prowlarr result's hash: Prowlarr encrypts its download links afresh on
 * every search, while the indexer's guid for the release stays the same.
 */
export function prowlarrNzbHash(
  url: string,
  indexer: string,
  guid: string
): string {
  return md5(`${URL.parse(url)?.origin ?? ''}|${indexer}|${guid}`);
}

/**
 * Build the cache key used to store / look up NZB failover entries.
 */
export function buildFallbackKey(
  uuid: string | undefined,
  nzbUrl: string
): string {
  return getSimpleTextHash((uuid ?? '') + ':' + nzbUrl);
}

/**
 * Build a compact, deterministic key for DistributedLock and playback-link
 * cache lookups.  All absent values serialise to `-` so keys remain stable
 * across call sites.  The NZB URL is MD5-hashed before inclusion to keep the
 * key short and free of embedded tokens.
 *
 * @param prefix      Short use-site tag, e.g. `'st:lock'` or `'st:cache'`.
 * @param serviceName Service identifier.
 * @param playbackInfo The resolved playback info (provides type, hash, nzb, fileIndex, metadata).
 * @param filename    Display filename passed into the resolve call.
 * @param credential  Service API token / credential.
 * @param clientIp    Optional client IP.
 * @param flags       Operational flags — pass when building a *lock* key so
 *                    that requests with different behaviours are not coalesced
 *                    under the same lock; omit for inner cache keys.
 */
export function buildResolveKey(
  prefix: string,
  serviceName: string,
  playbackInfo: PlaybackInfo,
  filename: string,
  credential: string,
  clientIp?: string,
  flags?: { cacheAndPlay?: boolean; autoRemoveDownloads?: boolean }
): string {
  const { type, hash, fileIndex } = playbackInfo;
  const nzb = playbackInfo.type === 'usenet' ? playbackInfo.nzb : undefined;
  const { season, episode, absoluteEpisode, airDates } =
    playbackInfo.metadata ?? {};
  const parts: (string | number)[] = [
    prefix,
    serviceName,
    type,
    getSimpleTextHash(credential),
    clientIp ?? '-',
    hash,
    nzb ? hashNzbUrl(nzb, false) : '-',
    fileIndex ?? '-',
    season ?? '-',
    episode ?? '-',
    absoluteEpisode ?? '-',
    airDates?.[0] ?? '-',
    filename ?? '-',
  ];
  if (flags !== undefined) {
    parts.push(String(flags.cacheAndPlay ?? '-'));
    parts.push(String(flags.autoRemoveDownloads ?? '-'));
  }
  return parts.join(':');
}

export const BuiltinDebridServices = z.array(
  z.object({
    id: z.enum(constants.BUILTIN_SUPPORTED_SERVICES),
    credential: z.string(),
    capabilities: ServiceCapabilityToggles.optional(),
  })
);

export type BuiltinDebridServices = z.infer<typeof BuiltinDebridServices>;

interface BaseFile {
  confirmed?: boolean; // whether the file has been confirmed to be the correct file for the media
  title?: string;
  size: number;
  index?: number;
  indexer?: string;
  seeders?: number;
  group?: string;
  parsedMediaInfo?: ParsedMediaInfo;
  age?: number; // age in hours
  downloadvolumefactor?: number; // multiplier for the download volume that counts toward the user’s account on the tracker
  library?: boolean; // whether the file is already in the user's library
}

export interface Torrent extends BaseFile {
  type: 'torrent';
  /** Unknown until its `.torrent` is fetched, for some indexers' results. */
  hash?: string;
  guid?: string;
  downloadUrl?: string;
  sources: string[];
  files?: DebridFile[];
  private?: boolean;
  serviceItemId?: string;
}

export interface NZB extends BaseFile {
  type: 'usenet';
  hash: string;
  nzb: string;
  easynewsUrl?: string;
  serviceItemId?: string;
  releaseKey?: string;
  infoUrl?: string;
}

export interface TorrentWithSelectedFile extends Torrent {
  file: DebridFile;
  service?: {
    id: BuiltinServiceId;
    cached: boolean;
    library: boolean;
  };
  serviceItemId?: string;
}

export interface NZBWithSelectedFile extends NZB {
  file: DebridFile;
  service?: {
    id: BuiltinServiceId;
    cached: boolean;
    library: boolean;
  };
  serviceItemId?: string;
}

interface SelectionOptions {
  chosenFilename?: string;
  chosenIndex?: number;
  useLevenshteinMatching?: boolean;
  skipSeasonEpisodeCheck?: boolean;
  printReport?: boolean;
  saveReport?: boolean;
}

interface SelectionReport {
  torrentTitle: string | undefined;
  timestamp: string;
  metadata: TitleMetadata | null;
  options: SelectionOptions | null;
  files: Array<{
    index: number;
    name: string | undefined;
    size: number;
    isVideo: boolean;
    isNotVideo: boolean;
    parsed: ParsedResult | null;
    scoreBreakdown: Record<string, number | string>;
    finalScore?: number;
    skipped: boolean;
    skipReason: string | null;
  }>;
  selectedFile: {
    name: string | undefined;
    index: number;
    score: number;
    size: number;
  } | null;
  skipped: boolean;
  skipReason: string | null;
}

// helpers
export const isSeasonWrong = (
  parsed: { seasons?: number[]; episodes?: number[] },
  metadata?: {
    season?: number;
    absoluteEpisode?: number;
    tvdbSeason?: number;
  }
) => {
  if (
    parsed.seasons?.length &&
    metadata?.season &&
    !parsed.seasons.includes(metadata.season)
  ) {
    if (
      metadata.tvdbSeason !== undefined &&
      parsed.seasons.includes(metadata.tvdbSeason)
    ) {
      return false;
    }
    // allow if season is "wrong" with value of 1 but absolute episode is correct
    if (
      parsed.seasons.length === 1 &&
      parsed.seasons[0] === 1 &&
      parsed.episodes?.length &&
      metadata.absoluteEpisode &&
      parsed.episodes.includes(metadata.absoluteEpisode)
    ) {
      return false;
    }
    return true;
  }
  return false;
};
export const isEpisodeWrong = (
  parsed: ParsedResult,
  metadata?: TitleMetadata
) => {
  // a parsed release date is authoritative when the requested air date is known
  const parsedDate = parsed.date || undefined;
  if (parsedDate && metadata?.airDates?.length) {
    return !metadata.airDates.includes(parsedDate);
  }
  if (!parsed.episodes?.length || !metadata?.episode) return false;
  // in tvdb's season the request's own episode number belongs to another cour
  if (
    metadata.tvdbSeason !== undefined &&
    metadata.tvdbEpisode !== undefined &&
    parsed.seasons?.includes(metadata.tvdbSeason) &&
    !(metadata.season && parsed.seasons.includes(metadata.season))
  ) {
    return !parsed.episodes.includes(metadata.tvdbEpisode);
  }
  return !(
    parsed.episodes.includes(metadata.episode) ||
    (metadata.absoluteEpisode &&
      parsed.episodes.includes(metadata.absoluteEpisode)) ||
    (metadata.relativeAbsoluteEpisode &&
      parsed.episodes.includes(metadata.relativeAbsoluteEpisode))
  );
};
/**
 * A country tag identifies which same-name show a release belongs to, even
 * when the bare title matches. Only discriminates when both sides are known.
 */
export const isCountryWrong = (
  parsed: { country?: string },
  metadata?: { country?: string }
) => {
  const parsedCountry = normaliseCountryCode(parsed.country);
  const metadataCountry = normaliseCountryCode(metadata?.country);
  return (
    !!parsedCountry && !!metadataCountry && parsedCountry !== metadataCountry
  );
};

export const isTitleWrong = (
  parsed: { title?: string },
  metadata?: { titles?: string[] }
) => {
  if (
    parsed.title &&
    metadata?.titles &&
    !titleMatch(
      normaliseTitle(parsed.title),
      metadata.titles.map(normaliseTitle),
      { threshold: 0.8 }
    )
  ) {
    return true;
  }
  return false;
};

export const isTitleWrongN = (
  parsed: { title?: string },
  metadata?: { titles?: string[] }
) => {
  if (parsed.title && metadata?.titles) {
    const normalisedParsedTitle = normaliseTitle(parsed.title);
    return !metadata.titles
      .map(normaliseTitle)
      .some((title) => title == normalisedParsedTitle);
  }
  return false;
};
export async function parseFileNames(
  names: Iterable<string>
): Promise<Map<string, ParsedResult>> {
  const parsed = new Map<string, ParsedResult>();
  for (const name of names) {
    if (parsed.has(name)) continue;
    parsed.set(name, parseTorrentTitleCached(name));
    if (parsed.size % 200 === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  return parsed;
}

/** Selection never reads the parse of a file it skips. */
export function selectableFileNames(
  title: string,
  files: DebridFile[]
): string[] {
  const names = [title];
  for (const file of files) {
    if (!isNotVideoFile(file)) names.push(file.name ?? '');
  }
  return names;
}

/** The word, which only letters join: "Sample1" is a sample, "Sampler" not. */
const SAMPLE_WORD = /(?<!\p{L})(?:sample|trailer|preview)s?(?!\p{L})/iu;

function isSampleName(name: string | undefined): boolean {
  return !!name && SAMPLE_WORD.test(name);
}

function isCreditlessName(name: string | undefined): boolean {
  return !!name && /nc(ed|op)/i.test(name);
}

/** A sample or creditless clip: its episode number is not an episode's. */
function isClipName(name: string | undefined): boolean {
  return isSampleName(name) || isCreditlessName(name);
}

/** An absolute number (of the show or of its split entry) names the episode. */
function isAbsoluteMatch(
  parsed: ParsedResult,
  metadata: TitleMetadata | undefined
): boolean {
  return [metadata?.absoluteEpisode, metadata?.relativeAbsoluteEpisode].some(
    (number) =>
      !!number &&
      number !== metadata?.episode &&
      !!parsed.episodes?.includes(number)
  );
}

/**
 * A file named by its episode alone ("S2/03 Title.mkv") takes the season of the
 * nearest folder that names one. A folder of several seasons answers nothing;
 * a range of episodes ("13-24", read as S13E24) is not a season. A file
 * numbered absolutely keeps no season, as its name gives none.
 */
function withFolderSeason(
  parsed: ParsedResult | undefined,
  file: DebridFile,
  metadata: TitleMetadata | undefined
): ParsedResult | undefined {
  if (!parsed || parsed.seasons?.length || !file.path) return parsed;
  if (isAbsoluteMatch(parsed, metadata)) return parsed;
  const folders = file.path.split(/[\\/]/).filter(Boolean).slice(0, -1);
  for (const folder of folders.reverse()) {
    const { seasons, episodes } = parseTorrentTitleCached(folder);
    if (episodes?.length === 1) continue;
    if (seasons?.length) {
      return seasons.length === 1 ? { ...parsed, seasons } : parsed;
    }
  }
  return parsed;
}

/** A disc image, or a file of an extras or disc folder: no episode of its own. */
function isExtraOrDisc(file: DebridFile): boolean {
  return (
    /\.iso$/i.test(file.name ?? '') ||
    (file.path ?? '')
      .split(/[\\/]/)
      .slice(0, -1)
      .some((folder) => /^(extras|featurettes|bonus|bdmv)$/i.test(folder))
  );
}

/** An air date or an absolute number names the episode whatever the season. */
function matchesWithoutSeason(
  parsed: ParsedResult,
  metadata: TitleMetadata
): boolean {
  return (
    (!!parsed.date && !!metadata.airDates?.includes(parsed.date)) ||
    isAbsoluteMatch(parsed, metadata)
  );
}

/**
 * A pack of several seasons can lack the one asked for: its episode of another
 * season is not the episode.
 */
function isPackSeasonWrong(
  best: ParsedResult,
  parsedTitle: ParsedResult,
  metadata: TitleMetadata
): boolean {
  return (
    (parsedTitle.seasons?.length ?? 0) >= 2 &&
    !matchesWithoutSeason(best, metadata) &&
    isSeasonWrong(best, metadata)
  );
}

function isBareEpisode(parsed: ParsedResult, episode: number): boolean {
  return !parsed.seasons?.length && !!parsed.episodes?.includes(episode);
}

/** How many files, samples and creditless clips aside, are the episode with no season. */
function countBareEpisodes(
  scored: { file: DebridFile; parsed: ParsedResult }[],
  metadata: TitleMetadata | undefined
): number {
  const episode = metadata?.episode;
  if (!episode) return 0;
  return scored.filter(
    ({ file, parsed }) =>
      isBareEpisode(parsed, episode) && !isClipName(file.name)
  ).length;
}

/**
 * In a pack of several seasons, an episode with no season in its name or
 * folders is any of the files with that number: the size would pick one.
 * Better no stream than another season's episode.
 */
function isEpisodeAmbiguous(
  best: ParsedResult,
  bareEpisodes: number,
  parsedTitle: ParsedResult,
  metadata: TitleMetadata
): boolean {
  const episode = metadata.episode;
  if ((parsedTitle.seasons?.length ?? 0) < 2 || !metadata.season || !episode) {
    return false;
  }
  if (!isBareEpisode(best, episode) || matchesWithoutSeason(best, metadata)) {
    return false;
  }
  return bareEpisodes > 1;
}

/** Below this share of the largest video, a file is a clip, not a feature. */
const FEATURE_MIN_SHARE = 0.1;

/** A release's video files, without samples, creditless clips or disc extras. */
export function featureFiles<T extends DebridFile & { streamable?: boolean }>(
  files: T[]
): T[] {
  const videos = files.filter(
    (file) =>
      file.streamable !== false &&
      !isNotVideoFile(file) &&
      !isSampleName(file.name) &&
      !isCreditlessName(file.name)
  );
  const largest = videos.reduce((max, file) => Math.max(max, file.size), 0);
  return videos.filter((file) => file.size >= largest * FEATURE_MIN_SHARE);
}

/** Keeps one file when none are selectable, so nothing is still selected. */
export function selectableFiles<T extends DebridFile>(files: T[]): T[] {
  const kept = files.filter((file) => !isNotVideoFile(file));
  return kept.length > 0 ? kept : files.slice(0, 1);
}

export async function selectFileInTorrentOrNZB(
  torrentOrNZB: Torrent | NZB,
  debridDownload: DebridDownload,
  parsedFiles: Map<string, ParsedResult>,
  metadata?: TitleMetadata,
  options?: SelectionOptions
): Promise<DebridFile | undefined> {
  const report: SelectionReport = {
    torrentTitle: torrentOrNZB.title,
    timestamp: new Date().toISOString(),
    metadata: metadata || null,
    options: options || null,
    files: [],
    selectedFile: null,
    skipped: false,
    skipReason: null,
  };

  const handleReport = async () => {
    if (options?.printReport) {
      logger.debug(
        `Selection report for ${torrentOrNZB.title}: ${JSON.stringify(report, null, 2)}`
      );
    }
    if (options?.saveReport) {
      await saveReport(torrentOrNZB.title, report);
    }
  };

  if (!debridDownload.files?.length) {
    report.skipped = true;
    report.skipReason = 'No files in debrid download';
    await handleReport();
    return {
      name: torrentOrNZB.title,
      size: torrentOrNZB.size,
      index: -1,
    };
  }

  const isVideo = debridDownload.files.map((file) => isVideoFile(file));
  const isNotVideo = debridDownload.files.map((file) => isNotVideoFile(file));
  const videoExists = isVideo.map((f) => f == true);

  const normTitles: Set<string> | null = metadata?.titles?.length
    ? new Set(metadata.titles.map(normaliseTitle))
    : null;
  const knownTitles = metadata?.titles ?? [];
  const files = debridDownload.files;
  const maxSize =
    torrentOrNZB.size || files.reduce((max, f) => Math.max(max, f.size), 0);

  // Score each file
  const fileScores: {
    file: DebridFile;
    parsed: ParsedResult;
    score: number;
    index: number;
  }[] = [];
  for (let index = 0; index < debridDownload.files.length; index++) {
    const file = debridDownload.files[index];
    let score = 0;
    const parsed = withFolderSeason(
      parsedFiles.get(file.name ?? ''),
      file,
      metadata
    );
    const fileReport: SelectionReport['files'][number] = {
      index,
      name: file.name,
      size: file.size,
      isVideo: isVideo[index],
      isNotVideo: isNotVideo[index],
      parsed: parsed || null,
      scoreBreakdown: {},
      finalScore: 0,
      skipped: false,
      skipReason: null,
    };

    if (isNotVideo[index]) {
      fileReport.skipped = true;
      fileReport.skipReason = 'Not a video file';
      report.files.push(fileReport);
      continue;
    }

    if (!parsed) {
      logger.warn(`Parsed file not found for ${file.name}`);
      fileReport.skipped = true;
      fileReport.skipReason = 'No parsed metadata available';
      report.files.push(fileReport);
      continue;
    }

    if (isSampleName(file.name)) {
      score -= 500;
      fileReport.scoreBreakdown.sampleTrailerPenalty = -500;
    }

    if (isCreditlessName(file.name)) {
      score -= 500;
      fileReport.scoreBreakdown.ncedNcopPenalty = -500;
    }

    // Base score from video file status (highest priority)
    if (isVideo[index]) {
      score += 1000;
      fileReport.scoreBreakdown.videoFileBonus = 1000;
    }

    if (
      // !(metadata?.season && metadata?.episode && metadata?.absoluteEpisode) &&
      metadata?.year &&
      parsed?.year
    ) {
      if (metadata.year === Number(parsed.year)) {
        score += 500;
        fileReport.scoreBreakdown.yearMatch = 500;
      }
    }

    // Season year matching (for anime)
    if (metadata?.seasonYear && parsed?.year) {
      if (metadata.seasonYear === Number(parsed.year)) {
        score += 750;
        fileReport.scoreBreakdown.seasonYearMatch = 750;
      }
    }

    // Season/Episode matching (second highest priority)
    // Season bonus is ONLY awarded when the season is explicitly present in the
    // filename and matches. This prevents seasonless files (extras, OVAs, NCED/NCOP)
    // from getting a net-zero season score via the old +500/-500 cancellation.
    const hasSeason = (parsed.seasons?.length ?? 0) > 0;
    if (metadata?.season) {
      if (hasSeason && !isSeasonWrong(parsed, metadata)) {
        // Season explicitly present and correct
        score += 500;
        fileReport.scoreBreakdown.seasonMatch = 500;
      } else if (hasSeason) {
        // Season explicitly present but wrong
        score -= 800;
        fileReport.scoreBreakdown.wrongSeasonPenalty = -800;
      } else {
        // Season expected but not present in file (e.g. extras, absolute-numbered)
        score -= 300;
        fileReport.scoreBreakdown.missingSeasonPenalty = -300;
      }
    }

    const parsedDate = parsed?.date || undefined;
    if (parsedDate && metadata?.airDates?.length) {
      if (metadata.airDates.includes(parsedDate)) {
        score += 800;
        fileReport.scoreBreakdown.episodeMatchType = 'date';
        fileReport.scoreBreakdown.episodeScore = 800;
      } else {
        score -= 800;
        fileReport.scoreBreakdown.wrongDatePenalty = -800;
      }
    } else if (parsed && !isEpisodeWrong(parsed, metadata)) {
      const parsedEpisodesCount = parsed.episodes?.length || 0;
      const parsedHasSeason = parsed.seasons && parsed.seasons.length > 0;
      const isExactMatch = parsedEpisodesCount === 1;
      const isBatchMatch = parsedEpisodesCount > 1;
      const requestedEpisode =
        metadata?.tvdbSeason !== undefined &&
        parsed.seasons?.includes(metadata.tvdbSeason)
          ? metadata.tvdbEpisode
          : metadata?.episode;

      // For files without season info: prefer absolute episode matches over regular episode
      if (
        !parsedHasSeason &&
        metadata?.season &&
        metadata?.absoluteEpisode &&
        metadata?.episode
      ) {
        const matchesAbsolute = parsed.episodes?.includes(
          metadata.absoluteEpisode
        );
        const matchesRelativeAbsolute = metadata.relativeAbsoluteEpisode
          ? parsed.episodes?.includes(metadata.relativeAbsoluteEpisode)
          : false;
        const matchesRegular = parsed.episodes?.includes(metadata.episode);

        if (matchesAbsolute && isExactMatch) {
          score += 600;
          fileReport.scoreBreakdown.episodeMatchType = 'exactAbsolute';
          fileReport.scoreBreakdown.episodeScore = 600;
        } else if (matchesAbsolute && isBatchMatch) {
          score += 200;
          fileReport.scoreBreakdown.episodeMatchType = 'batchAbsolute';
          fileReport.scoreBreakdown.episodeScore = 200;
        } else if (matchesRelativeAbsolute && isExactMatch) {
          score += 400;
          fileReport.scoreBreakdown.episodeMatchType = 'exactRelativeAbsolute';
          fileReport.scoreBreakdown.episodeScore = 400;
        } else if (matchesRelativeAbsolute && isBatchMatch) {
          score += 100;
          fileReport.scoreBreakdown.episodeMatchType = 'batchRelativeAbsolute';
          fileReport.scoreBreakdown.episodeScore = 100;
        } else if (matchesRegular && isExactMatch) {
          score += 200;
          fileReport.scoreBreakdown.episodeMatchType = 'exactRegular';
          fileReport.scoreBreakdown.episodeScore = 200;
        } else if (matchesRegular && isBatchMatch) {
          score += 75;
          fileReport.scoreBreakdown.episodeMatchType = 'batchRegular';
          fileReport.scoreBreakdown.episodeScore = 75;
        }
      } else if (
        parsedHasSeason &&
        metadata?.season &&
        metadata?.absoluteEpisode &&
        requestedEpisode &&
        metadata.absoluteEpisode !== requestedEpisode
      ) {
        // File has season info: prefer regular episode over absolute.
        const matchesRegular = parsed.episodes?.includes(requestedEpisode);
        const matchesAbsolute = parsed.episodes?.includes(
          metadata.absoluteEpisode
        );
        const matchesRelativeAbsolute = metadata.relativeAbsoluteEpisode
          ? parsed.episodes?.includes(metadata.relativeAbsoluteEpisode)
          : false;

        if (matchesRegular && isExactMatch) {
          score += 800;
          fileReport.scoreBreakdown.episodeMatchType = 'exact';
          fileReport.scoreBreakdown.episodeScore = 800;
        } else if (matchesRegular && isBatchMatch) {
          score += 250;
          fileReport.scoreBreakdown.episodeMatchType = 'batch';
          fileReport.scoreBreakdown.episodeScore = 250;
        } else if (matchesAbsolute && isExactMatch) {
          score += 200;
          fileReport.scoreBreakdown.episodeMatchType =
            'exactAbsoluteWithSeason';
          fileReport.scoreBreakdown.episodeScore = 200;
        } else if (matchesRelativeAbsolute && isExactMatch) {
          score += 150;
          fileReport.scoreBreakdown.episodeMatchType =
            'exactRelativeAbsoluteWithSeason';
          fileReport.scoreBreakdown.episodeScore = 150;
        } else if (matchesAbsolute && isBatchMatch) {
          score += 100;
          fileReport.scoreBreakdown.episodeMatchType =
            'batchAbsoluteWithSeason';
          fileReport.scoreBreakdown.episodeScore = 100;
        } else if (matchesRelativeAbsolute && isBatchMatch) {
          score += 50;
          fileReport.scoreBreakdown.episodeMatchType =
            'batchRelativeAbsoluteWithSeason';
          fileReport.scoreBreakdown.episodeScore = 50;
        }
      } else {
        // Standard scoring: strongly prefer exact episodes over batches
        if (isExactMatch) {
          score += 800;
          fileReport.scoreBreakdown.episodeMatchType = 'exact';
          fileReport.scoreBreakdown.episodeScore = 800;
        } else if (isBatchMatch) {
          score += 250;
          fileReport.scoreBreakdown.episodeMatchType = 'batch';
          fileReport.scoreBreakdown.episodeScore = 250;
        }
      }
    }
    if (
      !parsed?.episodes?.length &&
      (metadata?.episode || metadata?.absoluteEpisode) &&
      !metadata?.isDateBased
    ) {
      score -= 500;
      fileReport.scoreBreakdown.missingEpisodePenalty = -500;
    }

    // Title matching (third priority)
    if (parsed?.title && (videoExists ? isVideo[index] : true)) {
      const preprocessed = preprocessTitle(
        parsed.title,
        [file.name, torrentOrNZB.title],
        knownTitles
      );
      const titleMatches =
        normTitles === null
          ? true
          : normTitles.has(normaliseTitle(preprocessed));
      if (titleMatches && isCountryWrong(parsed, metadata)) {
        score -= 200;
        fileReport.scoreBreakdown.countryMismatchPenalty = -200;
      } else if (titleMatches) {
        score += 200;
        fileReport.scoreBreakdown.titleMatch = 200;
      }
    }

    // Size based score (lowest priority but still relevant)
    // We normalize the size to be between 0 and 50 points
    const sizeScore = maxSize > 0 ? (file.size / maxSize) * 50 : 0;
    score += sizeScore;
    fileReport.scoreBreakdown.sizeScore = sizeScore;

    // Small boost for chosen index/filename if provided
    if (options?.chosenIndex === index) {
      score += 25;
      fileReport.scoreBreakdown.chosenIndexBonus = 25;
    }
    if (
      options?.chosenFilename &&
      torrentOrNZB.title?.includes(options.chosenFilename)
    ) {
      score += 25;
      fileReport.scoreBreakdown.chosenFilenameBonus = 25;
    }

    fileReport.finalScore = Math.max(score, 0);
    report.files.push(fileReport);

    fileScores.push({
      file,
      parsed,
      score: Math.max(score, 0),
      index,
    });
  }

  if (fileScores.length === 0) {
    logger.warn(`Torrent ${torrentOrNZB.title} had no files selected`, {
      files: debridDownload.files.map((f) => f.name),
    });
    report.skipped = true;
    report.skipReason = 'No valid video files with scores';
    await handleReport();
    return undefined;
  }
  // Sort by score descending
  fileScores.sort((a, b) => b.score - a.score);

  const parsedTitle = parsedFiles.get(torrentOrNZB.title ?? '');
  const isPack = (parsedTitle?.seasons?.length ?? 0) >= 2;
  // Counted once: refusal runs for each candidate, and a pack can have thousands.
  const bareEpisodes = isPack ? countBareEpisodes(fileScores, metadata) : 0;
  // A pack whose files name no episode (parts named by title) leaves the
  // choice to the folders' seasons; a sample's number names none.
  const namesEpisodes =
    isPack &&
    fileScores.some(
      ({ file, parsed }) =>
        !isClipName(file.name) && (!!parsed.episodes?.length || !!parsed.date)
    );
  // Without numbers, a file is episode 1 only as the one file of its season;
  // extras and discs are left out, as they are no episode beside it. Not when
  // TVDB numbers the episode otherwise: its episode 1 is another file.
  const soleOfSeason = new Map<number, DebridFile | undefined>();
  if (
    isPack &&
    !namesEpisodes &&
    metadata?.episode === 1 &&
    (metadata.tvdbSeason ?? metadata.season) === metadata.season &&
    (metadata.tvdbEpisode ?? metadata.episode) === metadata.episode
  ) {
    for (const { file, parsed } of fileScores) {
      if (
        isClipName(file.name) ||
        isExtraOrDisc(file) ||
        parsed.seasons?.length !== 1
      ) {
        continue;
      }
      const season = parsed.seasons[0];
      soleOfSeason.set(season, soleOfSeason.has(season) ? undefined : file);
    }
  }
  /** Why a file is not the episode asked for: a debug line and a skip reason. */
  const refusal = (
    file: DebridFile,
    parsed: ParsedResult
  ): [string, string] | undefined => {
    if (!metadata || !parsedTitle || options?.skipSeasonEpisodeCheck) {
      return undefined;
    }
    if (
      isEpisodeWrong(parsed, metadata) ||
      isEpisodeWrong(parsedTitle, metadata)
    ) {
      return [
        `Episode ${metadata.episode} or ${metadata.absoluteEpisode} not found in ${torrentOrNZB.title} and ${file.name}, skipping...`,
        `Invalid episode number - Expected ${metadata.episode} or ${metadata.absoluteEpisode}, not found in file or torrent`,
      ];
    }
    if (isPackSeasonWrong(parsed, parsedTitle, metadata)) {
      return [
        `Season ${metadata.season} not found in ${file.name} of ${torrentOrNZB.title}, skipping...`,
        `Invalid season number - Expected ${metadata.season}, not found in the file of a multi-season pack`,
      ];
    }
    if (
      isPack &&
      metadata.episode &&
      !parsed.episodes?.length &&
      !parsed.date &&
      (metadata.season === undefined ||
        soleOfSeason.get(metadata.season) !== file)
    ) {
      return [
        `${file.name} of ${torrentOrNZB.title} names no episode, skipping...`,
        `No episode - the file of a multi-season pack has no episode number or date`,
      ];
    }
    if (isEpisodeAmbiguous(parsed, bareEpisodes, parsedTitle, metadata)) {
      return [
        `Episode ${metadata.episode} of ${torrentOrNZB.title} has no season in several files, skipping...`,
        `Ambiguous episode - several files of a multi-season pack are episode ${metadata.episode} with no season`,
      ];
    }
    return undefined;
  };

  // Select the best matching file. In a pack of several seasons, one refused
  // gives way to the next that is not; with none, it stays and is refused.
  const topRefusal =
    isPack && refusal(fileScores[0].file, fileScores[0].parsed);
  const bestMatch =
    (topRefusal &&
      fileScores.find(({ file, parsed }) => !refusal(file, parsed))) ||
    fileScores[0];
  if (topRefusal && bestMatch !== fileScores[0]) {
    logger.debug(
      `${fileScores[0].file.name} gives way to ${bestMatch.file.name}: ${topRefusal[0]}`
    );
  }
  const refused = refusal(bestMatch.file, bestMatch.parsed);
  if (refused) {
    logger.debug(refused[0]);
    report.skipped = true;
    report.skipReason = refused[1];
    await handleReport();
    return undefined;
  }
  report.selectedFile = {
    name: bestMatch.file.name,
    index: bestMatch.index,
    score: bestMatch.score,
    size: bestMatch.file.size,
  };
  handleReport();
  return bestMatch.file;
}

async function saveReport(
  torrentTitle: string | undefined,
  report: any
): Promise<void> {
  try {
    const reportsDir = path.join(process.cwd(), 'reports');
    await fs.mkdir(reportsDir, { recursive: true });

    const sanitizedTitle = (torrentTitle || 'unknown').replace(
      /[^a-z0-9\.]/gi,
      ''
    );
    const filename = `${sanitizedTitle}_${Date.now()}.json`;
    const filepath = path.join(reportsDir, filename);

    await fs.writeFile(filepath, JSON.stringify(report, null, 2), 'utf-8');
  } catch (error) {
    logger.error('Failed to save selection report:', error);
  }
}

export async function chooseReleaseFile(
  title: string,
  files: { name: string; size: number }[],
  metadata?: TitleMetadata
): Promise<number | undefined> {
  const listed = files.map((file, index) => ({ ...file, index }));
  const parsed = await parseFileNames(selectableFileNames(title, listed));
  const picked = await selectFileInTorrentOrNZB(
    { type: 'usenet', nzb: '', hash: '', title, size: 0 },
    { id: '', status: 'downloaded', files: listed },
    parsed,
    metadata
  );
  const index = picked?.index;
  return index !== undefined && index >= 0 ? index : undefined;
}

export const VIDEO_FILE_EXTENSIONS = [
  '.3g2',
  '.3gp',
  '.amv',
  '.asf',
  '.avi',
  '.drc',
  '.f4a',
  '.f4b',
  '.f4p',
  '.f4v',
  '.flv',
  '.gif',
  '.gifv',
  '.iso',
  '.m2v',
  '.m4p',
  '.m4v',
  '.mkv',
  '.mov',
  '.mp2',
  '.mp4',
  '.mpg',
  '.mpeg',
  '.mpv',
  '.mng',
  '.mpe',
  '.mxf',
  '.nsv',
  '.ogg',
  '.ogv',
  '.qt',
  '.rm',
  '.rmvb',
  '.roq',
  '.svi',
  '.webm',
  '.wmv',
  '.yuv',
  '.m3u8',
  '.m2ts',
  '.ts',
];

export function isVideoFile(file: DebridFile): boolean {
  return (
    file.mimeType?.includes('video') ||
    VIDEO_FILE_EXTENSIONS.some((ext) => file.name?.endsWith(ext) ?? false)
  );
}

// Single-dot entries only: names are matched on the text from their last '.'.
const NON_VIDEO_EXTENSIONS = new Set([
  '.txt',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.bmp',
  '.svg',
  '.webp',
  '.nfo',
  '.sfv',
  '.srt',
  '.ass',
  '.sub',
  '.idx',
  '.cue',
  '.log',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.pdf',
  '.rtf',
  '.odt',
  '.ods',
  '.odp',
  '.csv',
  '.tsv',
  '.exe',
  '.bat',
  '.apk',
  '.dll',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.bz2',
  '.xz',
  '.md',
  '.json',
  '.xml',
  '.ini',
  '.dat',
  '.db',
  '.dbf',
  '.bak',
  '.par2',
  '.clpi',
  '.jar',
  '.mpls',
  '.otf',
  '.properties',
  '.bdjo',
  '.bdmv',
  '.crt',
  '.crl',
  '.sig',
  '.mp3',
  '.wav',
  '.flac',
  '.aac',
  '.m4a',
  '.m4b',
  '.opus',
  '.wma',
  '.mka',
  '.ac3',
  '.eac3',
  '.dts',
  '.ape',
  '.aiff',
  '.epub',
  '.mobi',
  '.azw',
  '.azw3',
  '.fb2',
  '.djvu',
  '.cbz',
  '.cbr',
  '.cb7',
]);
const NON_VIDEO_PATTERNS = [/\.7z\.\d+$/];

export function isNotVideoFile(file: DebridFile): boolean {
  const name = file.name;
  return (
    (file.mimeType && !file.mimeType.includes('video')) ||
    (!!name && NON_VIDEO_EXTENSIONS.has(name.slice(name.lastIndexOf('.')))) ||
    NON_VIDEO_PATTERNS.some((pattern) => pattern.test(name || ''))
  );
}

const MAX_SELECTABLE_FILES = 10_000;

export function hasTooManySelectableFiles(files?: DebridFile[]): boolean {
  if (!files || files.length <= MAX_SELECTABLE_FILES) return false;
  let selectable = 0;
  for (const file of files) {
    if (!isNotVideoFile(file) && ++selectable > MAX_SELECTABLE_FILES) {
      return true;
    }
  }
  return false;
}

export const metadataStore = () => {
  const prefix = 'mds';
  const store: 'redis' | 'sql' | 'memory' =
    appConfig.builtins.debrid.metadataStore ||
    (appConfig.bootstrap.redisUri ? 'redis' : 'sql');
  return Cache.getInstance<string, TitleMetadata>(prefix, 1_000_000_000, store);
};

export const fileInfoStore = () => {
  const prefix = 'fis';
  let store: 'redis' | 'sql' | 'memory' | undefined;
  if (appConfig.builtins.debrid.fileinfoStore === true) {
    store = appConfig.bootstrap.redisUri ? 'redis' : 'sql';
  } else if (!appConfig.builtins.debrid.fileinfoStore) {
    return undefined;
  } else {
    store = appConfig.builtins.debrid.fileinfoStore;
  }
  return Cache.getInstance<string, FileInfo>(prefix, 1_000_000_000, store);
};

// export function generatePlaybackUrl(
//   storeAuth: ServiceAuth,
//   playbackInfo: MinimisedPlaybackInfo,
//   filename: string
// ) {
//   const encryptedStoreAuth = encryptString(JSON.stringify(storeAuth));
//   if (!encryptedStoreAuth.success) {
//     throw new Error('Failed to encrypt store auth');
//   }
//   const playbackId = getSimpleTextHash(JSON.stringify(playbackInfo));
//   pbiCache().set(playbackId, playbackInfo, appConfig.builtins.debrid.playbackLinkValidity);
//   return `${appConfig.bootstrap.baseUrl}/api/v1/debrid/playback/${encryptedStoreAuth.data}/${playbackId}/${encodeURIComponent(filename)}`;
// }

/**
 * Placeholder for the playback URL's fallback-key path segment when no failover
 * chain applies. The failover builder rewrites this in place; the route treats
 * it as "no chain".
 */
export const PLAYBACK_FALLBACK_PLACEHOLDER = '-';

export function generatePlaybackUrl(
  encryptedStoreAuth: string,
  metadataId: string,
  fileInfo: FileInfo,
  filename?: string
): string {
  const fileInfoCache = fileInfoStore();
  let fileInfoStr: string = toUrlSafeBase64(JSON.stringify(fileInfo));
  if (fileInfoCache && fileInfoStr.length > 500) {
    fileInfoStr = getSimpleTextHash(JSON.stringify(fileInfo));
    fileInfoCache.set(
      fileInfoStr,
      fileInfo,
      appConfig.builtins.debrid.playbackLinkValidity
    );
  }
  // The fallback-key segment lives right after the store auth so the failover
  // builder can rewrite it without touching the rest of the URL. Carrying it as
  // a PATH segment (not a query param) keeps it intact for clients like Infuse
  // that strip query strings.
  return `${appConfig.bootstrap.baseUrl}/api/v1/debrid/playback/${encryptedStoreAuth}/${PLAYBACK_FALLBACK_PLACEHOLDER}/${fileInfoStr}/${metadataId}/${encodeURIComponent(filename ?? 'unknown')}`;
}

/** Marker that prefixes the path of a playback URL we generated. */
export const PLAYBACK_PATH_PREFIX = '/api/v1/debrid/playback/';

/** The raw, URL-borne pieces needed to resolve one owned playback item. */
export interface PlaybackTarget {
  encryptedStoreAuth: string;
  /** base64url-encoded FileInfo, or a fileInfo-store hash key. */
  fileInfoRaw: string;
  metadataId: string;
  filename: string;
}

/** Split an owned playback URL back into its resolvable pieces. */
export function parsePlaybackUrl(url: string): PlaybackTarget | undefined {
  const idx = url.indexOf(PLAYBACK_PATH_PREFIX);
  if (idx === -1) return undefined;
  const rest = url.slice(idx + PLAYBACK_PATH_PREFIX.length);
  // {storeAuth}/{fallbackKey}/{fileInfo}/{metadataId}/{filename}
  const segments = rest.split('/');
  if (segments.length < 5) return undefined;
  return {
    encryptedStoreAuth: segments[0],
    // segments[1] is the fallback key, not needed to re-resolve a target.
    fileInfoRaw: segments[2],
    metadataId: segments[3],
    filename: decodeURIComponent(segments[4].split(/[?#]/)[0]),
  };
}

/** Our playback and proxy URLs carry the client path they were listed for. */
export function withPlayPath(
  url: string,
  path: 'stremio' | 'jellyfin'
): string {
  if (
    !url.includes(PLAYBACK_PATH_PREFIX) &&
    !url.includes(constants.BUILTIN_PROXY_PATH_PREFIX)
  ) {
    return url;
  }
  try {
    const u = new URL(url);
    u.searchParams.set(constants.PLAY_PATH_MARKER, path);
    return u.toString();
  } catch {
    return url;
  }
}

/** The NZB hash in an owned usenet playback URL, when its file info is inline. */
export function playbackNzbHash(url: string): string | undefined {
  const target = parsePlaybackUrl(url);
  if (!target) return undefined;
  try {
    const info = JSON.parse(fromUrlSafeBase64(target.fileInfoRaw));
    return info?.type === 'usenet' && typeof info.hash === 'string'
      ? info.hash
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Rewrite the fallback-key segment of a playback URL produced by
 * {@link generatePlaybackUrl}. Returns the URL unchanged if it isn't one of
 * ours (e.g. an external/arbitrary URL).
 */
export function setPlaybackFallbackKey(
  url: string,
  fallbackKey: string
): string {
  const idx = url.indexOf(PLAYBACK_PATH_PREFIX);
  if (idx === -1) return url;
  const headEnd = idx + PLAYBACK_PATH_PREFIX.length;
  const rest = url.slice(headEnd); // {storeAuth}/{fbk}/{fileInfo}/...
  const segments = rest.split('/');
  if (segments.length < 2) return url;
  segments[1] = fallbackKey; // storeAuth is [0], fallback key is [1]
  return url.slice(0, headEnd) + segments.join('/');
}

/**
 * Remove a debrid download if the resolve attempt that created it loses a
 * parallel failover race (its `signal` aborts). This is how a discarded
 * attempt undoes its side effect — every torrent/usenet resolve adds the item
 * to the account, even cached ones. Private torrents are left intact (seeding).
 * Idempotent and safe to call with an already-aborted signal.
 */
export function removeDownloadOnAbort(
  signal: AbortSignal | undefined,
  download: { id?: string | number; private?: boolean } | undefined,
  remove: (id: string) => Promise<void>,
  onError?: (message: string) => void
): void {
  if (!signal || download?.id === undefined || download.private) return;
  const id = String(download.id);
  let done = false;
  const onAbort = () => {
    if (done) return;
    done = true;
    remove(id).catch((err) =>
      onError?.(
        `failed to remove download ${id} after failover abort: ${err?.message}`
      )
    );
  };
  if (signal.aborted) {
    onAbort();
    return;
  }
  signal.addEventListener('abort', onAbort, { once: true });
}

/** Encode the failover chain reference carried in the playback URL path. */
export function encodeFallbackKey(
  index: number,
  count: number,
  listKey: string
): string {
  return `${index}.${count}.${listKey}`;
}

/**
 * Decode the failover chain reference. Returns undefined for the placeholder or
 * any malformed value.
 */
export function decodeFallbackKey(
  fallbackKey: string | undefined
): { index: number; count: number; listKey: string } | undefined {
  if (!fallbackKey || fallbackKey === PLAYBACK_FALLBACK_PLACEHOLDER) {
    return undefined;
  }
  const parts = fallbackKey.split('.');
  if (parts.length !== 3) return undefined;
  const index = parseInt(parts[0], 10);
  const count = parseInt(parts[1], 10);
  const listKey = parts[2];
  if (isNaN(index) || isNaN(count) || !listKey) return undefined;
  return { index, count, listKey };
}
