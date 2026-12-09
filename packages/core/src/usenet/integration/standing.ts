import { createLogger } from '../../logging/logger.js';
import {
  UsenetLibraryRepository,
  type UsenetLibraryEntry,
  type UsenetLibraryFile,
} from '../../db/index.js';
import {
  markReleaseDead,
  retractRelease,
} from '../../release-blocklist/feedback.js';
import { nzbContentKey } from '../../release-blocklist/keys.js';
import {
  onReleaseStanding,
  usenetEngine,
  type EngineDamage,
} from '../engine/index.js';
import { condemnArrDownload } from './arr-bridge.js';
import { noteRebuild } from './rebuild.js';

const logger = createLogger('usenet/standing');

/**
 * What the engine's verdict did to an entry:
 * - `failed`: every playback target is damaged beyond padding, or playback
 *   met more than padding covers;
 * - `degraded`: some damage, still playable;
 * - `clean`: no damage found;
 * - `inconclusive`: the evidence says nothing, so nothing was written.
 */
export type CensusOutcome = 'failed' | 'degraded' | 'clean' | 'inconclusive';

/** Entries whose check, or a rebuild after it, is still running, with when it started. */
const checking = new Map<string, number>();
const settledListeners = new Set<
  (
    entry: UsenetLibraryEntry,
    outcome: CensusOutcome,
    damage: EngineDamage
  ) => void | Promise<void>
>();
/** Callers waiting on a check's verdict. */
const waiters = new Map<
  string,
  Set<(settled: { outcome: CensusOutcome; damage: EngineDamage }) => void>
>();

onReleaseStanding((hash, damage) => {
  void applyStanding(hash, damage).catch((err) =>
    logger.warn(
      { nzbHash: hash, err: (err as Error)?.message },
      'failed to apply a release verdict'
    )
  );
});

/**
 * Whether the engine is still finding or fixing damage. A rebuild counts, so a
 * verdict it may change isn't acted on.
 */
function busy(damage: EngineDamage | null): boolean {
  return !!damage?.checking || !!damage?.repair?.running;
}

/** Notes a check the engine started, from the damage it described. */
export function noteCheck(nzbHash: string, damage: EngineDamage | null): void {
  if (busy(damage)) {
    if (!checking.has(nzbHash)) checking.set(nzbHash, Date.now());
  } else {
    checking.delete(nzbHash);
  }
}

/** Whether the engine is still checking this entry's articles. */
export function isCensusLive(nzbHash: string): boolean {
  return checking.has(nzbHash);
}

/** How long this entry's check has been running, for the arr hold timeout. */
export function censusAgeMs(nzbHash: string): number | undefined {
  const startedAt = checking.get(nzbHash);
  return startedAt === undefined ? undefined : Date.now() - startedAt;
}

/** The running check's progress, for clients that wait on it. */
export async function censusProgress(
  nzbHash: string
): Promise<{ sampled: number; total: number } | undefined> {
  if (!checking.has(nzbHash)) return undefined;
  const engine = await usenetEngine();
  const release = await engine?.get(nzbHash).catch(() => undefined);
  return release?.damage?.progress ?? undefined;
}

/** An entry going away: its check's verdict, if one comes, has nothing to apply to. */
export function forgetCensus(nzbHash?: string): void {
  if (nzbHash === undefined) checking.clear();
  else checking.delete(nzbHash);
}

/** Runs once a check that was running has reached its verdict. */
export function onCensusSettled(
  listener: (
    entry: UsenetLibraryEntry,
    outcome: CensusOutcome,
    damage: EngineDamage
  ) => void | Promise<void>
): void {
  settledListeners.add(listener);
}

/**
 * Asks the engine to check the entry's articles again, all or `samples` of
 * them, and waits up to `timeoutMs` for the verdict it applied.
 */
export async function checkRelease(
  nzbHash: string,
  opts: { samples?: number; timeoutMs: number }
): Promise<{ outcome: CensusOutcome; damage: EngineDamage } | undefined> {
  const engine = await usenetEngine();
  if (!engine) return undefined;
  let resolve!: (settled: {
    outcome: CensusOutcome;
    damage: EngineDamage;
  }) => void;
  const settled = new Promise<{
    outcome: CensusOutcome;
    damage: EngineDamage;
  }>((r) => (resolve = r));
  const forHash = waiters.get(nzbHash) ?? new Set();
  waiters.set(nzbHash, forHash);
  forHash.add(resolve);
  // Marked before asking, as the verdict can come back before the answer does.
  checking.set(nzbHash, Date.now());
  let timer: NodeJS.Timeout | undefined;
  try {
    await engine.check(nzbHash, opts.samples);
    return await Promise.race([
      settled,
      new Promise<undefined>((r) => {
        timer = setTimeout(() => r(undefined), opts.timeoutMs);
      }),
    ]);
  } catch (err) {
    checking.delete(nzbHash);
    throw err;
  } finally {
    clearTimeout(timer);
    forHash.delete(resolve);
    if (forHash.size === 0) waiters.delete(nzbHash);
  }
}

/** The library's selector for a file the engine names by index or inner path. */
function selectorFor(
  files: UsenetLibraryFile[],
  selector: string
): { path?: string; index?: number } {
  if (files.some((f) => f.path === selector)) return { path: selector };
  return { index: Number(selector) };
}

/** Marks streamable again the files the engine now serves, after a rebuild. */
async function restoreFiles(entry: UsenetLibraryEntry): Promise<void> {
  const engine = await usenetEngine();
  const release = await engine?.get(entry.nzbHash).catch(() => undefined);
  const selectors = (release?.files ?? []).flatMap((f) => [
    ...(f.streamable && f.selector ? [f.selector] : []),
    ...f.inner.flatMap((i) => (i.streamable && i.selector ? [i.selector] : [])),
  ]);
  for (const selector of selectors) {
    await UsenetLibraryRepository.updateFileStreamable(
      entry.nzbHash,
      selectorFor(entry.files, selector),
      true
    );
  }
}

async function applyStanding(
  nzbHash: string,
  damage: EngineDamage
): Promise<void> {
  const wasChecking = checking.has(nzbHash);
  noteCheck(nzbHash, damage);
  noteRebuild(nzbHash, damage.repair);
  const entry = await UsenetLibraryRepository.get(nzbHash);
  if (!entry) return;
  const outcome = await applyVerdict(entry, damage);
  if (wasChecking && !busy(damage)) {
    for (const waiter of waiters.get(nzbHash) ?? []) waiter({ outcome, damage });
    for (const listener of settledListeners) {
      await listener(entry, outcome, damage);
    }
  }
}

async function applyVerdict(
  entry: UsenetLibraryEntry,
  damage: EngineDamage
): Promise<CensusOutcome> {
  const { nzbHash } = entry;
  if (damage.verdict === null) return 'inconclusive';
  logger.debug(
    {
      nzbHash,
      verdict: damage.verdict,
      why: damage.why,
      holes: damage.holes.length,
      lost: damage.lost,
      unplayable: damage.unplayable.length,
      checked: damage.checked,
    },
    'release verdict'
  );
  if (damage.verdict === 'failed') {
    if (entry.status === 'failed') return 'failed';
    if (damage.repair?.running) return 'inconclusive';
    const census = damage.why === 'missing on every provider' && damage.checked;
    const unreadable = damage.lost > 0 && damage.holes.length === 0;
    const [reason, code] = census
      ? [
          `Missing on providers: ${census.missing}/${census.sampled} audited segments unavailable on every provider`,
          'missing_on_providers',
        ]
      : unreadable
        ? [
            'Too many articles unreadable on every provider to play',
            'undecodable_on_providers',
          ]
        : [
            'Too many articles missing on every provider to play',
            'missing_on_providers',
          ];
    await UsenetLibraryRepository.markFailed(nzbHash, reason, entry.name, code);
    markReleaseDead(entry.releaseKey, nzbContentKey(nzbHash));
    condemnArrDownload(nzbHash, 'failed');
    return 'failed';
  }
  for (const selector of damage.unplayable) {
    await UsenetLibraryRepository.updateFileStreamable(
      nzbHash,
      selectorFor(entry.files, selector),
      false
    );
  }
  if (damage.verdict === 'degraded') {
    await UsenetLibraryRepository.setStatus(nzbHash, 'degraded', {
      guard: { notIn: ['failed'] },
    });
    return 'degraded';
  }
  if (
    damage.repair?.rebuilt &&
    (entry.status === 'failed' || entry.status === 'degraded')
  ) {
    await restoreFiles(entry);
    await UsenetLibraryRepository.markRebuilt(nzbHash);
    retractRelease(entry.releaseKey, nzbContentKey(nzbHash));
    return 'clean';
  }
  // The engine keeps a release that playback found damaged from being called clean.
  if (entry.status === 'degraded') {
    await UsenetLibraryRepository.setStatus(nzbHash, 'available', {
      guard: { notIn: ['failed', 'queued', 'inspecting', 'streaming'] },
    });
    retractRelease(entry.releaseKey, nzbContentKey(nzbHash));
  }
  return 'clean';
}
