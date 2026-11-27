import type { EngineSwarm } from '@aiostreams/core';
import type { EngineLibraryState } from './queries';

export const STATE_LABEL: Record<EngineLibraryState, string> = {
  queued: 'Queued',
  active: 'Importing',
  ready: 'Ready',
  degraded: 'Degraded',
  failed: 'Failed',
};

export const STATE_STYLE: Record<EngineLibraryState, string> = {
  queued: 'bg-[--subtle] text-[--muted]',
  active: 'bg-amber-500/15 text-amber-500',
  ready: 'bg-emerald-500/15 text-emerald-500',
  degraded: 'bg-orange-500/15 text-orange-400',
  failed: 'bg-red-400/15 text-red-400',
};

export const ORIGIN_LABEL = {
  playback: 'Played',
  dashboard: 'Added here',
  arr: 'A download client',
} as const;

export const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** What a torrent's swarm is doing, as one word. */
export function swarmState(swarm: EngineSwarm | null | undefined): string {
  if (!swarm || swarm.parked) return 'Idle';
  if (swarm.kept && !swarm.kept.completed) return 'Downloading';
  return swarm.seeding ? 'Seeding' : 'Streaming';
}

/** A kept torrent's share written so far, while it is still downloading. */
export function keptProgress(
  swarm: EngineSwarm | null | undefined
): number | undefined {
  const kept = swarm?.kept;
  if (!kept || kept.completed || !kept.pieces) return undefined;
  return kept.written / kept.pieces;
}
