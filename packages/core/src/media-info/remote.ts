import { z } from 'zod';
import { Cache, appConfig, createLogger, makeRequest } from '../utils/index.js';
import { communityUrl } from '../community/client.js';
import type { StoredFile } from '../db/repositories/media-info.js';
import { isValidReleaseKey } from '../release-blocklist/keys.js';
import { mayHold } from './filter.js';
import { checkPack, readPack } from './pack.js';

const logger = createLogger('media-info');

const MAX_LOOKUP_KEYS = 100;
/** Rows from the community site; never stored here. */
export const REMOTE_ORIGIN_PREFIX = 'remote:';
const ORIGIN = `${REMOTE_ORIGIN_PREFIX}community`;

const NU1_KEY_REGEX = /^nu1:[0-9a-f]{32}$/;
const TIMEOUT_MS = 3_000;
const HIT_TTL = 6 * 60 * 60;
const MISS_TTL = 60 * 60;
const FAILURE_BACKOFF_MS = 60_000;

/** Keys media info is filed under: content keys and canonical NZB URL keys. */
export function isMediaInfoKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    (isValidReleaseKey(key) || NU1_KEY_REGEX.test(key))
  );
}

const AnswerSchema = z.object({
  packs: z
    .array(
      z.object({
        keys: z.array(z.string()).max(8),
        pack: z.string().max(8 * 1024 * 1024),
      })
    )
    .max(MAX_LOOKUP_KEYS),
});

/** Each key's pack in base64, checked when fetched; empty when the site has none. */
const cache = Cache.getInstance<string, string>('media-info:packs');
let failedAt = 0;

async function fetchPacks(
  base: string,
  keys: string[]
): Promise<Map<string, string> | undefined> {
  try {
    const response = await makeRequest(`${base}/v1/media-info/lookup`, {
      method: 'POST',
      timeout: TIMEOUT_MS,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ keys }),
    });
    if (!response.ok) throw new Error(`returned ${response.status}`);
    const found = new Map<string, string>();
    for (const { keys: asked, pack } of AnswerSchema.parse(
      await response.json()
    ).packs) {
      if (!checkPack(Buffer.from(pack, 'base64'))) continue;
      for (const key of asked) found.set(key, pack);
    }
    return found;
  } catch (err) {
    logger.warn(
      { err: (err as Error)?.message },
      'media info lookup on the community site failed'
    );
    return undefined;
  }
}

function rowsOf(releaseKey: string, pack: string): StoredFile[] {
  try {
    const release = readPack(Buffer.from(pack, 'base64'));
    return release.files.map((file) => ({
      releaseKey,
      file: file.name,
      origin: ORIGIN,
      releaseFiles: release.releaseFiles,
      size: file.size,
      info: file.record,
      version: file.version,
      title: release.title,
    }));
  } catch {
    return [];
  }
}

/** The community site's files for these keys, cached per key. */
export async function remoteRows(keys: string[]): Promise<StoredFile[]> {
  const base = appConfig.community.mediaInfoLookups ? communityUrl() : null;
  const asked = [...new Set(keys.filter(isMediaInfoKey))];
  if (!base || asked.length === 0) return [];
  const wanted = await mayHold(base, asked);
  if (wanted.length === 0) return [];
  const cached = await cache.getMany(wanted);
  const packs = new Map<string, string>();
  wanted.forEach((key, i) => {
    if (cached[i]) packs.set(key, cached[i]);
  });
  const missing = wanted.filter((_, i) => cached[i] === undefined);
  // A site that's down would otherwise add its timeout to every stream list.
  if (missing.length > 0 && Date.now() - failedAt > FAILURE_BACKOFF_MS) {
    const chunks: string[][] = [];
    for (let i = 0; i < missing.length; i += MAX_LOOKUP_KEYS) {
      chunks.push(missing.slice(i, i + MAX_LOOKUP_KEYS));
    }
    await Promise.all(
      chunks.map(async (chunk) => {
        const found = await fetchPacks(base, chunk);
        if (!found) {
          failedAt = Date.now();
          return;
        }
        await Promise.all(
          chunk.map((key) => {
            const pack = found.get(key);
            if (pack) packs.set(key, pack);
            return cache.set(key, pack ?? '', pack ? HIT_TTL : MISS_TTL);
          })
        );
      })
    );
  }
  return [...packs].flatMap(([key, pack]) => rowsOf(key, pack));
}
