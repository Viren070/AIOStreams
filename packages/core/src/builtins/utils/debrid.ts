import {
  BuiltinServiceId,
  constants,
  createLogger,
  getTimeTakenSincePoint,
  mergeParsedMediaInfos,
  parseMediaInfo,
  nextTurn,
  turnSpent,
} from '../../utils/index.js';
import {
  BuiltinDebridServices,
  DebridFile,
  getDebridService,
  selectFileInTorrentOrNZB,
  Torrent,
  TorrentWithSelectedFile,
  NZBWithSelectedFile,
  NZB,
  isSeasonWrong,
  isEpisodeWrong,
  isTitleWrong,
  isCountryWrong,
  DebridDownload,
  isNotVideoFile,
  hasTooManySelectableFiles,
  isTorrentDebridService,
  isUsenetDebridService,
  TitleMetadata,
  hashNzbUrl,
  sentNzbHash,
  parseFileNames,
} from '../../debrid/index.js';
import { ParsedResult } from '@aiostreams/release-parser';
import { parseTorrentTitleCached } from '../../parser/title.js';
import { isRecoveredAnimeEpisodeWrong } from '../../parser/anime-release.js';
import {
  recoverMovieRelease,
  recoverNzbRelease,
} from '../../parser/release.js';
import { recoverSeriesRelease } from '../../parser/series-release.js';
import { preprocessTitle, normaliseTitle } from '../../parser/utils.js';
export {
  extractInfoHashFromMagnet,
  extractTrackersFromMagnet,
  validateInfoHash,
} from '../../parser/utils.js';

const logger = createLogger('debrid');

type Metadata = TitleMetadata;

function getValidationFailureReason(
  rawTitle: string | undefined,
  parsed: ParsedResult,
  metadata: Metadata,
  confirmed: boolean | undefined,
  normTitles: Set<string> | null
): 'country' | 'title' | 'season' | 'episode' | null {
  if (confirmed !== true) {
    if (isCountryWrong(parsed, metadata)) return 'country';
    if (normTitles !== null) {
      const preprocessedTitle = preprocessTitle(
        parsed.title ?? '',
        [rawTitle],
        metadata.titles
      );
      if (
        !normTitles.has(normaliseTitle(preprocessedTitle)) &&
        isTitleWrong({ title: preprocessedTitle }, metadata) &&
        !(
          rawTitle &&
          !metadata.isAnime &&
          metadata.mediaType !== 'movie' &&
          recoverSeriesRelease(rawTitle, parsed, metadata) !== parsed
        )
      ) {
        return 'title';
      }
    }
  }
  if (isSeasonWrong(parsed, metadata)) return 'season';
  if (isEpisodeWrong(parsed, metadata)) return 'episode';
  return null;
}

/** Keep metadata-specific recovery in the request's map, never in the title cache. */
async function parseTorrentTitles(
  releases: readonly Torrent[],
  metadata: Metadata | undefined
): Promise<Map<string, ParsedResult>> {
  const titles = await parseFileNames(releases.map((item) => item.title ?? ''));
  if (metadata) {
    for (const [name, parsed] of titles) {
      if (turnSpent()) await nextTurn();
      titles.set(name, recoverMovieRelease(name, parsed, metadata));
    }
  }
  return titles;
}

/** Apply the same movie-title recovery before downloading a .torrent. */
export async function filterTorrentsBeforeFetch<T extends Torrent>(
  torrents: T[],
  metadata?: Metadata
): Promise<T[]> {
  if (!metadata || torrents.length === 0) return torrents;

  const parsedTitlesMap = await parseTorrentTitles(torrents, metadata);
  const normTitles: Set<string> | null = metadata.titles?.length
    ? new Set(metadata.titles.map(normaliseTitle))
    : null;

  const filtered = torrents.filter((torrent) => {
    const parsed = parsedTitlesMap.get(torrent.title ?? '');
    if (!parsed) return true;
    return !getValidationFailureReason(
      torrent.title,
      parsed,
      metadata,
      torrent.confirmed,
      normTitles
    );
  });

  if (filtered.length < torrents.length) {
    logger.debug(`Filtered torrents before .torrent download`, {
      before: torrents.length,
      after: filtered.length,
    });
  }

  return filtered;
}

/**
 * Check torrent availability across configured debrid services and select
 * matching video files using request-specific title recovery.
 */
export async function processTorrents(
  torrents: Torrent[],
  debridServices: BuiltinDebridServices,
  stremioId: string,
  metadata?: Metadata,
  clientIp?: string,
  checkOwned: boolean = true
): Promise<{
  results: TorrentWithSelectedFile[];
  errors: { serviceId: BuiltinServiceId; error: Error }[];
  serviceTimings: Record<
    string,
    {
      magnetCheckMs: number;
      processingMs: number;
      totalMs: number;
      cachedCount: number;
      uncachedCount: number;
      torrentsIn: number;
    }
  >;
}> {
  if (torrents.length === 0) {
    return { results: [], errors: [], serviceTimings: {} };
  }
  const results: TorrentWithSelectedFile[] = [];
  const errors: { serviceId: BuiltinServiceId; error: Error }[] = [];

  // Pre-compute title parsing once, shared across all parallel service calls.
  const parsedTitlesMap = await parseTorrentTitles(torrents, metadata);

  // Run all service checks in parallel and collect both results and errors
  const servicePromises = debridServices.map(async (service) => {
    try {
      const serviceResult = await processTorrentsForDebridService(
        torrents,
        service,
        stremioId,
        metadata,
        clientIp,
        checkOwned,
        parsedTitlesMap
      );
      return { serviceId: service.id, ...serviceResult, error: null };
    } catch (error) {
      if (error instanceof Error && error.stack) {
        delete error.stack;
      }
      logger.error(`Error processing torrents for ${service.id}:`, error);
      return {
        serviceId: service.id,
        results: [],
        error,
        magnetCheckMs: 0,
        processingMs: 0,
        totalMs: 0,
        cachedCount: 0,
        uncachedCount: 0,
        torrentsIn: torrents.length,
      };
    }
  });

  const settledResults = await Promise.all(servicePromises);

  const serviceTimings: Record<
    string,
    {
      magnetCheckMs: number;
      processingMs: number;
      totalMs: number;
      cachedCount: number;
      uncachedCount: number;
      torrentsIn: number;
      hasError?: boolean;
    }
  > = {};

  for (const {
    results: serviceResults,
    error,
    serviceId,
    magnetCheckMs,
    processingMs,
    totalMs,
    cachedCount,
    uncachedCount,
    torrentsIn,
  } of settledResults) {
    if (serviceResults && serviceResults.length > 0) {
      results.push(...serviceResults);
    }
    if (error instanceof Error) {
      errors.push({ serviceId, error });
    }
    serviceTimings[serviceId] = {
      magnetCheckMs,
      processingMs,
      totalMs,
      cachedCount,
      uncachedCount,
      torrentsIn,
      hasError: !!error,
    };
  }

  return { results, errors, serviceTimings };
}

/**
 * Validate torrent titles and select files for one service, sharing recovered
 * parses while retaining service-specific availability and timing results.
 */
async function processTorrentsForDebridService(
  torrents: Torrent[],
  service: BuiltinDebridServices[number],
  stremioId: string,
  metadata: Metadata | undefined,
  clientIp: string | undefined,
  checkOwned: boolean,
  parsedTitlesMap: Map<string, ParsedResult>
): Promise<{
  results: TorrentWithSelectedFile[];
  magnetCheckMs: number;
  processingMs: number;
  totalMs: number;
  cachedCount: number;
  uncachedCount: number;
  torrentsIn: number;
}> {
  const startTime = Date.now();
  const debridService = getDebridService(
    service.id,
    service.credential,
    clientIp
  );
  if (!isTorrentDebridService(debridService)) {
    logger.warn(
      `Service ${service.id} does not support torrents, skipping torrent processing`
    );
    return {
      results: [],
      magnetCheckMs: 0,
      processingMs: 0,
      totalMs: 0,
      cachedCount: 0,
      uncachedCount: 0,
      torrentsIn: 0,
    };
  }

  // Filter out library items that belong to a different service
  torrents = torrents.filter(
    (t) => !t.library || !t.indexer || t.indexer === service.id
  );

  if (torrents.length === 0) {
    return {
      results: [],
      magnetCheckMs: 0,
      processingMs: 0,
      totalMs: 0,
      cachedCount: 0,
      uncachedCount: 0,
      torrentsIn: 0,
    };
  }

  const results: TorrentWithSelectedFile[] = [];

  const settled = new Map<Torrent, DebridDownload['status']>();
  for (const torrent of torrents) {
    const status = debridService.knownStatus?.(torrent);
    if (status) settled.set(torrent, status);
  }
  const asked = [
    ...new Set(
      torrents.filter((t) => t.hash && !settled.has(t)).map((t) => t.hash!)
    ),
  ];
  const magnetCheckResults = asked.length
    ? await debridService.checkMagnets(asked, stremioId, checkOwned)
    : [];
  const magnetCheckMs = Date.now() - startTime;
  const magnetCheckTime = getTimeTakenSincePoint(startTime);
  logger.debug(`Retrieved magnet status from debrid`, {
    service: debridService.serviceName,
    magnetCount: torrents.length,
    cached: magnetCheckResults.filter((r) => r.status === 'cached').length,
    time: magnetCheckTime,
  });

  // Build O(1) hash lookup
  const magnetCheckMap = new Map<string, DebridDownload>();
  for (const result of magnetCheckResults) {
    if (result.hash) magnetCheckMap.set(result.hash, result);
  }

  const normTitles: Set<string> | null = metadata?.titles?.length
    ? new Set(metadata.titles.map(normaliseTitle))
    : null;

  // Filter torrents that pass validation checks
  let filteredFailed = 0,
    filteredTitle = 0,
    filteredSeason = 0,
    filteredEpisode = 0;
  const validTorrents: {
    torrent: Torrent;
    magnetCheckResult: DebridDownload | undefined;
    status: DebridDownload['status'] | undefined;
    parsedTitle: ParsedResult;
  }[] = [];
  for (const torrent of torrents) {
    if (turnSpent()) await nextTurn();
    const magnetCheckResult = torrent.hash
      ? magnetCheckMap.get(torrent.hash)
      : undefined;
    const status = settled.get(torrent) ?? magnetCheckResult?.status;
    if (status === 'failed') {
      filteredFailed++;
      continue;
    }
    const effectiveTitle = torrent.title ?? magnetCheckResult?.name ?? '';
    if (!parsedTitlesMap.has(effectiveTitle)) {
      parsedTitlesMap.set(
        effectiveTitle,
        recoverMovieRelease(
          effectiveTitle,
          parseTorrentTitleCached(effectiveTitle),
          metadata
        )
      );
    }
    const parsedTorrent = parsedTitlesMap.get(effectiveTitle);

    if (metadata && parsedTorrent) {
      const reason = getValidationFailureReason(
        torrent.title ?? magnetCheckResult?.name,
        parsedTorrent,
        metadata,
        torrent.confirmed,
        normTitles
      );
      if (reason === 'country' || reason === 'title') {
        filteredTitle++;
        continue;
      }
      if (reason === 'season') {
        filteredSeason++;
        continue;
      }
      if (reason === 'episode') {
        filteredEpisode++;
        continue;
      }
    }

    if (hasTooManySelectableFiles(magnetCheckResult?.files)) {
      logger.debug(`Skipping torrent with too many files to select from`, {
        service: service.id,
        torrent: torrent.title,
        files: magnetCheckResult?.files?.length,
      });
      continue;
    }

    validTorrents.push({
      torrent,
      magnetCheckResult,
      status,
      parsedTitle: parsedTorrent!,
    });
  }

  // Parse files only for valid torrents
  const allFileStrings: string[] = [];
  for (const { magnetCheckResult } of validTorrents) {
    if (magnetCheckResult?.files && Array.isArray(magnetCheckResult.files)) {
      for (const file of magnetCheckResult.files) {
        if (isNotVideoFile(file)) continue;
        allFileStrings.push(file.name ?? '');
      }
    }
  }

  const parsedFiles = await parseFileNames(allFileStrings);

  for (const [title, parsed] of parsedTitlesMap.entries()) {
    parsedFiles.set(title, parsed);
  }

  logger.debug(`Parsed file strings for debrid`, {
    service: service.id,
    validTorrents: validTorrents.length,
    totalFileStrings: allFileStrings.length,
  });

  for (const { torrent, magnetCheckResult, status } of validTorrents) {
    if (turnSpent()) await nextTurn();
    let file: DebridFile | undefined;

    file = magnetCheckResult
      ? await selectFileInTorrentOrNZB(
          torrent,
          magnetCheckResult,
          parsedFiles,
          metadata,
          {
            useLevenshteinMatching: false,
            skipSeasonEpisodeCheck: torrent.confirmed,
          }
        )
      : { name: torrent.title, size: torrent.size, index: -1 };

    if (file) {
      const parsedMediaInfo = mergeParsedMediaInfos(
        torrent.parsedMediaInfo,
        parseMediaInfo(file.mediaInfo, file.mediaInfoSource)
      );

      results.push({
        ...torrent,
        title: torrent.title ?? magnetCheckResult?.name,
        size: magnetCheckResult?.size || torrent.size,
        seeders: magnetCheckResult?.seeders ?? torrent.seeders,
        indexer: torrent.library ? undefined : torrent.indexer,
        file,
        parsedMediaInfo,
        service: {
          id: service.id,
          // The account lists queued and stalled items too, so it is not proof.
          cached:
            (status === 'cached' && file.complete !== false) ||
            torrent.library === true,
          library: (magnetCheckResult?.library || torrent.library) === true,
        },
      });
    }
  }

  logger.debug(`Finished processing of torrents`, {
    service: service.id,
    torrents: torrents.length,
    validTorrents: validTorrents.length,
    finalTorrents: results.length,
    totalTime: getTimeTakenSincePoint(startTime),
    checkTime: magnetCheckTime,
  });

  const totalMs = Date.now() - startTime;
  const cachedCount = results.filter((r) => r.service?.cached === true).length;
  const uncachedCount = results.filter(
    (r) => r.service?.cached === false
  ).length;
  return {
    results,
    magnetCheckMs,
    processingMs: totalMs - magnetCheckMs,
    totalMs,
    cachedCount,
    uncachedCount,
    torrentsIn: torrents.length,
  };
}

/**
 * Validate supplied torrent metadata and choose matching inner video files for
 * direct P2P streams without making debrid availability calls.
 */
export async function processTorrentsForP2P(
  torrents: Torrent[],
  metadata?: Metadata
): Promise<TorrentWithSelectedFile[]> {
  const results: TorrentWithSelectedFile[] = [];

  // Parse only torrent titles and perform validation checks
  const parsedTitlesMap = await parseTorrentTitles(torrents, metadata);

  // Filter torrents that pass validation checks
  const validTorrents: { torrent: Torrent; parsedTitle: ParsedResult }[] = [];
  for (const torrent of torrents) {
    const parsedTorrent = parsedTitlesMap.get(torrent.title ?? '');
    if (metadata && parsedTorrent) {
      if (isCountryWrong(parsedTorrent, metadata)) {
        continue;
      }
      if (isSeasonWrong(parsedTorrent, metadata)) {
        continue;
      }
      if (isEpisodeWrong(parsedTorrent, metadata)) {
        continue;
      }
    }
    if (hasTooManySelectableFiles(torrent.files)) {
      logger.debug(`Skipping torrent with too many files to select from`, {
        torrent: torrent.title,
        files: torrent.files?.length,
      });
      continue;
    }
    validTorrents.push({ torrent, parsedTitle: parsedTorrent! });
  }

  // Parse files only for valid torrents
  const allFileStrings: string[] = [];
  for (const { torrent } of validTorrents) {
    if (torrent.files && Array.isArray(torrent.files)) {
      for (const file of torrent.files) {
        if (isNotVideoFile(file)) continue;
        allFileStrings.push(file.name ?? '');
      }
    }
  }

  const parsedFiles = await parseFileNames(allFileStrings);

  for (const { torrent } of validTorrents) {
    if (turnSpent()) await nextTurn();
    let file: DebridFile | undefined;

    file = torrent.files
      ? await selectFileInTorrentOrNZB(
          torrent,
          {
            id: 'p2p',
            name: torrent.title,
            private: torrent.private,
            size: torrent.size,
            status: 'downloaded',
            files: torrent.files,
          },
          parsedFiles,
          metadata,
          {
            useLevenshteinMatching: false,
          }
        )
      : undefined;

    if (file) {
      results.push({
        ...torrent,
        file,
      });
    }
  }

  return results;
}

/**
 * Check NZBs across Usenet-capable services, sharing recovered title parses and
 * collecting results and errors independently for each service.
 */
export async function processNZBs(
  nzbs: NZB[],
  debridServices: BuiltinDebridServices,
  stremioId: string,
  metadata?: Metadata,
  clientIp?: string,
  checkOwned: boolean = true
): Promise<{
  results: NZBWithSelectedFile[];
  errors: { serviceId: BuiltinServiceId; error: Error }[];
}> {
  if (nzbs.length === 0) {
    return { results: [], errors: [] };
  }
  const results: NZBWithSelectedFile[] = [];
  const errors: { serviceId: BuiltinServiceId; error: Error }[] = [];

  // Compare recovery with the same parse even if the global cache evicts
  // the title while a service is checking NZBs.
  const originalTitles = await parseFileNames(nzbs.map((n) => n.title ?? ''));
  const parsedTitlesMap = new Map<string, ParsedResult>();

  const servicePromises = debridServices.map(async (service) => {
    try {
      const serviceResults = await processNZBsForDebridService(
        nzbs,
        service,
        stremioId,
        metadata,
        clientIp,
        checkOwned,
        originalTitles,
        parsedTitlesMap
      );
      return { serviceId: service.id, results: serviceResults, error: null };
    } catch (error) {
      if (error instanceof Error && error.stack) {
        delete error.stack;
      }
      logger.error(`Error processing NZBs for ${service.id}:`, error);
      return { serviceId: service.id, results: [], error };
    }
  });

  const settledResults = await Promise.all(servicePromises);

  for (const { results: serviceResults, error, serviceId } of settledResults) {
    if (serviceResults && serviceResults.length > 0) {
      results.push(...serviceResults);
    }
    if (error instanceof Error) {
      errors.push({ serviceId, error });
    }
  }

  return { results, errors };
}

/**
 * Validate recovered NZB titles and choose video files for one Usenet service,
 * retaining absolute-episode mismatch rejection and file-count limits.
 */
async function processNZBsForDebridService(
  nzbs: NZB[],
  service: BuiltinDebridServices[number],
  stremioId: string,
  metadata: Metadata | undefined,
  clientIp: string | undefined,
  checkOwned: boolean,
  originalTitles: Map<string, ParsedResult>,
  parsedTitlesMap: Map<string, ParsedResult>
): Promise<NZBWithSelectedFile[]> {
  const startTime = Date.now();
  const debridService = getDebridService(
    service.id,
    service.credential,
    clientIp
  );
  if (!isUsenetDebridService(debridService)) {
    logger.warn(
      `Service ${service.id} does not support usenet, skipping NZB processing`
    );
    return [];
  }

  nzbs = nzbs.filter(
    (n) => !n.library || !n.indexer || n.indexer === service.id
  );

  if (nzbs.length === 0) {
    return [];
  }

  const results: NZBWithSelectedFile[] = [];

  // A service checks the hash of the URL it is sent, which can be our NZB
  // proxy's rather than the one behind it. TorBox hashes it without cleaning.
  if (service.id !== constants.AIOSTREAMS_SERVICE) {
    nzbs = nzbs.map((nzb) =>
      nzb.nzb
        ? {
            ...nzb,
            hash:
              service.id === 'torbox'
                ? hashNzbUrl(nzb.nzb, false)
                : sentNzbHash(nzb.nzb),
          }
        : nzb
    );
  }

  const nzbCheckResults = await debridService.checkNzbs(
    nzbs.map((nzb) => ({ name: nzb.title, hash: nzb.hash })),
    checkOwned
  );

  logger.debug(`Retrieved NZB status from debrid`, {
    service: debridService.serviceName,
    nzbCount: nzbs.length,
    timeTaken: getTimeTakenSincePoint(startTime),
  });

  const nzbCheckMap = new Map<string, DebridDownload>();
  for (const result of nzbCheckResults) {
    if (result.hash) nzbCheckMap.set(result.hash, result);
  }

  const normTitles: Set<string> | null = metadata?.titles?.length
    ? new Set(metadata.titles.map(normaliseTitle))
    : null;

  // Filter NZBs that pass validation checks
  const validNZBs: {
    nzb: NZB;
    nzbCheckResult: DebridDownload | undefined;
    parsedTitle: ParsedResult;
  }[] = [];
  for (const nzb of nzbs) {
    if (turnSpent()) await nextTurn();
    const nzbCheckResult = nzbCheckMap.get(nzb.hash ?? '');
    if (nzbCheckResult?.status === 'failed') {
      logger.debug(`Skipping NZB as its status is failed`, {
        service: service.id,
        nzb: nzb.title,
      });
      continue;
    }
    const effectiveTitle = nzb.title ?? nzbCheckResult?.name ?? '';
    let originalParsed = originalTitles.get(effectiveTitle);
    if (!originalParsed) {
      // A service can supply a name missing from the indexer result.
      originalParsed = parseTorrentTitleCached(effectiveTitle);
      originalTitles.set(effectiveTitle, originalParsed);
    }
    const parsedNzb =
      parsedTitlesMap.get(effectiveTitle) ??
      recoverNzbRelease(effectiveTitle, originalParsed, metadata);
    parsedTitlesMap.set(effectiveTitle, parsedNzb);
    if (metadata) {
      const reason =
        parsedNzb !== originalParsed &&
        isRecoveredAnimeEpisodeWrong(parsedNzb, metadata)
          ? 'absolute-episode'
          : getValidationFailureReason(
              nzb.title ?? nzbCheckResult?.name,
              parsedNzb,
              metadata,
              nzb.confirmed,
              normTitles
            );
      if (reason) {
        continue;
      }
    }

    if (hasTooManySelectableFiles(nzbCheckResult?.files)) {
      logger.debug(`Skipping NZB with too many files to select from`, {
        service: service.id,
        nzb: nzb.title,
        files: nzbCheckResult?.files?.length,
      });
      continue;
    }

    validNZBs.push({ nzb, nzbCheckResult, parsedTitle: parsedNzb });
  }

  // Parse files only for valid NZBs
  const allFileStrings: string[] = [];
  for (const { nzbCheckResult } of validNZBs) {
    if (nzbCheckResult?.files && Array.isArray(nzbCheckResult.files)) {
      for (const file of nzbCheckResult.files) {
        if (isNotVideoFile(file)) continue;
        allFileStrings.push(file.name ?? '');
      }
    }
  }

  const parsedFiles = await parseFileNames(allFileStrings);

  for (const [title, parsed] of parsedTitlesMap.entries()) {
    parsedFiles.set(title, parsed);
  }

  for (const { nzb, nzbCheckResult } of validNZBs) {
    if (turnSpent()) await nextTurn();
    let file: DebridFile | undefined;

    file = nzbCheckResult
      ? await selectFileInTorrentOrNZB(
          nzb,
          nzbCheckResult,
          parsedFiles,
          metadata,
          {
            useLevenshteinMatching: false,
            skipSeasonEpisodeCheck: nzb.confirmed,
          }
        )
      : { name: nzb.title, size: nzb.size, index: -1 };

    if (file) {
      results.push({
        ...nzb,
        title: nzb.title ?? nzbCheckResult?.name,
        size: nzbCheckResult?.size || nzb.size,
        indexer: nzb.library ? undefined : nzb.indexer,
        file,
        parsedMediaInfo: mergeParsedMediaInfos(
          nzb.parsedMediaInfo,
          parseMediaInfo(file.mediaInfo, file.mediaInfoSource)
        ),
        service: {
          id: service.id,
          cached: nzbCheckResult?.status === 'cached' || nzb.library === true,
          library: (nzbCheckResult?.library || nzb.library) === true,
        },
      });
    }
  }

  logger.debug(`Finished processing of NZBs`, {
    service: service.id,
    nzbs: nzbs.length,
    validNzbs: validNZBs.length,
    finalNzbs: results.length,
    totalTime: getTimeTakenSincePoint(startTime),
  });

  return results;
}
