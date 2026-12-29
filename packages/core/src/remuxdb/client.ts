import { z } from 'zod';
import {
  Cache,
  DistributedLock,
  appConfig,
  createLogger,
  makeRequest,
} from '../utils/index.js';
import { instanceId } from '../stream-sessions/index.js';

const logger = createLogger('remuxdb');

const nullableString = z.string().nullable().optional();
const nullableNumber = z.number().nullable().optional();

export const ProbeSourceSchema = z.looseObject({
  kind: z.string(),
  filename: nullableString,
  indexer: nullableString,
  indexer_guid: nullableString,
  torrent_info_hash: nullableString,
  torrent_file_idx: nullableNumber,
});
export type ProbeSource = z.infer<typeof ProbeSourceSchema>;

export const TrackDetailSchema = z.looseObject({
  kind: z.string(),
  idx: z.number(),
  is_default: z.boolean(),
  is_forced: z.boolean(),
  is_hearing_impaired: z.boolean(),
  is_external: z.boolean(),
  is_anamorphic: z.boolean(),
  hdr10_plus_present: z.boolean(),
  codec: nullableString,
  language: nullableString,
  title: nullableString,
  bit_rate: nullableNumber,
  bit_depth: nullableNumber,
  pixel_format: nullableString,
  profile: nullableString,
  level: nullableNumber,
  ref_frames: nullableNumber,
  width: nullableNumber,
  height: nullableNumber,
  fps: nullableNumber,
  aspect_ratio: nullableString,
  color_primaries: nullableString,
  color_range: nullableString,
  color_space: nullableString,
  color_transfer: nullableString,
  dv_profile: nullableNumber,
  channels: nullableNumber,
  sample_rate: nullableNumber,
  channel_layout: nullableString,
});
export type TrackDetail = z.infer<typeof TrackDetailSchema>;

export const MediaProbeVersionSchema = z
  .looseObject({
    content_hash: nullableString,
    container: nullableString,
    duration: nullableNumber,
    size: nullableNumber,
    bitrate: nullableNumber,
    virtual_chapters: z.boolean().optional(),
    chapters: z.array(z.unknown()).optional(),
    attachments: z.array(z.unknown()).nullable().optional(),
    sources: z.array(ProbeSourceSchema),
    tracks: z.array(TrackDetailSchema),
  })
  // Only chapter presence is used, and the lists bloat the cache.
  .transform(({ chapters, attachments: _attachments, ...version }) => ({
    ...version,
    has_chapters: (chapters?.length ?? 0) > 0,
  }));
export type MediaProbeVersion = z.infer<typeof MediaProbeVersionSchema>;
const MediaProbeVersionsSchema = z.array(MediaProbeVersionSchema);

const probeCache = Cache.getInstance<string, MediaProbeVersion[]>(
  'remuxdb:versions'
);
const bgRefreshCache = Cache.getInstance<string, number>('remuxdb:bg-refresh');

function cacheKey(imdbId: string, season?: number, episode?: number): string {
  return `${imdbId}:${season ?? ''}:${episode ?? ''}`;
}

async function cacheVersions(
  key: string,
  versions: MediaProbeVersion[] | null
): Promise<void> {
  await probeCache.set(
    key,
    versions ?? [],
    versions === null
      ? appConfig.remuxdb.errorCacheTtl
      : versions.length > 0
        ? appConfig.remuxdb.cacheTtl
        : appConfig.remuxdb.negativeCacheTtl
  );
}

function triggerBackgroundRefresh(
  key: string,
  imdbId: string,
  season?: number,
  episode?: number
): void {
  (async () => {
    const intervalS = appConfig.remuxdb.minimumBackgroundRefreshInterval;
    const lastRefresh = await bgRefreshCache.get(key);
    if (lastRefresh && Date.now() - lastRefresh < intervalS * 1000) return;
    await bgRefreshCache.set(key, Date.now(), intervalS);

    const versions = await fetchFromApi(imdbId, season, episode);
    // A failed or empty refresh never replaces what's cached.
    if (versions?.length) await cacheVersions(key, versions);
  })().catch((error) =>
    logger.debug(`remuxdb background refresh failed for ${key}: ${error}`)
  );
}

export async function invalidateProbeVersions(
  imdbId: string,
  season?: number,
  episode?: number
): Promise<void> {
  const key = cacheKey(imdbId, season, episode);
  await Promise.all([probeCache.delete(key), bgRefreshCache.delete(key)]);
}

export async function fetchProbeVersions(
  imdbId: string,
  season?: number,
  episode?: number
): Promise<MediaProbeVersion[]> {
  const key = cacheKey(imdbId, season, episode);
  const cached = await probeCache.get(key);
  if (cached !== undefined) {
    triggerBackgroundRefresh(key, imdbId, season, episode);
    return cached;
  }

  const versions = await fetchFromApi(imdbId, season, episode);
  await cacheVersions(key, versions);
  return versions ?? [];
}

/** Failure is `null`, not `undefined`: a memory-lock waiter that arrives late treats `undefined` as still pending. */
async function fetchFromApi(
  imdbId: string,
  season?: number,
  episode?: number
): Promise<MediaProbeVersion[] | null> {
  const { result } = await DistributedLock.getInstance().withLock(
    `remuxdb:fetch:${cacheKey(imdbId, season, episode)}`,
    () => _fetchFromApi(imdbId, season, episode),
    { type: 'memory' }
  );
  return result;
}

async function _fetchFromApi(
  imdbId: string,
  season?: number,
  episode?: number
): Promise<MediaProbeVersion[] | null> {
  try {
    // An episode is addressed in the id; query parameters are ignored.
    const id =
      season !== undefined && episode !== undefined
        ? `${imdbId}:${season}:${episode}`
        : imdbId;
    const url = `${appConfig.remuxdb.baseUrl}/api/media/${encodeURIComponent(id)}/versions`;

    const response = await makeRequest(url, {
      method: 'GET',
      timeout: 2000,
      headers: { 'x-client-id': instanceId() },
    });
    if (response.status === 404) return [];
    if (!response.ok) {
      throw new Error(`returned ${response.status}`);
    }
    return MediaProbeVersionsSchema.parse(await response.json());
  } catch (error) {
    logger.warn(`remuxdb lookup failed for ${imdbId}: ${error}`);
    return null;
  }
}
