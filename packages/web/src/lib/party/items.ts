import { episodeCode, ticksToMs } from '@/lib/format';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';

/** What a party plays, as its members read it: sealed, so the relay never does. */
export interface PartyItem {
  /** The item's id on the starter's server; most ids name the same title on any. */
  id: string;
  /** Another id for it that every server resolves, where `id` is only the starter's. */
  sharedId?: string;
  type: string;
  name: string;
  year?: number;
  seriesName?: string;
  season?: number;
  episode?: number;
  runtimeMs?: number;
  /** The starter's version, which members play too where they have it. */
  version?: {
    id?: string;
    filename?: string;
    size?: number;
    releaseGroup?: string;
    resolution?: string;
  };
}

const sizeOf = (source: SourceInfo) =>
  source.aiostreams?.size ?? source.Size ?? undefined;

export function partyItem(
  item: BaseItemDto,
  source?: SourceInfo | null
): PartyItem {
  const extension = source?.aiostreams;
  const runtime = source?.RunTimeTicks ?? item.RunTimeTicks;
  return {
    id: item.Id!,
    sharedId: (item as { aiostreams?: { sharedId?: string } }).aiostreams
      ?.sharedId,
    type: item.Type ?? 'Movie',
    name: item.Name ?? '',
    year: item.ProductionYear ?? undefined,
    seriesName: item.SeriesName ?? undefined,
    season: item.ParentIndexNumber ?? undefined,
    episode: item.IndexNumber ?? undefined,
    runtimeMs: runtime ? ticksToMs(runtime) : undefined,
    version: source
      ? {
          id: source.Id ?? undefined,
          filename: extension?.filename,
          size: sizeOf(source),
          releaseGroup: extension?.releaseGroup,
          resolution: extension?.resolution,
        }
      : undefined,
  };
}

/** The member's own version closest to the one the party started with. */
export function matchingVersion(
  sources: SourceInfo[],
  wanted: PartyItem['version'],
  fallback?: (sources: SourceInfo[]) => SourceInfo | undefined
): SourceInfo | undefined {
  const size = wanted?.size;
  const tests: ((s: SourceInfo) => boolean)[] = wanted
    ? [
        (s) => !!wanted.id && s.Id === wanted.id,
        (s) =>
          !!wanted.filename &&
          s.aiostreams?.filename === wanted.filename &&
          (!size || !sizeOf(s) || sizeOf(s) === size),
        (s) => !!size && sizeOf(s) === size,
        (s) =>
          !!wanted.releaseGroup &&
          s.aiostreams?.releaseGroup === wanted.releaseGroup &&
          s.aiostreams?.resolution === wanted.resolution,
      ]
    : [];
  for (const test of tests) {
    const found = sources.find(test);
    if (found) return found;
  }
  return fallback?.(sources) ?? sources[0];
}

export function partyItemTitle(item: PartyItem): string {
  if (item.type !== 'Episode' || !item.seriesName) return item.name;
  return [item.seriesName, episodeCode(item.season, item.episode), item.name]
    .filter(Boolean)
    .join(' · ');
}
