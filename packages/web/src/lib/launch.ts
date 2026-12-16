interface LaunchIntent {
  type: 'movie' | 'series' | 'anime';
  metaId: string;
  videoId?: string;
  start?: number;
}

export function isLaunchHash(hash: string): boolean {
  return hash === '#/open' || hash.startsWith('#/open?');
}

function validId(id: string | null): id is string {
  // The server encodes these opaque IDs into Jellyfin item descriptors.
  return !!id && id === id.trim() && !/[|\p{Cc}\uD800-\uDFFF]/u.test(id);
}

export function parseLaunchHash(hash: string): LaunchIntent | null {
  if (!isLaunchHash(hash) || hash.includes('#', 1)) return null;
  const query = hash.slice('#/open?'.length);
  // URLSearchParams tolerates malformed escapes by changing the decoded ID.
  try {
    decodeURIComponent(query);
  } catch {
    return null;
  }
  if (query.startsWith('?')) return null;
  const params = new URLSearchParams(query);
  const allowed = new Set(['type', 'metaId', 'videoId', 'start']);
  for (const name of params.keys()) {
    if (!allowed.delete(name)) return null;
  }

  const type = params.get('type');
  const metaId = params.get('metaId');
  const videoId = params.get('videoId');
  if (type !== 'movie' && type !== 'series' && type !== 'anime') return null;
  if (!validId(metaId) || (videoId !== null && !validId(videoId))) return null;
  if (type === 'movie' ? videoId !== null && videoId !== metaId : !videoId)
    return null;

  const raw = params.get('start');
  const start = raw === null ? undefined : Number(raw);
  if (raw !== null && (!/^\d+$/.test(raw) || !Number.isSafeInteger(start)))
    return null;
  return {
    type,
    metaId,
    ...(videoId !== null && { videoId }),
    ...(start !== undefined && { start }),
  };
}

/** Keep only this tab's launch link across the hosted server's sign-in and profile picker. */
export function launchAfterAuth(hash: string, fallback: string): string {
  if (!isLaunchHash(hash)) return fallback;
  return parseLaunchHash(hash) ? hash.slice(1) : '/open';
}
