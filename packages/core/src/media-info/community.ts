import { appConfig, createLogger, makeRequest } from '../utils/index.js';
import { communityUrl } from '../community/client.js';
import {
  LOCAL_ORIGIN,
  MediaInfoRepository,
} from '../db/repositories/media-info.js';
import type {
  Contribution,
  ContributionTarget,
  StoredProbe,
} from './contribute.js';

const logger = createLogger('media-info');

const BATCH = 200;
const MAX_QUEUED = 2_000;
const FLUSH_MS = 5 * 60_000;
const TIMEOUT_MS = 15_000;
const REFUSED_PAUSE_MS = 60 * 60_000;

const queue = new Map<string, StoredProbe>();
let timer: NodeJS.Timeout | undefined;
let flushing = false;
let refused: { token: string; until: number } | undefined;

function schedule(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    void flush();
  }, FLUSH_MS);
  timer.unref();
}

async function records(probes: StoredProbe[]) {
  const wanted = new Set(
    probes.flatMap((p) => p.releaseKeys.map((k) => `${k}\0${p.file}`))
  );
  const rows = await MediaInfoRepository.getPackedByKeys(
    probes.flatMap((p) => p.releaseKeys)
  );
  return rows
    .filter(
      (r) =>
        r.origin === LOCAL_ORIGIN && wanted.has(`${r.releaseKey}\0${r.file}`)
    )
    .map((r) => ({
      key: r.releaseKey,
      file: r.file,
      releaseFiles: r.releaseFiles,
      size: r.size,
      title: r.title ?? null,
      info: r.packed,
      version: r.version,
    }));
}

async function flush(): Promise<void> {
  const base = communityUrl();
  const token = appConfig.community.instanceToken;
  if (flushing || !base || !token || queue.size === 0) return;
  flushing = true;
  try {
    while (queue.size > 0) {
      // One row per key, so a batch is cut by keys.
      const taken: [string, StoredProbe][] = [];
      let keys = 0;
      for (const entry of queue) {
        keys += entry[1].releaseKeys.length;
        if (keys > BATCH && taken.length > 0) break;
        taken.push(entry);
      }
      const batch = await records(taken.map(([, p]) => p));
      if (batch.length > 0) {
        const response = await makeRequest(`${base}/v1/media-info/contribute`, {
          method: 'POST',
          timeout: TIMEOUT_MS,
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ records: batch }),
        });
        if (response.status === 401 || response.status === 403) {
          // A wrong token, or one the site's staff have not let share yet.
          refused = { token, until: Date.now() + REFUSED_PAUSE_MS };
          queue.clear();
          logger.warn(
            { status: response.status },
            "the community site refused this instance's media info"
          );
          return;
        }
        if (!response.ok) {
          throw new Error(`the community site answered ${response.status}`);
        }
        logger.debug(
          { sent: batch.length, result: await response.json() },
          'shared media info with the community site'
        );
      }
      for (const [id] of taken) queue.delete(id);
    }
  } catch (err) {
    logger.warn(
      { err: (err as Error)?.message },
      'sharing media info with the community site failed'
    );
    schedule();
  } finally {
    flushing = false;
  }
}

/** Batches this instance's own probes to the community site. */
export const communityTarget: ContributionTarget = {
  name: 'community',
  enabled: () => {
    const token = appConfig.community.instanceToken;
    if (!communityUrl() || !token) return false;
    return refused?.token !== token || Date.now() >= refused.until;
  },
  async send({ stored }: Contribution) {
    if (stored.releaseKeys.length === 0) return;
    if (queue.size >= MAX_QUEUED) return;
    queue.set(`${stored.file}\0${stored.releaseKeys.join(',')}`, stored);
    if (queue.size >= BATCH) await flush();
    else schedule();
  },
};
