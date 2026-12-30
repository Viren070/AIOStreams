import {
  MEDIA_INFO_QUALITY_TIERS,
  type FailoverContentType,
  type MediaInfoQualityTier,
  ParsedStream,
  UserData,
} from '../db/schemas.js';
import {
  createLogger,
  DSU,
  getSimpleTextHash,
  constants,
  hasTrackLists,
} from '../utils/index.js';
import StreamUtils, { shouldPassthroughStage } from './utils.js';
import { shouldProxyStream } from './proxifier.js';
import { isExternalDebridFailover } from '../main/play-chain.js';
import { PLAYBACK_PATH_PREFIX } from '../debrid/utils.js';
import { arrayMerge } from '../parser/merge.js';
import { stripRepostSuffixes } from '../parser/title.js';

type MergeOptions = NonNullable<NonNullable<UserData['deduplicator']>['merge']>;
type FailoverVariant = NonNullable<ParsedStream['failoverVariants']>[number];
type Tiebreaker = NonNullable<
  NonNullable<UserData['deduplicator']>['tiebreakers']
>[number];
type TiebreakerCmp = (
  a: ParsedStream,
  b: ParsedStream,
  type: string,
  position: 'before_addon' | 'after_addon' | 'any'
) => number;

const logger = createLogger('deduplicator');

/**
 * Build the seeders/age tiebreaker comparator from the user's config. Shared by
 * winner selection and same-release variant ordering so both honour the same
 * `torrent_seeders` / `usenet_age` settings. `position: 'any'` applies an enabled
 * tiebreaker regardless of its before/after-addon placement (used for variant
 * ordering, which has no addon-order step).
 */
function makeTiebreakerCmp(tiebreakers: Tiebreaker[]): TiebreakerCmp {
  const seedersEntry = tiebreakers.find((t) => t.type === 'torrent_seeders');
  const usenetEntry = tiebreakers.find((t) => t.type === 'usenet_age');
  return (a, b, type, position) => {
    if (
      seedersEntry &&
      (position === 'any' || seedersEntry.position === position) &&
      (type === 'p2p' || type === 'uncached') &&
      a.torrent?.seeders !== undefined &&
      b.torrent?.seeders !== undefined &&
      (a.torrent.seeders || 0) !== (b.torrent.seeders || 0)
    ) {
      return (b.torrent.seeders || 0) - (a.torrent.seeders || 0);
    }
    if (
      usenetEntry &&
      (position === 'any' || usenetEntry.position === position) &&
      (type === 'usenet' || type === 'stremio-usenet') &&
      a.age !== undefined &&
      b.age !== undefined &&
      Math.abs(a.age - b.age) > 24
    ) {
      return a.age - b.age;
    }
    return 0;
  };
}

type Deduplicator = NonNullable<UserData['deduplicator']>;

function dedupKeys(
  stream: ParsedStream,
  keys: NonNullable<Deduplicator['keys']>,
  smartDetect: Pick<
    Deduplicator,
    'smartDetectAttributes' | 'smartDetectRounding'
  > = {}
): string[] {
  const streamKeys: string[] = [];

  if (keys.includes('filename') && stream.filename) {
    // Strip repost suffixes first: in `Name.mkv-xpost` the extension is
    // only at the end once the suffix is gone.
    let normalisedFilename = stripRepostSuffixes(stream.filename)
      .replace(
        /(mkv|mp4|avi|mov|wmv|flv|webm|m4v|mpg|mpeg|3gp|3g2|m2ts|ts|vob|ogv|ogm|divx|xvid|rm|rmvb|asf|mxf|mka|mks|mk3d|webm|f4v|f4p|f4a|f4b)$/i,
        ''
      )
      .replace(/[^\p{L}\p{N}+]/gu, '')
      .replace(/\s+/g, '')
      .toLowerCase();
    streamKeys.push(`filename:${normalisedFilename}`);
  }

  const isUsenet = stream.type === 'usenet' || stream.type === 'stremio-usenet';

  // Some addons provide fileIdx (to distinguish multiple files
  // within a single torrent), while others don't. This creates an unavoidable trade-off
  // where addons that provide fileIdx will not deduplicate properly with those that don't
  // via infoHash alone.
  if (keys.includes('infoHash') && stream.torrent?.infoHash && !isUsenet) {
    streamKeys.push(
      `infoHash:${stream.torrent.infoHash}${stream.torrent.fileIdx ?? 0}`
    );
  }
  if (keys.includes('infoHash') && isUsenet && stream.nzbUrl) {
    streamKeys.push(`infoHash:${stream.nzbUrl}`);
  }

  if (keys.includes('smartDetect')) {
    const roundPct = smartDetect.smartDetectRounding ?? 10;
    const geometricRound = (value: number): string => {
      if (value <= 0) return '0';
      const logStep = Math.log(1 + roundPct / 100);
      const bucketIndex = Math.round(Math.log(value) / logStep);
      return String(Math.round(Math.exp(bucketIndex * logStep)));
    };
    const attrs =
      smartDetect.smartDetectAttributes ??
      constants.DEFAULT_SMART_DETECT_ATTRIBUTES;
    const parts = attrs.map((attr) => {
      switch (attr) {
        case 'size':
          return stream.size !== undefined
            ? geometricRound(stream.size)
            : undefined;
        case 'bitrate':
          return stream.bitrate !== undefined
            ? geometricRound(stream.bitrate)
            : undefined;
        default: {
          const val = (
            stream.parsedFile as Record<string, unknown> | undefined
          )?.[attr];
          if (val === undefined) return undefined;
          if (Array.isArray(val)) return [...val].map(String).sort().join(',');
          return String(val);
        }
      }
    });
    const hash = getSimpleTextHash(
      parts.filter((p) => p !== undefined).join('|')
    );
    streamKeys.push(`smartDetect:${hash}`);
  }

  return streamKeys;
}

/** Groups streams sharing any key, transitively; singletons included. */
function groupDuplicates(
  streams: ParsedStream[],
  keysOf: (stream: ParsedStream) => string[]
): ParsedStream[][] {
  const dsu = new DSU<string>();
  const firstIdByKey = new Map<string, string>();
  for (const stream of streams) {
    dsu.makeSet(stream.id);
    for (const key of keysOf(stream)) {
      const firstId = firstIdByKey.get(key);
      if (firstId !== undefined) dsu.union(firstId, stream.id);
      else firstIdByKey.set(key, stream.id);
    }
  }
  const groups = new Map<string, ParsedStream[]>();
  for (const stream of streams) {
    const root = dsu.find(stream.id);
    const group = groups.get(root);
    if (group) group.push(stream);
    else groups.set(root, [stream]);
  }
  return [...groups.values()];
}

class StreamDeduplicator {
  private userData: UserData;

  constructor(userData: UserData) {
    this.userData = userData;
  }

  public async deduplicate(streams: ParsedStream[]): Promise<ParsedStream[]> {
    let deduplicator = this.userData.deduplicator;
    if (!deduplicator || !deduplicator.enabled) {
      return streams;
    }
    const start = Date.now();

    const merge = deduplicator.merge;
    const failoverTypes: FailoverContentType[] = this.userData.failover
      ?.contentTypes ?? ['usenet'];
    const includeExternal =
      this.userData.failover?.includeExternalFailover ?? false;

    const deduplicationKeys = deduplicator.keys || ['filename', 'infoHash'];

    deduplicator = {
      enabled: true,
      multiGroupBehaviour: deduplicator.multiGroupBehaviour || 'aggressive',
      excludeAddons: deduplicator.excludeAddons || [],
      keys: deduplicationKeys,
      cached: deduplicator.cached || 'per_addon',
      uncached: deduplicator.uncached || 'per_addon',
      // P2P results have no service, so one per service is one in all.
      p2p:
        deduplicator.p2p === 'per_service'
          ? 'single_result'
          : deduplicator.p2p || 'per_addon',
      http: deduplicator.http || 'disabled',
      live: deduplicator.live || 'disabled',
      youtube: deduplicator.youtube || 'disabled',
      external: deduplicator.external || 'disabled',
      smartDetectAttributes:
        deduplicator.smartDetectAttributes ??
        constants.DEFAULT_SMART_DETECT_ATTRIBUTES,
      smartDetectRounding: deduplicator.smartDetectRounding ?? 10,
      libraryBehaviour: deduplicator.libraryBehaviour ?? 'ignore',
      tiebreakers: deduplicator.tiebreakers ?? [
        { type: 'torrent_seeders' as const, position: 'before_addon' as const },
        { type: 'usenet_age' as const, position: 'before_addon' as const },
      ],
    };

    // Shared by per-type winner selection and same-release variant ordering.
    const tiebreakerCmp = makeTiebreakerCmp(deduplicator.tiebreakers ?? []);

    const libraryCmp = (a: ParsedStream, b: ParsedStream): number => {
      if (deduplicator.libraryBehaviour !== 'prefer') return 0;
      if (a.library && !b.library) return -1;
      if (!a.library && b.library) return 1;
      return 0;
    };

    const excludedStreamIds = new Set<string>();
    for (const stream of streams) {
      const isExcluded =
        stream.addon?.instanceId &&
        deduplicator.excludeAddons?.includes(stream.addon.preset.id);

      if (isExcluded) {
        excludedStreamIds.add(stream.id);
      }
    }

    const idToStreamMap = new Map(streams.map((s) => [s.id, s])); // For quick lookup
    // Group ALL streams (including excluded ones)
    const duplicateGroups = groupDuplicates(streams, (stream) =>
      dedupKeys(stream, deduplicationKeys, deduplicator)
    );

    const processedStreams = new Set<ParsedStream>();
    for (const excludedStreamId of excludedStreamIds) {
      const stream = idToStreamMap.get(excludedStreamId);
      if (stream) {
        processedStreams.add(stream);
      }
    }

    for (const group of duplicateGroups) {
      const groupWinners: ParsedStream[] = [];
      // Copies each winner displaced within its own partition (the whole type
      // for single_result, its service for per_service, its addon for
      // per_addon), and copies dropped before any partition was chosen.
      const discardedBy = new Map<ParsedStream, ParsedStream[]>();
      // A drop and the type of the surviving result that displaced it.
      const droppedEarly: { stream: ParsedStream; by: string }[] = [];
      const winnerMode = new Map<ParsedStream, string>();
      const winnerType = new Map<ParsedStream, string>();
      // Survivors that were never deduplicated (a type with deduplication
      // off, excluded addons). They can displace other copies, so they get
      // attribution too, but they are never merged into.
      const retainedOf = (type: string) =>
        (streamsByType.get(type) ?? []).filter((s) => processedStreams.has(s));
      const attributed = new Set<ParsedStream>();
      // The mode a survivor was deduplicated under. A retained survivor has
      // no winner entry, so its type's configured mode decides (disabled
      // means the whole type).
      const modeOf = (s: ParsedStream) =>
        winnerMode.get(s) ??
        (deduplicator[typeOf.get(s) as keyof typeof deduplicator] as
          string | undefined);
      const partitionOf = (m: string | undefined, s: ParsedStream) =>
        m === 'per_service'
          ? s.service?.id
          : m === 'per_addon'
            ? s.addon?.preset.id
            : '';
      // Group streams by type
      const streamsByType = new Map<string, ParsedStream[]>();
      const typeOf = new Map<ParsedStream, string>();
      for (const stream of group) {
        let type = stream.type as string;
        if (
          (type === 'debrid' ||
            type === 'usenet' ||
            type === 'stremio-usenet') &&
          stream.service
        ) {
          type = stream.service.cached ? 'cached' : 'uncached';
        }
        if (shouldPassthroughStage(stream, 'dedup') || type === 'info') {
          // ensure that passthrough streams are not deduplicated by adding each to a separate group
          type = `passthrough-${Math.random()}`;
        }
        typeOf.set(stream, type);
        const typeGroup = streamsByType.get(type) || [];
        typeGroup.push(stream);
        streamsByType.set(type, typeGroup);
      }

      const cachedStreams = streamsByType.get('cached') || [];
      const uncachedStreams = streamsByType.get('uncached') || [];
      const p2pStreams = streamsByType.get('p2p') || [];

      const groupTypes = [cachedStreams, uncachedStreams, p2pStreams];
      if (groupTypes.filter((arr) => arr.length > 0).length >= 2) {
        switch (deduplicator.multiGroupBehaviour) {
          case 'aggressive':
            if (cachedStreams.length > 0) {
              streamsByType.delete('p2p');
              streamsByType.delete('uncached');
            } else if (p2pStreams.length > 0) {
              streamsByType.delete('uncached');
            }
            break;
          case 'keep_all':
            break;
          case 'conservative':
            streamsByType.set(
              'uncached',
              uncachedStreams.filter(
                (s) =>
                  !cachedStreams.some((cs) => cs.service?.id === s.service?.id)
              )
            );
            if (streamsByType.get('uncached')?.length === 0) {
              streamsByType.delete('uncached');
            }
            if (cachedStreams.length > 0) {
              streamsByType.delete('p2p');
            }
            break;
        }
      }

      // Process each type according to its deduplication mode
      for (const [type, rawTypeStreams] of streamsByType.entries()) {
        if (type.startsWith('passthrough-')) {
          rawTypeStreams.forEach((stream) => processedStreams.add(stream));
          continue;
        }
        const mode = deduplicator[type as keyof typeof deduplicator] as
          string | undefined;
        // Types with no setting of their own, such as archives, are all kept.
        if (!mode || mode === 'disabled') {
          rawTypeStreams.forEach((stream) => processedStreams.add(stream));
          continue;
        }

        const typeStreams =
          deduplicator.libraryBehaviour === 'exclusive' &&
          rawTypeStreams.some((s) => s.library)
            ? rawTypeStreams.filter((s) => s.library)
            : rawTypeStreams;

        const winnersBefore = groupWinners.length;
        switch (mode) {
          case 'single_result': {
            // Keep one result with highest priority service and addon
            let selectedStream = typeStreams.sort((a, b) =>
              this.compareByPriority(a, b, type, tiebreakerCmp, libraryCmp)
            )[0];
            groupWinners.push(selectedStream);
            break;
          }
          case 'per_service': {
            // Keep one result from each service (highest priority available addon for that service)
            // first, ensure that all streams have a service, otherwise we can't use this mode
            if (typeStreams.some((stream) => !stream.service)) {
              throw new Error(
                'per_service mode requires all streams to have a service'
              );
            }
            let perServiceStreams = Object.values(
              typeStreams.reduce(
                (acc, stream) => {
                  acc[stream.service!.id] = acc[stream.service!.id] || [];
                  acc[stream.service!.id].push(stream);
                  return acc;
                },
                {} as Record<string, ParsedStream[]>
              )
            ).map((serviceStreams) => {
              return serviceStreams.sort((a, b) =>
                this.compareByPriority(a, b, type, tiebreakerCmp, libraryCmp)
              )[0];
            });
            for (const stream of perServiceStreams) {
              groupWinners.push(stream);
            }
            break;
          }
          case 'per_addon': {
            if (typeStreams.some((stream) => !stream.addon)) {
              throw new Error(
                'per_addon mode requires all streams to have an addon'
              );
            }
            let perAddonStreams = Object.values(
              typeStreams.reduce(
                (acc, stream) => {
                  acc[stream.addon.preset.id] =
                    acc[stream.addon.preset.id] || [];
                  acc[stream.addon.preset.id].push(stream);
                  return acc;
                },
                {} as Record<string, ParsedStream[]>
              )
            ).map((addonStreams) => {
              return addonStreams.sort((a, b) =>
                this.compareByPriority(a, b, type, tiebreakerCmp, libraryCmp)
              )[0];
            });
            for (const stream of perAddonStreams) {
              groupWinners.push(stream);
            }
            break;
          }
        }

        const partitionKey = (s: ParsedStream) => partitionOf(mode, s);
        const typeWinners = groupWinners.slice(winnersBefore);
        for (const winner of typeWinners) {
          winnerMode.set(winner, mode);
          winnerType.set(winner, type);
          discardedBy.set(
            winner,
            rawTypeStreams.filter(
              (s) => s !== winner && partitionKey(s) === partitionKey(winner)
            )
          );
        }
        // Copies set aside by the library setting, with no winner of their
        // own key in this type, are placed below with the other drops.
        for (const s of rawTypeStreams) {
          if (
            !typeStreams.includes(s) &&
            !typeWinners.some((w) => partitionKey(w) === partitionKey(s))
          )
            droppedEarly.push({ stream: s, by: type });
        }
      }

      // Copies removed by the multi-group behaviour never reached a partition.
      const typed = new Set<ParsedStream>();
      for (const list of streamsByType.values())
        for (const s of list) typed.add(s);
      // Cached results displace the others; failing that, P2P displaces uncached.
      const displacer = streamsByType.has('cached') ? 'cached' : 'p2p';
      for (const s of group)
        if (!typed.has(s)) droppedEarly.push({ stream: s, by: displacer });

      // Those of the displacers in the stream's own partition, else all.
      const ownersOf = (displacers: ParsedStream[], s: ParsedStream) => {
        const matching = displacers.filter(
          (w) => partitionOf(modeOf(w), w) === partitionOf(modeOf(w), s)
        );
        return matching.length > 0 ? matching : displacers;
      };

      // A drop belongs to the winners of the type that displaced it whose
      // partition it matches (same addon for per_addon, same service for
      // per_service). With no match, it was displaced by that whole type.
      for (const { stream: dropped, by } of droppedEarly) {
        let displacers = [
          ...new Set([
            ...groupWinners.filter((w) => winnerType.get(w) === by),
            ...retainedOf(by),
          ]),
        ];
        // Conservative drops an uncached copy only for a cached copy on the
        // same service. That copy may itself have lost winner selection, so
        // the displacers are the survivors standing in for those copies: the
        // copy itself if it survived, otherwise the winner of its partition.
        if (
          deduplicator.multiGroupBehaviour === 'conservative' &&
          by === 'cached' &&
          typeOf.get(dropped) === 'uncached'
        ) {
          const copies = (streamsByType.get('cached') ?? []).filter(
            (c) => c.service?.id === dropped.service?.id
          );
          const standIns = copies.flatMap((c) => {
            const direct = displacers.filter(
              (w) =>
                c === w ||
                (!processedStreams.has(c) &&
                  winnerMode.has(w) &&
                  partitionOf(winnerMode.get(w), c) ===
                    partitionOf(winnerMode.get(w), w))
            );
            // A copy with no stand-in was filtered out by the library
            // setting, so follow it to whoever it is attributed to.
            return direct.length > 0 ? direct : ownersOf(displacers, c);
          });
          displacers = displacers.filter((w) => standIns.includes(w));
        }
        for (const owner of ownersOf(displacers, dropped)) {
          attributed.add(owner);
          const list = discardedBy.get(owner) ?? [];
          list.push(dropped);
          discardedBy.set(owner, list);
        }
      }

      // Record which other addons' and services' copies each winner displaced.
      // Only copies discarded in the winner's own partition count, retained
      // streams (excluded addons, passthrough, deduplication disabled) never
      // do, and what a discarded winner had itself displaced is carried over.
      // Copies from the winner's own addon or service are not listed.
      for (const winner of new Set([...groupWinners, ...attributed])) {
        const losers = (discardedBy.get(winner) ?? []).filter(
          (l) =>
            l !== winner &&
            !groupWinners.includes(l) &&
            !processedStreams.has(l)
        );

        const names = [...(winner.dedupedAddons ?? [])];
        const services = [...(winner.dedupedServices ?? [])];
        const priority = new Map(
          Object.entries(winner.dedupedAddonPriority ?? {})
        );
        const setPriority = (name: string, index: number) => {
          if (index >= 0)
            priority.set(name, Math.min(index, priority.get(name) ?? index));
        };
        const addName = (name?: string) => {
          if (name && name !== winner.addon?.name && !names.includes(name))
            names.push(name);
        };
        const addService = (id?: string) => {
          if (id && id !== winner.service?.id && !services.includes(id))
            services.push(id);
        };
        for (const loser of losers) {
          if (
            loser.addon &&
            !(winner.addon && loser.addon.preset.id === winner.addon.preset.id)
          ) {
            addName(loser.addon.name);
            setPriority(
              loser.addon.name,
              this.userData.presets.findIndex(
                (p) => p.instanceId === loser.addon.preset.id
              )
            );
          }
          loser.dedupedAddons?.forEach(addName);
          Object.entries(loser.dedupedAddonPriority ?? {}).forEach(
            ([name, index]) => setPriority(name, index)
          );
          addService(loser.service?.id);
          loser.dedupedServices?.forEach(addService);
        }
        // List both in config order; anything not in the config goes last.
        const last = Number.MAX_SAFE_INTEGER;
        const addonRank = (name: string) => priority.get(name) ?? last;
        const serviceRank = (id: string) => {
          const index =
            this.userData.services?.findIndex((s) => s.id === id) ?? -1;
          return index === -1 ? last : index;
        };
        if (names.length > 0) {
          winner.dedupedAddons = names.sort(
            (a, b) => addonRank(a) - addonRank(b)
          );
          winner.dedupedAddonPriority = Object.fromEntries(
            names.flatMap((name) => {
              const index = priority.get(name);
              return index === undefined ? [] : [[name, index]];
            })
          );
        }
        if (services.length > 0) {
          winner.dedupedServices = services.sort(
            (a, b) => serviceRank(a) - serviceRank(b)
          );
        }
      }

      // Merge discarded duplicates' info into each surviving winner, then
      // add the winners to the result.
      if (merge?.enabled) {
        for (const winner of groupWinners) {
          this.mergeIntoWinner(
            winner,
            group,
            merge,
            failoverTypes,
            includeExternal,
            tiebreakerCmp,
            libraryCmp
          );
        }
      }
      for (const winner of groupWinners) {
        processedStreams.add(winner);
      }
    }

    let deduplicatedStreams = StreamUtils.mergeStreams(
      Array.from(processedStreams)
    );
    logger.debug(
      {
        removed: streams.length - deduplicatedStreams.length,
        kept: deduplicatedStreams.length,
        excluded: excludedStreamIds.size,
        took: Date.now() - start,
      },
      'deduplication complete'
    );
    return deduplicatedStreams;
  }

  /**
   * Canonical stream-priority comparator shared by every winner-selection mode
   * and same-release variant ordering, so all of them honour the same rules.
   */
  private compareByPriority(
    a: ParsedStream,
    b: ParsedStream,
    type: string,
    tiebreakerCmp: TiebreakerCmp,
    libraryCmp: (a: ParsedStream, b: ParsedStream) => number
  ): number {
    const lc = libraryCmp(a, b);
    if (lc !== 0) return lc;

    let aServiceIndex =
      this.userData.services
        ?.filter((service) => service.enabled)
        .findIndex((service) => service.id === a.service?.id) ?? 0;
    let bServiceIndex =
      this.userData.services
        ?.filter((service) => service.enabled)
        .findIndex((service) => service.id === b.service?.id) ?? 0;
    aServiceIndex = aServiceIndex === -1 ? Infinity : aServiceIndex;
    bServiceIndex = bServiceIndex === -1 ? Infinity : bServiceIndex;
    if (aServiceIndex !== bServiceIndex) {
      return aServiceIndex - bServiceIndex;
    }

    const tb = tiebreakerCmp(a, b, type, 'before_addon');
    if (tb !== 0) return tb;

    let aAddonIndex = this.userData.presets.findIndex(
      (preset) => preset.instanceId === a.addon.preset.id
    );
    let bAddonIndex = this.userData.presets.findIndex(
      (preset) => preset.instanceId === b.addon.preset.id
    );
    aAddonIndex = aAddonIndex === -1 ? Infinity : aAddonIndex;
    bAddonIndex = bAddonIndex === -1 ? Infinity : bAddonIndex;
    if (aAddonIndex !== bAddonIndex) {
      return aAddonIndex - bAddonIndex;
    }

    const tb2 = tiebreakerCmp(a, b, type, 'after_addon');
    if (tb2 !== 0) return tb2;

    let aTypeIndex =
      this.userData.preferredStreamTypes?.findIndex((t) => t === a.type) ?? 0;
    let bTypeIndex =
      this.userData.preferredStreamTypes?.findIndex((t) => t === b.type) ?? 0;
    aTypeIndex = aTypeIndex === -1 ? Infinity : aTypeIndex;
    bTypeIndex = bTypeIndex === -1 ? Infinity : bTypeIndex;
    if (aTypeIndex !== bTypeIndex) {
      return aTypeIndex - bTypeIndex;
    }

    return 0;
  }

  /**
   * Fold info from a duplicate group's discarded streams into the surviving
   * winner: same-release failover variants and selected metadata fields. Mutates
   * the winner in place (consistent with the rest of the pipeline).
   */
  private mergeIntoWinner(
    winner: ParsedStream,
    group: ParsedStream[],
    merge: MergeOptions,
    failoverTypes: FailoverContentType[],
    includeExternal: boolean,
    tiebreakerCmp: TiebreakerCmp,
    libraryCmp: (a: ParsedStream, b: ParsedStream) => number
  ): void {
    const others = group.filter((s) => s.id !== winner.id);
    if (others.length === 0) return;

    // Same-release failover variants ---
    if (merge.failoverVariants) {
      const seen = new Set<string>();
      const winnerIdentity = winner.nzbUrl ?? winner.torrent?.infoHash;
      if (winnerIdentity) seen.add(winnerIdentity);

      const ordered = [...others].sort((a, b) =>
        this.compareByPriority(
          a,
          b,
          a.type === 'usenet' && b.type === 'usenet' ? 'usenet' : 'uncached',
          tiebreakerCmp,
          libraryCmp
        )
      );

      const variants: FailoverVariant[] = [];
      for (const other of ordered) {
        let entry: FailoverVariant | undefined;
        if (
          other.url?.includes(PLAYBACK_PATH_PREFIX) &&
          (other.type === 'usenet' || other.type === 'debrid') &&
          failoverTypes.includes(other.type)
        ) {
          entry = {
            url: other.url,
            type: other.type,
            serviceId: other.service?.id,
            filename: other.filename,
            identity: other.nzbUrl ?? other.torrent?.infoHash ?? other.url,
            kind: 'owned',
            proxied: shouldProxyStream(other, this.userData.proxy),
          };
        } else if (includeExternal && isExternalDebridFailover(other)) {
          let identity = other.url;
          try {
            const u = new URL(other.url);
            identity = u.host + u.pathname;
          } catch {}
          entry = {
            url: other.url,
            type: 'debrid',
            serviceId: other.service?.id,
            filename: other.filename,
            identity,
            kind: 'external',
            proxied: shouldProxyStream(other, this.userData.proxy),
          };
        }
        if (!entry) continue;
        const key = entry.identity ?? entry.url;
        if (seen.has(key)) continue;
        seen.add(key);
        variants.push(entry);
      }
      if (variants.length > 0) {
        winner.failoverVariants = [
          ...(winner.failoverVariants ?? []),
          ...variants,
        ];
      }
    }

    // Metadata
    const fields = merge.fields ?? [];
    if (fields.includes('languages') || fields.includes('subtitles')) {
      this.mergeLanguagesAndSubtitles(winner, others, fields);
    }
    if (fields.includes('library') && !winner.library) {
      if (others.some((s) => s.library)) winner.library = true;
    }
    if (fields.includes('idMatched') && !winner.idMatched) {
      if (others.some((s) => s.idMatched)) winner.idMatched = true;
    }
    if (fields.includes('seadex') && !winner.seadex) {
      const withSeadex = others.filter((s) => s.seadex);
      const best =
        withSeadex.find(
          (s) => s.seadex?.isBest && s.seadex.method === 'hash'
        ) ??
        withSeadex.find((s) => s.seadex?.isBest) ??
        withSeadex.find((s) => s.seadex?.method === 'hash') ??
        withSeadex[0];
      if (best?.seadex) winner.seadex = best.seadex;
    }
    if (fields.includes('sizes')) {
      if (winner.size === undefined) {
        const max = Math.max(0, ...others.map((s) => s.size ?? 0));
        if (max > 0) winner.size = max;
      }
      if (winner.folderSize === undefined) {
        const max = Math.max(0, ...others.map((s) => s.folderSize ?? 0));
        if (max > 0) winner.folderSize = max;
      }
    }
  }

  /**
   * Merge parsed `languages`/`subtitles` plus actual subtitle tracks from
   * sources at the best mediaInfoQuality tier present, discarding lower
   * tiers. If nobody has a tier, merges everything as a best effort. A probe
   * describes the whole file, so at that tier languages and tracks are copied
   * from one probed source instead of unioned, the first with track lists.
   */
  private mergeLanguagesAndSubtitles(
    winner: ParsedStream,
    others: ParsedStream[],
    fields: readonly string[]
  ): void {
    const sources = [winner, ...others].filter((s) => s.parsedFile);
    const bestTier = this.bestMediaInfoQualityTier(sources);
    const pool = bestTier
      ? sources.filter((s) => s.parsedFile?.mediaInfoQuality === bestTier)
      : sources;

    if (winner.parsedFile) {
      const probed =
        bestTier === 'probe'
          ? (pool.find((s) => hasTrackLists(s.parsedFile)) ?? pool[0])
              .parsedFile
          : undefined;
      if (fields.includes('languages')) {
        if (probed) {
          winner.parsedFile.languages = probed.languages ?? [];
          winner.parsedFile.audioTracks = probed.audioTracks;
        } else {
          winner.parsedFile.languages = arrayMerge(
            [],
            pool.flatMap((s) => s.parsedFile?.languages ?? [])
          );
        }
      }
      if (fields.includes('subtitles')) {
        if (probed) {
          winner.parsedFile.subtitles = probed.subtitles;
          winner.parsedFile.subtitleTracks = probed.subtitleTracks;
        } else {
          winner.parsedFile.subtitles = arrayMerge(
            [],
            pool.flatMap((s) => s.parsedFile?.subtitles ?? [])
          );
        }
      }

      if (
        probed &&
        (fields.includes('languages') || fields.includes('subtitles'))
      ) {
        winner.parsedFile.videoIndex = probed.videoIndex;
        if (probed.videoWidth && probed.videoHeight) {
          winner.parsedFile.videoWidth = probed.videoWidth;
          winner.parsedFile.videoHeight = probed.videoHeight;
        }
      }
      if (bestTier && bestTier !== winner.parsedFile.mediaInfoQuality) {
        winner.parsedFile.mediaInfoQuality = bestTier;
      }
      winner.parsedFile.mediaInfoSource = probed?.mediaInfoSource;
    }

    // Merge actual subtitle tracks (with URLs) by unique (lang, url).
    if (fields.includes('subtitles')) {
      const seen = new Set<string>();
      const merged: NonNullable<ParsedStream['subtitles']> = [];
      for (const sub of [
        ...(winner.subtitles ?? []),
        ...others.flatMap((s) => s.subtitles ?? []),
      ]) {
        const key = `${sub.lang}|${sub.url}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(sub);
      }
      if (merged.length > 0) winner.subtitles = merged;
    }
  }

  /** Rank of a mediaInfoQuality tier; unranked (undefined) is the lowest rung. */
  private mediaInfoQualityRank(q?: MediaInfoQualityTier): number {
    if (!q) return MEDIA_INFO_QUALITY_TIERS.length;
    return MEDIA_INFO_QUALITY_TIERS.indexOf(q);
  }

  /** Best mediaInfoQuality tier present among `sources`, if any. */
  private bestMediaInfoQualityTier(
    sources: ParsedStream[]
  ): MediaInfoQualityTier | undefined {
    return sources.reduce<MediaInfoQualityTier | undefined>(
      (best, s) =>
        this.mediaInfoQualityRank(s.parsedFile?.mediaInfoQuality) <
        this.mediaInfoQualityRank(best)
          ? s.parsedFile?.mediaInfoQuality
          : best,
      undefined
    );
  }
}

export default StreamDeduplicator;
