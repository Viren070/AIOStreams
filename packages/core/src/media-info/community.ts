import { appConfig, createLogger, makeRequest } from '../utils/index.js';
import { communityUrl } from '../community/client.js';
import {
  LOCAL_ORIGIN,
  MediaInfoRepository,
} from '../db/repositories/media-info.js';
import type { ContributionTarget } from './contribute.js';
import { encodePack, type PackedFile, type PackSource } from './pack.js';
import {
  MEDIA_INFO_MINOR,
  MEDIA_INFO_VERSION,
  type MediaInfoRecord,
} from './record.js';

const logger = createLogger('media-info');

// The site takes up to 500 releases and 8 MiB a call.
const MAX_RELEASES = 500;
const MAX_CALL_BYTES = 2 * 1024 * 1024;
const FLUSH_AT = 200;
const MAX_QUEUED = 2_000;
const FLUSH_MS = 5 * 60_000;
const TIMEOUT_MS = 30_000;
const REFUSED_PAUSE_MS = 60 * 60_000;
const STORED_PAGE = 1_000;
const PACKS_PER_TURN = 50;

/** A file for the community site, under every key of its release. */
export interface SharedFile {
  releaseKeys: string[];
  file: string;
  size: number | null;
  releaseFiles: number;
  title?: string;
  source: PackSource;
  version: number;
  minor: number;
  record: MediaInfoRecord;
}

interface Release {
  keys: string[];
  title?: string;
  releaseFiles: number;
  files: Map<string, PackedFile>;
}

const queue = new Map<string, Release>();
let timer: NodeJS.Timeout | undefined;
let flushing = false;
let refused: { token: string; until: number } | undefined;

export function sharing(): boolean {
  const token = appConfig.community.instanceToken;
  if (!communityUrl() || !token) return false;
  return refused?.token !== token || Date.now() >= refused.until;
}

function add(releases: Map<string, Release>, file: SharedFile): void {
  const id = file.releaseKeys.join(',');
  const release: Release = releases.get(id) ?? {
    keys: file.releaseKeys,
    releaseFiles: 0,
    files: new Map(),
  };
  release.title ??= file.title;
  release.releaseFiles = Math.max(release.releaseFiles, file.releaseFiles);
  release.files.set(file.file, {
    name: file.file,
    size: file.size,
    source: file.source,
    version: file.version,
    minor: file.minor,
    record: file.record,
  });
  releases.set(id, release);
}

function schedule(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    void flush();
  }, FLUSH_MS);
  timer.unref();
}

/** Queues a file; files go out a batch of releases at a time. */
export function share(file: SharedFile): void {
  if (!sharing() || file.releaseKeys.length === 0) return;
  if (!queue.has(file.releaseKeys.join(',')) && queue.size >= MAX_QUEUED) {
    return;
  }
  add(queue, file);
  if (queue.size >= FLUSH_AT) void flush();
  else schedule();
}

async function post(
  releases: { keys: string[]; pack: string }[]
): Promise<'sent' | 'refused'> {
  const base = communityUrl();
  const token = appConfig.community.instanceToken;
  if (!base || !token) return 'refused';
  const response = await makeRequest(`${base}/v1/media-info/contribute`, {
    method: 'POST',
    timeout: TIMEOUT_MS,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ releases }),
  });
  if (response.status === 401 || response.status === 403) {
    // A wrong token, or one the site's staff have not let share yet.
    refused = { token, until: Date.now() + REFUSED_PAUSE_MS };
    logger.warn(
      { status: response.status },
      "the community site refused this instance's media info"
    );
    return 'refused';
  }
  if (!response.ok) {
    throw new Error(`the community site answered ${response.status}`);
  }
  logger.debug(
    { releases: releases.length, result: await response.json() },
    'shared media info with the community site'
  );
  return 'sent';
}

/** Sends releases in calls the site takes; throws when one fails. */
async function send(releases: Iterable<Release>): Promise<'sent' | 'refused'> {
  let batch: { keys: string[]; pack: string }[] = [];
  let bytes = 0;
  let packed = 0;
  for (const release of releases) {
    // Packing runs on the event loop, which other requests share.
    if (++packed % PACKS_PER_TURN === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    const pack = encodePack({
      title: release.title,
      releaseFiles: release.releaseFiles,
      files: [...release.files.values()],
    }).toString('base64');
    if (
      batch.length >= MAX_RELEASES ||
      (batch.length > 0 && bytes + pack.length > MAX_CALL_BYTES)
    ) {
      if ((await post(batch)) === 'refused') return 'refused';
      batch = [];
      bytes = 0;
    }
    batch.push({ keys: release.keys, pack });
    bytes += pack.length;
  }
  return batch.length ? post(batch) : 'sent';
}

async function flush(): Promise<void> {
  if (flushing || queue.size === 0) return;
  flushing = true;
  const releases = [...queue.entries()];
  queue.clear();
  try {
    await send(releases.map(([, release]) => release));
  } catch (err) {
    logger.warn(
      { err: (err as Error)?.message },
      'sharing media info with the community site failed'
    );
    for (const [id, release] of releases) {
      if (!queue.has(id) && queue.size < MAX_QUEUED) queue.set(id, release);
    }
  } finally {
    flushing = false;
    if (queue.size > 0) schedule();
  }
}

export const communityTarget: ContributionTarget = {
  name: 'community',
  enabled: sharing,
  async send({ record, probed }) {
    share({
      ...probed,
      source: 'probe',
      version: MEDIA_INFO_VERSION,
      minor: MEDIA_INFO_MINOR,
      record,
    });
  },
};

export interface StoredShare {
  running: boolean;
  releases: number;
  files: number;
  finishedAt?: number;
  error?: string;
}

let stored: StoredShare | undefined;

export function storedShare(): StoredShare | undefined {
  return stored;
}

/**
 * Sends this instance's stored probes and StremThru reports. Stored probes
 * carry no minor, so any newer probe replaces them.
 */
export function shareStored(): boolean {
  if (stored?.running || !sharing()) return false;
  const progress: StoredShare = { running: true, releases: 0, files: 0 };
  stored = progress;
  void (async () => {
    try {
      let after = '';
      for (;;) {
        const keys = await MediaInfoRepository.releaseKeysAfter(
          after,
          STORED_PAGE,
          [LOCAL_ORIGIN, 'stremthru']
        );
        if (keys.length === 0) break;
        after = keys[keys.length - 1];
        const releases = new Map<string, Release>();
        // Our probe of a file wins over StremThru's report of it.
        const rows = (await MediaInfoRepository.getByKeys(keys)).sort(
          (a, b) =>
            Number(b.origin === LOCAL_ORIGIN) -
            Number(a.origin === LOCAL_ORIGIN)
        );
        for (const row of rows) {
          if (row.origin !== LOCAL_ORIGIN && row.origin !== 'stremthru') {
            continue;
          }
          const files = releases.get(row.releaseKey)?.files;
          if (files?.has(row.file)) continue;
          add(releases, {
            releaseKeys: [row.releaseKey],
            file: row.file,
            size: row.size,
            releaseFiles: row.releaseFiles,
            title: row.title ?? undefined,
            source: row.origin === LOCAL_ORIGIN ? 'probe' : 'stremthru',
            version: row.version,
            minor: 0,
            record: row.info,
          });
        }
        if ((await send(releases.values())) === 'refused') {
          throw new Error('the community site refused this instance');
        }
        progress.releases += releases.size;
        for (const release of releases.values()) {
          progress.files += release.files.size;
        }
      }
    } catch (err) {
      progress.error = (err as Error)?.message;
      logger.warn(
        { err: progress.error },
        'sharing stored media info with the community site failed'
      );
    } finally {
      progress.running = false;
      progress.finishedAt = Date.now();
    }
  })();
  return true;
}
