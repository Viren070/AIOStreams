import { createWriteStream } from 'node:fs';
import { link, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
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

async function exportMovie(server, itemId, library, token, sourceId) {
  const base = new URL(server.endsWith('/') ? server : `${server}/`);
  const itemUrl = new URL(`Items/${encodeURIComponent(itemId)}`, base);
  itemUrl.searchParams.set('Fields', 'ProviderIds');
  const headers = { 'X-Emby-Token': token };
  const item = await (
    await request(itemUrl, { headers, redirect: 'error' })
  ).json();
  const title = typeof item.Name === 'string' ? safeTitle(item.Name) : '';
  if (
    item.Type !== 'Movie' ||
    !title ||
    !Number.isInteger(item.ProductionYear)
  ) {
    throw new Error('Expected a movie with a title and production year.');
  }

  const playbackUrl = new URL(
    `Items/${encodeURIComponent(itemId)}/PlaybackInfo`,
    base
  );
  playbackUrl.searchParams.set('IsPlayback', 'true');
  const { MediaSources } = await (
    await request(playbackUrl, { headers, redirect: 'error' })
  ).json();
  const source = MediaSources?.find(
    (entry) =>
      (!sourceId || entry.Id === sourceId) &&
      entry.Type === 'Default' &&
      entry.SupportsDirectPlay &&
      !entry.IsInfiniteStream &&
      containers.has(entry.Container) &&
      /^https?:\/\//i.test(entry.Path)
  );
  if (!source)
    throw new Error('No compatible direct-play movie source was found.');

  const imdb = item.ProviderIds?.Imdb;
  const name = `${title} (${item.ProductionYear})`;
  const folder = /^tt\d+$/.test(imdb) ? `${name} {imdb-${imdb}}` : name;
  const targetDirectory = join(library, folder);
  const filename = `${name}.${containers.get(source.Container)}`;
  await mkdir(library, { recursive: true });
  const staging = await mkdtemp(join(library, '.plex-export-'));
  try {
    const temporary = join(staging, 'download');
    const sourceHeaders = source.RequiredHttpHeaders ?? {};
    const response = await request(source.Path, {
      headers: sourceHeaders,
      redirect: Object.keys(sourceHeaders).length ? 'error' : 'follow',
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
    await pipeline(response.body, createWriteStream(temporary));
    if ((await stat(temporary)).size === 0) {
      throw new Error('The source returned an empty video.');
    }
    await mkdir(targetDirectory, { recursive: true });
    const target = join(targetDirectory, filename);
    await link(temporary, target);
    console.log(target);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

const [server, itemId, library, sourceId] = process.argv.slice(2);
const token = process.env.AIOSTREAMS_JELLYFIN_TOKEN;
if (!server || !itemId || !library || !token) {
  console.error(
    'Usage: AIOSTREAMS_JELLYFIN_TOKEN=… node scripts/export-plex-movie.mjs <Jellyfin URL> <movie ID> <Plex movies folder> [source ID]'
  );
  process.exitCode = 1;
} else {
  try {
    await exportMovie(server, itemId, library, token, sourceId);
  } catch (error) {
    // Fetch errors can contain a signed stream URL in their cause.
    console.error(`Export failed. ${error.code ?? error.message}`);
    process.exitCode = 1;
  }
}
