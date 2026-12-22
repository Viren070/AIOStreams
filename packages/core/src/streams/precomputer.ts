import { ParsedStream, UserData } from '../db/schemas.js';
import {
  createLogger,
  RegexAccess,
  formRegexFromKeywords,
  compileRegex,
  parseRegex,
  regexTest,
  getSimpleTextHash,
} from '../utils/index.js';
import {
  StreamSelector,
  extractNamesFromExpression,
} from '../parser/streamExpression.js';
import { StreamContext } from './context.js';
import { makeRoom } from '../utils/lru.js';
import { matchPatterns } from '../offload/patterns.js';

const logger = createLogger('precomputer');

const RANKED_REGEX_SLICE_MS = 8;
// Yielding after a stage's last expression would let a later addon exit first.
const SEL_SLICE_MS = 8;

interface RankedRegexMatch {
  /** Shared between streams and requests: copy, never mutate. */
  readonly matched: readonly string[];
  readonly totalScore: number;
}

const MAX_RANKED_REGEX_RESULTS = 20_000;
// Outliers are only memoised within the request.
const MAX_SHARED_RANKED_KEY_LENGTH = 1_024;
const MAX_SHARED_RANKED_MATCHED_NAMES = 64;
/**
 * Ranked regex results shared across requests, keyed by the pattern list and
 * the filename/folder pair. Users of one synced list or template share them.
 */
const rankedRegexResults = new Map<string, RankedRegexMatch>();

export interface PrecomputeSubTimings {
  /** Time spent computing preferred regex/keyword matches (per-stream). */
  preferredRegexMs: number;
  /** Time spent computing ranked regex pattern scores (per-stream). */
  rankedRegexMs: number;
  /** Time spent evaluating ranked stream expressions (SEL). */
  rankedSELMs: number;
  /** Time spent evaluating preferred stream expressions (SEL). */
  preferredSELMs: number;
  /** Combined wall-clock time for all four stages. */
  totalMs: number;
}

class StreamPrecomputer {
  private userData: UserData;
  private accumulatedTimings: PrecomputeSubTimings;

  constructor(userData: UserData) {
    this.userData = userData;
    this.accumulatedTimings = {
      preferredRegexMs: 0,
      rankedRegexMs: 0,
      rankedSELMs: 0,
      preferredSELMs: 0,
      totalMs: 0,
    };
  }

  /** Returns accumulated precompute timings for this request (fetcher + pipeline runs combined). */
  public getPrecomputeTimings(): PrecomputeSubTimings {
    return { ...this.accumulatedTimings };
  }

  /** Resets accumulated timings for a new request (call once per getStreams invocation). */
  public resetPrecomputeTimings(): void {
    this.accumulatedTimings = {
      preferredRegexMs: 0,
      rankedRegexMs: 0,
      rankedSELMs: 0,
      preferredSELMs: 0,
      totalMs: 0,
    };
  }

  /**
   * Precompute SeaDex only - runs BEFORE filtering so seadex() works in Included SEL
   * Uses StreamContext's cached SeaDex data when available.
   */
  public async precomputeSeaDexOnly(
    streams: ParsedStream[],
    context: StreamContext
  ): Promise<number> {
    const start = Date.now();
    if (!context.isAnime || this.userData.enableSeadex === false) {
      return 0;
    }

    // Wait for SeaDex data if it's being fetched
    const seadexResult = await context.getSeaDex();
    if (!seadexResult) {
      return Date.now() - start;
    }

    this.precomputeSeaDexFromResult(
      streams,
      seadexResult,
      context.animeEntry?.mappings?.anilistId
    );
    return Date.now() - start;
  }

  /**
   * Precompute preferred matches - runs AFTER filtering on fewer streams.
   * When `skipPerStreamIds` is provided, per-stream operations (regex/keyword matching)
   * skip streams that were already precomputed (e.g. in the fetcher).
   * SEL-based operations always re-evaluate against the full stream list since
   * selections can depend on the composition of the entire set.
   */
  public async precomputePreferred(
    streams: ParsedStream[],
    context: StreamContext,
    skipPerStreamIds?: Set<string>
  ): Promise<PrecomputeSubTimings> {
    const start = Date.now();
    // preferred regex / keywords --> ranked regex patterns --> ranked stream expressions --> preferred stream expressions
    // this is the optimal order so that regexMatched can be used in RSE/PSE and streamExpressionScore and regexScore can be used in PSE
    const preferredRegexMs = await this.precomputePreferredRegexMatches(
      streams,
      context,
      skipPerStreamIds
    );
    const rankedRegexMs = await this.precomputeRankedRegexPatterns(
      streams,
      context,
      skipPerStreamIds
    );
    const rankedSELMs = await this.precomputeRankedStreamExpressions(
      streams,
      context
    );
    const preferredSELMs = await this.precomputePreferredExpressionMatches(
      streams,
      context
    );
    const totalMs = Date.now() - start;
    logger.debug(
      {
        took: totalMs,
        skipped: skipPerStreamIds?.size ?? 0,
        preferredRegexMs,
        rankedRegexMs,
        rankedSELMs,
        preferredSELMs,
      },
      'precompute complete'
    );
    // Accumulate into per-request totals (mirrors how filterer accumulates filterTimings)
    this.accumulatedTimings.preferredRegexMs += preferredRegexMs;
    this.accumulatedTimings.rankedRegexMs += rankedRegexMs;
    this.accumulatedTimings.rankedSELMs += rankedSELMs;
    this.accumulatedTimings.preferredSELMs += preferredSELMs;
    this.accumulatedTimings.totalMs += totalMs;
    return {
      preferredRegexMs,
      rankedRegexMs,
      rankedSELMs,
      preferredSELMs,
      totalMs,
    };
  }

  /**
   * Precompute ranked stream expression scores.
   * Each stream accumulates scores from all matching expressions.
   */
  private async precomputeRankedStreamExpressions(
    streams: ParsedStream[],
    context: StreamContext
  ): Promise<number> {
    if (
      !this.userData.rankedStreamExpressions?.length ||
      streams.length === 0
    ) {
      return 0;
    }
    const start = Date.now();

    const selector = new StreamSelector(context.toExpressionContext());

    // initialise each stream's score and match list, and build an id -> stream
    // map so we can resolve back to original references after selector.select()
    const streamsById = new Map<string, ParsedStream>();
    for (const stream of streams) {
      stream.streamExpressionScore = 0;
      stream.rankedStreamExpressionsMatched = [];
      streamsById.set(stream.id, stream);
    }

    let sliceStart: number | undefined;
    for (const { expression, score, enabled } of this.userData
      .rankedStreamExpressions) {
      if (enabled === false) {
        continue;
      }
      if (sliceStart === undefined) {
        sliceStart = performance.now();
      } else if (performance.now() - sliceStart >= SEL_SLICE_MS) {
        await new Promise((resolve) => setImmediate(resolve));
        sliceStart = performance.now();
      }

      try {
        const selectedStreams = await selector.select(streams, expression);
        const exprNames = extractNamesFromExpression(expression);

        for (const selected of selectedStreams) {
          const stream = streamsById.get(selected.id);
          if (!stream) continue;
          stream.streamExpressionScore =
            (stream.streamExpressionScore ?? 0) + score;
          if (exprNames) {
            stream.rankedStreamExpressionsMatched = [
              ...(stream.rankedStreamExpressionsMatched ?? []),
              ...exprNames,
            ];
          }
        }
      } catch (error) {
        logger.error(
          {
            expression,
            err: error instanceof Error ? error.message : String(error),
          },
          'failed to apply ranked stream expression'
        );
      }
    }

    const nonZeroScores = streams.filter(
      (s) => (s.streamExpressionScore ?? 0) !== 0
    ).length;

    logger.debug(
      { streams: streams.length, nonZeroScores, took: Date.now() - start },
      'ranked stream expressions computed'
    );
    return Date.now() - start;
  }

  private async precomputeRankedRegexPatterns(
    streams: ParsedStream[],
    context: StreamContext,
    skipStreamIds?: Set<string>
  ): Promise<number> {
    if (!this.userData.rankedRegexPatterns?.length || streams.length === 0) {
      return 0;
    }
    const start = Date.now();

    const permitted = await context.getPermittedPatterns();
    const entries = RegexAccess.partitionPatterns(
      this.userData.rankedRegexPatterns.map((entry) => entry.pattern),
      permitted
    );
    if (entries.allowed.length === 0) return Date.now() - start;
    const usable = new Set(entries.allowed);

    const regexes = await Promise.all(
      this.userData.rankedRegexPatterns
        .filter((entry) => usable.has(entry.pattern))
        .map(async (entry) => ({
          ...entry,
          regex: await compileRegex(entry.pattern),
        }))
    );

    const streamsToProcess = skipStreamIds
      ? streams.filter((s) => !skipStreamIds.has(s.id))
      : streams;

    const signature = getSimpleTextHash(
      JSON.stringify(regexes.map((r) => [r.pattern, r.name, r.score]))
    );
    // Either name may contain any character, so no separator is safe.
    const keyOf = (stream: ParsedStream) =>
      JSON.stringify([stream.filename, stream.folderName ?? '']);
    const unseen = new Set<string>();
    for (const stream of streamsToProcess) {
      if (!stream.filename) continue;
      if (rankedRegexResults.has(signature + keyOf(stream))) continue;
      unseen.add(stream.filename);
      if (stream.folderName) unseen.add(stream.folderName);
    }
    const offloaded = await matchPatterns(
      regexes.map((r) => r.pattern),
      unseen
    );
    /** The patterns either name matches; those the worker missed are tested here. */
    const matchedBy = (filename: string, folderName?: string) => {
      const file = offloaded.get(filename);
      const folder = folderName ? offloaded.get(folderName) : [];
      if (file && folder) {
        const either = new Set([...file, ...folder]);
        return regexes.filter((_, i) => either.has(i));
      }
      return regexes.filter(
        ({ regex }) =>
          regexTest(regex, filename) ||
          (folderName && regexTest(regex, folderName))
      );
    };
    const matches = new Map<string, RankedRegexMatch>();
    let cacheHits = 0;
    let cacheMisses = 0;
    let sliceStart = performance.now();
    for (const stream of streamsToProcess) {
      if (!stream.filename) {
        continue;
      }
      const key = keyOf(stream);
      let match = matches.get(key);
      if (!match) {
        if (
          matches.size > 0 &&
          performance.now() - sliceStart >= RANKED_REGEX_SLICE_MS
        ) {
          await new Promise((resolve) => setImmediate(resolve));
          sliceStart = performance.now();
        }
        const sharedKey = signature + key;
        match = rankedRegexResults.get(sharedKey);
        if (match) {
          cacheHits++;
          rankedRegexResults.delete(sharedKey);
          rankedRegexResults.set(sharedKey, match);
        } else {
          cacheMisses++;
          const matched: string[] = [];
          let totalScore = 0;
          for (const { name, score } of matchedBy(
            stream.filename,
            stream.folderName
          )) {
            if (name) matched.push(name);
            totalScore += score;
          }
          match = { matched, totalScore };
          if (
            key.length <= MAX_SHARED_RANKED_KEY_LENGTH &&
            matched.length <= MAX_SHARED_RANKED_MATCHED_NAMES
          ) {
            makeRoom(rankedRegexResults, MAX_RANKED_REGEX_RESULTS);
            rankedRegexResults.set(sharedKey, match);
          }
        }
        matches.set(key, match);
      }
      if (match.matched.length > 0) {
        stream.rankedRegexesMatched = [...match.matched];
        stream.regexScore = match.totalScore;
      }
    }

    logger.debug(
      {
        matched: streams.filter((s) => s.rankedRegexesMatched?.length).length,
        streams: streams.length,
        cacheHits,
        cacheMisses,
        took: Date.now() - start,
      },
      'ranked regex patterns computed'
    );
    return Date.now() - start;
  }

  /**
   * Apply SeaDex tags to streams using pre-fetched SeaDex data
   */
  private precomputeSeaDexFromResult(
    streams: ParsedStream[],
    seadexResult: {
      bestHashes: Set<string>;
      allHashes: Set<string>;
      bestGroups: Set<string>;
      allGroups: Set<string>;
    },
    anilistId: string | number | undefined
  ) {
    if (
      seadexResult.bestHashes.size === 0 &&
      seadexResult.allHashes.size === 0 &&
      seadexResult.bestGroups.size === 0 &&
      seadexResult.allGroups.size === 0
    ) {
      logger.debug({ anilistId }, 'no seadex releases found');
      return;
    }

    logger.debug(
      {
        anilistId,
        bestHashes: Array.from(seadexResult.bestHashes),
        allHashes: Array.from(seadexResult.allHashes),
        bestGroups: Array.from(seadexResult.bestGroups),
        allGroups: Array.from(seadexResult.allGroups),
      },
      'applying seadex tags'
    );
    let seadexBestCount = 0;
    let seadexCount = 0;
    let seadexGroupMatchCount = 0;

    for (const stream of streams) {
      const infoHash = stream.torrent?.infoHash?.toLowerCase();

      if (infoHash && seadexResult.allHashes.has(infoHash)) {
        stream.seadex = {
          isBest: seadexResult.bestHashes.has(infoHash),
          isSeadex: true,
          method: 'hash',
        };

        if (stream.seadex.isBest) {
          seadexBestCount++;
        }
        seadexCount++;
        continue;
      }

      // Group matching covers releases whose hashes SeaDex redacts
      // (private trackers).
      const releaseGroup = stream.parsedFile?.releaseGroup?.toLowerCase();
      if (releaseGroup && seadexResult.allGroups.has(releaseGroup)) {
        stream.seadex = {
          isBest: seadexResult.bestGroups.has(releaseGroup),
          isSeadex: true,
          method: 'group',
        };

        if (stream.seadex.isBest) {
          seadexBestCount++;
        }
        seadexCount++;
        seadexGroupMatchCount++;
      }
    }

    if (seadexCount > 0) {
      logger.debug(
        {
          tagged: seadexCount,
          best: seadexBestCount,
          groupMatched: seadexGroupMatchCount,
          anilistId,
        },
        'seadex tagging complete'
      );
    }
  }

  /**
   * Precompute preferred regex, keyword, and stream expression matches.
   * When `skipStreamIds` is provided, per-stream keyword and regex matching
   * is skipped for those streams (they were already computed in the fetcher).
   */
  private async precomputePreferredRegexMatches(
    streams: ParsedStream[],
    context: StreamContext,
    skipStreamIds?: Set<string>
  ): Promise<number> {
    const start = Date.now();
    const permitted = await context.getPermittedPatterns();
    const usable = new Set(
      RegexAccess.partitionPatterns(
        this.userData.preferredRegexPatterns?.map((p) => p.pattern) ?? [],
        permitted
      ).allowed
    );
    const entries = (this.userData.preferredRegexPatterns ?? []).filter((p) =>
      usable.has(p.pattern)
    );
    const preferredRegexPatterns = entries.length
      ? await Promise.all(
          entries.map(async (pattern) => {
            return {
              name: pattern.name,
              negate: parseRegex(pattern.pattern).flags.includes('n'),
              pattern: await compileRegex(pattern.pattern),
            };
          })
        )
      : undefined;
    const preferredKeywordsPatterns = this.userData.preferredKeywords
      ? await formRegexFromKeywords(this.userData.preferredKeywords)
      : undefined;

    if (
      !preferredRegexPatterns &&
      !preferredKeywordsPatterns &&
      !this.userData.preferredStreamExpressions?.length
    ) {
      return 0;
    }

    const streamsToProcess = skipStreamIds
      ? streams.filter((s) => !skipStreamIds.has(s.id))
      : streams;

    if (preferredKeywordsPatterns) {
      streamsToProcess.forEach((stream) => {
        stream.keywordMatched =
          regexTest(preferredKeywordsPatterns, stream.filename || '') ||
          regexTest(preferredKeywordsPatterns, stream.folderName || '') ||
          regexTest(
            preferredKeywordsPatterns,
            stream.parsedFile?.releaseGroup || ''
          ) ||
          regexTest(preferredKeywordsPatterns, stream.indexer || '');
      });
    }
    const determineMatch = (
      stream: ParsedStream,
      regexPattern: { pattern: RegExp; negate: boolean },
      attribute?: string
    ) => {
      return attribute ? regexTest(regexPattern.pattern, attribute) : false;
    };
    if (preferredRegexPatterns) {
      streamsToProcess.forEach((stream) => {
        for (let i = 0; i < preferredRegexPatterns.length; i++) {
          // if negate, then the pattern must not match any of the attributes
          // and if the attribute is undefined, then we can consider that as a non-match so true
          const regexPattern = preferredRegexPatterns[i];
          const filenameMatch = determineMatch(
            stream,
            regexPattern,
            stream.filename
          );
          const folderNameMatch = determineMatch(
            stream,
            regexPattern,
            stream.folderName
          );
          const releaseGroupMatch = determineMatch(
            stream,
            regexPattern,
            stream.parsedFile?.releaseGroup
          );
          const indexerMatch = determineMatch(
            stream,
            regexPattern,
            stream.indexer
          );
          let match =
            filenameMatch ||
            folderNameMatch ||
            releaseGroupMatch ||
            indexerMatch;
          match = regexPattern.negate ? !match : match;
          if (match) {
            stream.regexMatched = {
              name: regexPattern.name,
              pattern: regexPattern.pattern.source,
              index: i,
            };
            break;
          }
        }
      });
    }
    return Date.now() - start;
  }

  private async precomputePreferredExpressionMatches(
    streams: ParsedStream[],
    context: StreamContext
  ): Promise<number> {
    const start = Date.now();
    if (this.userData.preferredStreamExpressions?.length) {
      const selector = new StreamSelector(context.toExpressionContext());
      const streamToConditionIndex = new Map<string, number>();

      // Go through each preferred filter condition, from highest to lowest priority.
      let sliceStart: number | undefined;
      for (
        let i = 0;
        i < this.userData.preferredStreamExpressions.length;
        i++
      ) {
        const item = this.userData.preferredStreamExpressions[i];
        const { expression, enabled } = item;
        if (!enabled) continue;
        if (sliceStart === undefined) {
          sliceStart = performance.now();
        } else if (performance.now() - sliceStart >= SEL_SLICE_MS) {
          await new Promise((resolve) => setImmediate(resolve));
          sliceStart = performance.now();
        }

        // From the streams that haven't been matched to a higher-priority condition yet...
        const availableStreams = streams.filter(
          (stream) => !streamToConditionIndex.has(stream.id)
        );

        // ...select the ones that match the current condition.
        try {
          const selectedStreams = await selector.select(
            availableStreams,
            expression
          );

          // And for each of those, record that this is the best condition they've matched so far.
          for (const stream of selectedStreams) {
            streamToConditionIndex.set(stream.id, i);
          }
        } catch (error) {
          logger.error(
            {
              expression,
              err: error instanceof Error ? error.message : String(error),
            },
            'failed to apply preferred stream expression'
          );
        }
      }

      // Now, apply the results to the original streams list.
      for (const stream of streams) {
        const conditionIndex = streamToConditionIndex.get(stream.id);
        if (conditionIndex !== undefined) {
          const expression =
            this.userData.preferredStreamExpressions[conditionIndex].expression;
          stream.streamExpressionMatched = {
            index: conditionIndex,
            name: extractNamesFromExpression(expression)?.[0],
          };
        }
      }
    }
    return Date.now() - start;
  }
}

export default StreamPrecomputer;
