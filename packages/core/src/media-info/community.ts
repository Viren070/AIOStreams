import { appConfig, createLogger, makeRequest } from '../utils/index.js';
import { communityUrl } from '../community/client.js';
import { packInfo } from '../db/repositories/media-info-codec.js';
import type { Contribution, ContributionTarget } from './contribute.js';
import type { Probed } from './probe.js';
import {
  MEDIA_INFO_MINOR,
  MEDIA_INFO_VERSION,
  type MediaInfoRecord,
} from './record.js';

const logger = createLogger('media-info');

const BATCH = 200;
const MAX_QUEUED = 2_000;
const FLUSH_MS = 5 * 60_000;
const TIMEOUT_MS = 15_000;
const REFUSED_PAUSE_MS = 60 * 60_000;

interface Queued {
  record: MediaInfoRecord;
  probed: Probed;
}

const queue = new Map<string, Queued>();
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

/** A probe as the site takes it: the record under each of the release's keys. */
function records({ record, probed }: Queued) {
  const info = packInfo(JSON.stringify(record)).toString('base64');
  return probed.releaseKeys.map((key) => ({
    key,
    file: probed.file,
    releaseFiles: probed.releaseFiles,
    size: probed.size,
    title: probed.title ?? null,
    info,
    version: MEDIA_INFO_VERSION,
    minor: MEDIA_INFO_MINOR,
  }));
}

async function flush(): Promise<void> {
  const base = communityUrl();
  const token = appConfig.community.instanceToken;
  if (flushing || !base || !token || queue.size === 0) return;
  flushing = true;
  try {
    while (queue.size > 0) {
      // One record per key, so a batch is cut by keys.
      const taken: [string, Queued][] = [];
      let keys = 0;
      for (const entry of queue) {
        keys += entry[1].probed.releaseKeys.length;
        if (keys > BATCH && taken.length > 0) break;
        taken.push(entry);
      }
      const batch = taken.flatMap(([, queued]) => records(queued));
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
  async send({ record, probed }: Contribution) {
    if (probed.releaseKeys.length === 0) return;
    if (queue.size >= MAX_QUEUED) return;
    queue.set(`${probed.file}\0${probed.releaseKeys.join(',')}`, {
      record,
      probed,
    });
    if (queue.size >= BATCH) await flush();
    else schedule();
  },
};
