import { createLogger } from '../../logging/logger.js';
import {
  UsenetLibraryRepository,
  usenetLibraryBus,
  type UsenetRebuild,
} from '../../db/index.js';
import { usenetEngine, type EngineRepair } from '../engine/index.js';

const logger = createLogger('usenet/rebuild');

/** How often a running rebuild's progress is read from the engine. */
const POLL_MS = 1000;

/** A release that can't be rebuilt fails again at each recheck that finds it damaged. */
const KEPT_REBUILDS = 20;

/** Each entry's last rebuild from its PAR2 set, or the one waiting or running. */
const rebuilds = new Map<string, EngineRepair>();
const following = new Set<string>();

export function rebuildState(nzbHash: string): EngineRepair | undefined {
  return rebuilds.get(nzbHash);
}

export function forgetRebuild(nzbHash?: string): void {
  if (nzbHash === undefined) rebuilds.clear();
  else rebuilds.delete(nzbHash);
}

/**
 * Takes in a rebuild the engine reported with a release's standing, and follows
 * one that is waiting or running until it ends.
 */
export function noteRebuild(
  nzbHash: string,
  repair: EngineRepair | null | undefined
): void {
  if (!repair) return;
  note(nzbHash, repair);
  if (repair.running && !following.has(nzbHash)) void follow(nzbHash);
}

/** What a library row shows of a rebuild, so rows refetch only when it changes. */
function shown(repair: EngineRepair | undefined): string {
  if (!repair) return '';
  const percent = Math.floor((100 * repair.done) / Math.max(1, repair.total));
  return `${repair.queued}:${repair.stage}:${percent}:${repair.running}:${repair.error}`;
}

function note(nzbHash: string, repair: EngineRepair | undefined): void {
  const changed = shown(rebuilds.get(nzbHash)) !== shown(repair);
  if (repair) rebuilds.set(nzbHash, repair);
  else rebuilds.delete(nzbHash);
  if (changed) usenetLibraryBus.emit('change');
}

async function follow(nzbHash: string): Promise<void> {
  following.add(nzbHash);
  try {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (!rebuilds.has(nzbHash)) return;
      const engine = await usenetEngine();
      const repair = (await engine?.get(nzbHash).catch(() => undefined))?.damage
        ?.repair;
      note(nzbHash, repair ?? undefined);
      if (!repair?.running) {
        if (repair) {
          await finished(nzbHash, repair).catch((err) =>
            logger.warn({ nzbHash, err }, 'par2 rebuild not recorded')
          );
        }
        return;
      }
    }
  } finally {
    following.delete(nzbHash);
  }
}

async function finished(nzbHash: string, repair: EngineRepair): Promise<void> {
  const entry = await UsenetLibraryRepository.get(nzbHash);
  if (!entry) return;
  const run: UsenetRebuild = repair.error
    ? { endedAt: Date.now(), error: repair.error }
    : {
        endedAt: Date.now(),
        articles: repair.rebuilt ?? 0,
        tookMs: repair.tookMs ?? undefined,
      };
  await UsenetLibraryRepository.setRebuilds(
    nzbHash,
    [...entry.rebuilds, run].slice(-KEPT_REBUILDS)
  );
  const { name } = entry;
  if (run.error) {
    logger.warn({ nzbHash, name, error: run.error }, 'par2 rebuild failed');
  } else {
    logger.info(
      { nzbHash, name, articles: run.articles, tookMs: run.tookMs },
      'rebuilt missing articles from par2'
    );
  }
}
