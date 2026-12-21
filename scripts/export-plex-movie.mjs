import { createWriteStream } from 'node:fs';
import { link, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

const containers = new Map([
  ['mp4', 'mp4'],
  ['m4v', 'm4v'],
  ['mkv', 'mkv'],
  ['matroska', 'mkv'],
  ['mov', 'mov'],
]);

function safeTitle(title) {
  return title
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  return response;
}

export function jellyfinClient(server, token) {
  const base = new URL(server.endsWith('/') ? server : `${server}/`);
  // A JSON `body` makes the call a POST; without one it stays a GET.
  return async (path, query = {}, { signal, body } = {}) => {
    const url = new URL(path, base);
    url.search = new URLSearchParams(query);
    const headers = { 'X-Emby-Token': token };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const timeout = AbortSignal.timeout(120_000);
    return (
      await request(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
    ).json();
  };
}

// Titles repeat across years and remakes, so the folder carries an identity
// Plex can match on. Without an external id the item's own id keeps two
// different items from sharing a folder, and stays the same on every export.
function identity({ ProviderIds, Id }) {
  const { Imdb: imdb, Tmdb: tmdb } = ProviderIds ?? {};
  if (/^tt\d+$/.test(imdb)) return `{imdb-${imdb}}`;
  if (/^\d+$/.test(tmdb)) return `{tmdb-${tmdb}}`;
  const own = String(Id ?? '').replace(/[^\w-]/g, '');
  return own ? `{aiostreams-${own}}` : '';
}

export function moviePath(item) {
  const title = typeof item.Name === 'string' ? safeTitle(item.Name) : '';
  if (
    item.Type !== 'Movie' ||
    !title ||
    !Number.isInteger(item.ProductionYear)
  ) {
    throw new Error('Expected a movie with a title and production year.');
  }
  const name = `${title} (${item.ProductionYear})`;
  const tag = identity(item);
  return join(tag ? `${name} ${tag}` : name, name);
}

export function episodePath(episode, series) {
  const title = safeTitle(series.Name);
  const { ParentIndexNumber: season, IndexNumber: number } = episode;
  if (
    !title ||
    /^\.+$/.test(title) ||
    !Number.isInteger(season) ||
    season < 0 ||
    !Number.isInteger(number) ||
    number < 1
  ) {
    throw new Error('Expected a series title, season and episode number.');
  }
  const name = Number.isInteger(series.ProductionYear)
    ? `${title} (${series.ProductionYear})`
    : title;
  const tag = identity(series);
  const folder = tag ? `${name} ${tag}` : name;
  const seasonCode = String(season).padStart(2, '0');
  const episodeCode = String(number).padStart(2, '0');
  return join(
    folder,
    `Season ${seasonCode}`,
    `${name} - s${seasonCode}e${episodeCode}`
  );
}

export async function resolvePlexSource(client, item, sourceId, signal) {
  const { MediaSources } = await client(
    `Items/${encodeURIComponent(item.Id)}/PlaybackInfo`,
    { IsPlayback: 'true' },
    // Sources that need request headers are only offered to a caller that
    // says it forwards them, and both readers do.
    { signal, body: { EnableRequiredHttpHeaders: true } }
  );
  const source = MediaSources?.find(
    (entry) =>
      (!sourceId || entry.Id === sourceId) &&
      entry.Type === 'Default' &&
      entry.SupportsDirectPlay &&
      !entry.IsInfiniteStream &&
      containers.has(entry.Container) &&
      /^https?:\/\//i.test(entry.Path)
  );
  if (!source) throw new Error('No compatible direct-play source was found.');

  return {
    url: source.Path,
    headers: source.RequiredHttpHeaders ?? {},
    extension: containers.get(source.Container),
  };
}

const DOWNLOAD_TIMEOUT_MS = 6 * 3600_000;

export async function exportItem(
  client,
  item,
  library,
  { sourceId, series, timeoutMs = DOWNLOAD_TIMEOUT_MS } = {}
) {
  const stem = join(
    library,
    series ? episodePath(item, series) : moviePath(item)
  );
  for (const extension of new Set(containers.values())) {
    const existing = await stat(`${stem}.${extension}`).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (existing?.isFile())
      return { path: `${stem}.${extension}`, created: false };
  }
  const source = await resolvePlexSource(client, item, sourceId);
  const target = `${stem}.${source.extension}`;
  await mkdir(library, { recursive: true });
  const staging = await mkdtemp(join(library, '.plex-export-'));
  try {
    const temporary = join(staging, 'download');
    const sourceHeaders = source.headers;
    // One deadline covers the response headers and the whole body transfer.
    const signal = AbortSignal.timeout(timeoutMs);
    const response = await request(source.url, {
      headers: sourceHeaders,
      redirect: Object.keys(sourceHeaders).length ? 'error' : 'follow',
      signal,
    });
    if (
      !response.body ||
      response.status !== 200 ||
      !/^(video\/|application\/(octet-stream|mp4|x-matroska)(;|$))/i.test(
        response.headers.get('content-type') ?? ''
      )
    ) {
      await response.body?.cancel();
      throw new Error('The source did not return a complete video response.');
    }
    await pipeline(response.body, createWriteStream(temporary), { signal });
    if ((await stat(temporary)).size === 0) {
      throw new Error('The source returned an empty video.');
    }
    await mkdir(dirname(target), { recursive: true });
    try {
      await link(temporary, target);
    } catch (error) {
      if (error.code === 'EEXIST') return { path: target, created: false };
      throw error;
    }
    return { path: target, created: true };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [server, itemId, library, sourceId] = process.argv.slice(2);
  const token = process.env.AIOSTREAMS_JELLYFIN_TOKEN;
  try {
    if (!server || !itemId || !library || !token) {
      throw new Error(
        'Usage: AIOSTREAMS_JELLYFIN_TOKEN=… node scripts/export-plex-movie.mjs <Jellyfin URL> <movie ID> <Plex movies folder> [source ID]'
      );
    }
    const client = jellyfinClient(server, token);
    const item = await client(`Items/${encodeURIComponent(itemId)}`, {
      Fields: 'ProviderIds',
    });
    const target = await exportItem(client, item, library, { sourceId });
    console.log(target.created ? target.path : 'Movie already present.');
  } catch (error) {
    console.error(`Export failed. ${error.code ?? error.message}`);
    process.exitCode = 1;
  }
}

export async function* items(client, path, query = {}) {
  const limit = 50;
  for (let start = 0; ;) {
    const page = await client(path, {
      ...query,
      StartIndex: start,
      Limit: limit,
    });
    yield* page.Items;
    start += page.Items.length;
    // A server may cap a page below the limit, so only the total (or an empty
    // page, when none is reported) ends the listing.
    if (
      !page.Items.length ||
      (Number.isInteger(page.TotalRecordCount) &&
        start >= page.TotalRecordCount)
    )
      return;
  }
}
