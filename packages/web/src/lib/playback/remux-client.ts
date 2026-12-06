export interface RemuxInfo {
  playlistUrl: string;
  duration: number | null;
  startOffset: number;
}

export function remuxSourceUrl(url: string): string {
  let address: URL;
  try {
    address = new URL(url);
  } catch {
    return url;
  }
  if (
    address.pathname.includes('/api/v1/proxy/') ||
    address.pathname.includes('/api/v1/debrid/playback/')
  ) {
    address.searchParams.set('__aiostreams_remux', 'source');
    return address.href;
  }
  return url;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function resolveRemux(
  url: string,
  signal: AbortSignal
): Promise<RemuxInfo | null> {
  const address = new URL(url);
  if (
    !address.pathname.includes('/api/v1/proxy/') &&
    !address.pathname.includes('/api/v1/debrid/playback/')
  )
    return null;
  address.searchParams.set('__aiostreams_remux', 'resolve');
  const response = await fetch(address, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Remux lookup failed (${response.status})`);
  const value: unknown = await response.json();
  if (!isRecord(value)) throw new Error('Invalid remux response');
  if (value.remux === false) return null;
  if (
    value.remux !== true ||
    typeof value.playlistUrl !== 'string' ||
    typeof value.startOffset !== 'number' ||
    !Number.isFinite(value.startOffset) ||
    (value.duration !== null &&
      (typeof value.duration !== 'number' || !Number.isFinite(value.duration)))
  )
    throw new Error('Invalid remux response');
  return {
    playlistUrl: value.playlistUrl,
    startOffset: value.startOffset,
    duration: value.duration,
  };
}

export async function seekRemux(
  playlistUrl: string,
  seconds: number,
  signal: AbortSignal
): Promise<{ playlistUrl: string; startOffset: number }> {
  const url = new URL('../seek', playlistUrl);
  url.searchParams.set('t', String(seconds));
  const response = await fetch(url, { method: 'POST', signal });
  if (!response.ok) throw new Error(`Remux seek failed (${response.status})`);
  const value: unknown = await response.json();
  if (
    !isRecord(value) ||
    typeof value.startOffset !== 'number' ||
    !Number.isFinite(value.startOffset) ||
    typeof value.generation !== 'number' ||
    !Number.isSafeInteger(value.generation) ||
    value.generation < 0
  )
    throw new Error('Invalid remux seek response');
  return {
    playlistUrl: new URL(`../${value.generation}/playlist.m3u8`, playlistUrl)
      .href,
    startOffset: value.startOffset,
  };
}
