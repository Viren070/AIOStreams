import { createLogger } from '../../logging/logger.js';
import { appConfig } from '../../utils/index.js';
import {
  UsenetLibraryRepository,
  type UsenetLibraryEntry,
} from '../../db/index.js';
import { usenetEngine, type UsenetEngine } from '../engine/index.js';
import { addToEngine } from './stream-session.js';
import { checkRelease, isCensusLive, type CensusOutcome } from './standing.js';
import {
  hasRecentStreamActivity,
  shouldSkipDegraded,
} from './damage-policy.js';
import { nextCheckAt, withinRecheckWindow } from './recheck-schedule.js';
import { enqueueArrRepair } from './arr-bridge.js';
import { processArrRepairs } from '../../arr/index.js';

const logger = createLogger('usenet/recheck');

/**
 * Periodic re-verification of the library. A release that was fine at import
 * can be taken down later, and nothing else notices: resolve trusts the
 * cached row, so the entry stays playable on paper until someone tries to
 * watch it. This walks entries that are due, has the engine check them
 * against the providers, and applies its verdicts as an import's are, so a
 * dead release becomes `failed` without anyone having to hit play.
 */

/** Retry delay after an unusable answer rather than a verdict. */
const INCONCLUSIVE_RETRY_MS = 15 * 60_000;

/** The engine names releases by content hash; older rows can be keyed otherwise. */
const CONTENT_HASH = /^[0-9a-f]{40}$/;

/**
 * Recheck one entry: the engine checks its articles and applies the verdict.
 * Returns `inconclusive` without writing anything when the answer cannot be
 * trusted (nothing to check, run cut short), and `unanswered` when no
 * provider answered at all. `hash` is the entry's key afterwards, which adding
 * it to the engine can change.
 */
export async function recheckEntry(
  entry: UsenetLibraryEntry,
  opts: { engine: UsenetEngine; depth: 'sample' | 'full' }
): Promise<{ answer: CensusOutcome | 'unanswered'; hash: string }> {
  let hash = entry.nzbHash;
  const held = CONTENT_HASH.test(hash) && (await opts.engine.get(hash));
  if (!held) {
    if (!entry.nzbUrl) return { answer: 'inconclusive', hash };
    hash = await addToEngine(opts.engine, {
      hash,
      nzb: entry.nzbUrl,
      filename: entry.name ?? entry.nzbHash,
      releaseKey: entry.releaseKey,
    });
  }
  const settled = await checkRelease(hash, {
    samples:
      opts.depth === 'sample'
        ? appConfig.usenet.recheck.sampleSegments
        : undefined,
    timeoutMs: appConfig.usenet.censusMaxLifetime * 1000,
  });
  if (!settled) return { answer: 'inconclusive', hash };
  const checked = settled.damage.checked;
  if (checked?.sampled === 0) return { answer: 'unanswered', hash };
  // A sample never calls a release clean, but one that found nothing is.
  if (
    settled.outcome === 'inconclusive' &&
    opts.depth === 'sample' &&
    checked &&
    checked.sampled > 0 &&
    checked.missing === 0
  ) {
    return { answer: 'clean', hash };
  }
  return { answer: settled.outcome, hash };
}

export interface RecheckRunResult {
  checked: number;
  failed: number;
  degraded: number;
  clean: number;
  inconclusive: number;
  skipped: number;
}

/**
 * One pass of the recheck task: take the due entries and verify them, a few
 * at a time. A check that got no answers ends the pass: a verdict reached
 * with nothing to ask would condemn every release we own.
 */
export async function runLibraryRecheck(
  opts: { signal?: AbortSignal } = {}
): Promise<{
  ok: boolean;
  message: string;
  result?: RecheckRunResult;
}> {
  const settings = appConfig.usenet.recheck;
  if (settings.scope === 'off') return { ok: true, message: 'disabled' };
  if (!withinRecheckWindow()) {
    return {
      ok: true,
      message: `outside the recheck hours (${settings.window})`,
    };
  }

  const engine = await usenetEngine();
  if (!engine) {
    return { ok: true, message: 'no usenet engine or providers configured' };
  }

  const now = Date.now();
  const due = await UsenetLibraryRepository.listDueForRecheck({
    scope: settings.scope,
    limit: settings.batchSize,
    now,
  });
  if (due.length === 0) return { ok: true, message: 'nothing due' };

  const result: RecheckRunResult = {
    checked: 0,
    failed: 0,
    degraded: 0,
    clean: 0,
    inconclusive: 0,
    skipped: 0,
  };
  const queue = [...due];
  const pass = { unreachable: false };
  const workers = Math.max(1, Math.min(settings.concurrency, queue.length));
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (queue.length > 0) {
        if (opts.signal?.aborted || pass.unreachable) return;
        const entry = queue.shift();
        if (!entry) return;
        await checkOne(entry, engine, settings.depth, result, pass);
      }
    })
  );
  if (pass.unreachable) {
    for (const entry of queue) await reschedule(entry, now, false);
  }

  // Anything the pass condemned (plus repairs still retrying from before).
  const repairs = await processArrRepairs().catch((err) => {
    logger.warn({ err: (err as Error)?.message }, 'arr repairs failed');
    return { processed: 0, repaired: 0 };
  });

  return {
    ok: true,
    message:
      (pass.unreachable ? 'providers unreachable; deferred. ' : '') +
      `checked ${result.checked}` +
      ` (failed ${result.failed}, degraded ${result.degraded},` +
      ` clean ${result.clean}, inconclusive ${result.inconclusive},` +
      ` skipped ${result.skipped})` +
      (repairs.processed > 0
        ? `; arr repairs ${repairs.repaired}/${repairs.processed}`
        : ''),
    result,
  };
}

async function checkOne(
  entry: UsenetLibraryEntry,
  engine: UsenetEngine,
  depth: 'sample' | 'full',
  result: RecheckRunResult,
  pass: { unreachable: boolean }
): Promise<void> {
  const now = Date.now();
  // Playback and the import's own audit are better evidence than a STAT
  // sweep, and both are already running: leave those alone.
  if (hasRecentStreamActivity(entry.nzbHash) || isCensusLive(entry.nzbHash)) {
    result.skipped++;
    await reschedule(entry, now, false);
    return;
  }
  try {
    const { answer, hash } = await recheckEntry(entry, { engine, depth });
    const current =
      hash === entry.nzbHash
        ? entry
        : ((await UsenetLibraryRepository.get(hash).catch(() => undefined)) ??
          entry);
    if (answer === 'unanswered') pass.unreachable = true;
    const outcome = answer === 'unanswered' ? 'inconclusive' : answer;
    result.checked++;
    result[outcome]++;
    // `failed` clears its own schedule (a dead entry is never rechecked).
    if (outcome !== 'failed') {
      await reschedule(current, now, outcome !== 'inconclusive');
    }
    if (outcome === 'failed' || outcome === 'degraded') {
      logger.info(
        { nzbHash: current.nzbHash, name: current.name, outcome },
        'library recheck changed an entry'
      );
    }
    // A release is only worth replacing when it is really unusable: `failed`
    // always, `degraded` only under the strict damage policy.
    const replaceable =
      outcome === 'failed' ||
      (outcome === 'degraded' &&
        shouldSkipDegraded('degraded', appConfig.usenet.damagePolicy));
    if (replaceable) {
      await enqueueArrRepair(
        current,
        outcome === 'failed' ? 'failed' : 'degraded'
      );
    }
  } catch (err) {
    result.inconclusive++;
    logger.warn(
      { nzbHash: entry.nzbHash, err: (err as Error)?.message },
      'library recheck failed for an entry'
    );
    await reschedule(entry, now, false);
  }
}

/** Book the next check; an unusable answer retries sooner than the tier. */
async function reschedule(
  entry: UsenetLibraryEntry,
  now: number,
  conclusive: boolean
): Promise<void> {
  const next = conclusive
    ? nextCheckAt(entry, now)
    : now + INCONCLUSIVE_RETRY_MS;
  await UsenetLibraryRepository.setRecheck(entry.nzbHash, {
    lastCheckedAt: now,
    nextCheckAt: next,
    bump: conclusive,
  }).catch(() => {});
}
