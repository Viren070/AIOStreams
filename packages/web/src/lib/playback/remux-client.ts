export interface RemuxInfo {
  playlistUrl: string;
  duration: number | null;
  startOffset: number;
  requestedStart?: number;
  audioIndex?: number | null;
  audioTracks?: {
    index: number;
    codec: string | null;
    language: string | null;
    title: string | null;
  }[];
}

export function isRemuxBrowser(agent: string): boolean {
  if (/iPhone/.test(agent) && /AppleWebKit\//.test(agent)) return true;
  return (
    /Version\/[\d.]+.*Safari\//.test(agent) &&
    /(?:Macintosh|iPhone|iPad|iPod)/.test(agent) &&
    !/Chrome\/|CriOS\/|FxiOS\/|EdgiOS\/|Edg\/|OPR\/|Android|AppleTV|tvOS/.test(
      agent
    )
  );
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
  signal: AbortSignal,
  audioLanguages: string[] = [],
  startMs = 0
): Promise<RemuxInfo | null> {
  const address = new URL(url);
  if (
    !address.pathname.includes('/api/v1/proxy/') &&
    !address.pathname.includes('/api/v1/debrid/playback/')
  )
    return null;
  address.searchParams.set('__aiostreams_remux', 'resolve');
  if (Number.isFinite(startMs) && startMs > 0)
    address.searchParams.set('__aiostreams_start', String(startMs / 1000));
  if (audioLanguages.length)
    address.searchParams.set(
      '__aiostreams_audio_languages',
      audioLanguages.join(',')
    );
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
      (typeof value.duration !== 'number' ||
        !Number.isFinite(value.duration))) ||
    (value.audioIndex !== undefined &&
      value.audioIndex !== null &&
      (!Number.isSafeInteger(value.audioIndex) ||
        typeof value.audioIndex !== 'number')) ||
    (value.audioTracks !== undefined &&
      (!Array.isArray(value.audioTracks) ||
        !value.audioTracks.every(
          (track: unknown) =>
            isRecord(track) &&
            typeof track.index === 'number' &&
            Number.isSafeInteger(track.index) &&
            (track.codec === null || typeof track.codec === 'string') &&
            (track.language === null || typeof track.language === 'string') &&
            (track.title === null || typeof track.title === 'string')
        )))
  )
    throw new Error('Invalid remux response');
  return {
    playlistUrl: value.playlistUrl,
    startOffset: value.startOffset,
    ...(typeof value.requestedStart === 'number' &&
      value.requestedStart > 0 &&
      value.requestedStart === startMs / 1000 && {
        requestedStart: value.requestedStart,
      }),
    duration: value.duration,
    ...(value.audioIndex !== undefined && { audioIndex: value.audioIndex }),
    ...(value.audioTracks !== undefined && { audioTracks: value.audioTracks }),
  };
}

export async function seekRemux(
  playlistUrl: string,
  seconds: number,
  signal: AbortSignal,
  audioIndex?: number
): Promise<{ playlistUrl: string; startOffset: number }> {
  const url = new URL('../seek', playlistUrl);
  url.searchParams.set('t', String(seconds));
  if (audioIndex !== undefined)
    url.searchParams.set('audio', String(audioIndex));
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
