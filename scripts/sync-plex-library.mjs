import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { exportItem, jellyfinClient } from './export-plex-movie.mjs';

async function* items(client, path, query = {}) {
  const limit = 50;
  for (let start = 0; ; start += limit) {
    const page = await client(path, {
      ...query,
      StartIndex: start,
      Limit: limit,
    });
    yield* page.Items;
    if (page.Items.length < limit || start + limit >= page.TotalRecordCount)
      return;
  }
}

async function sync(config, client, plexToken) {
  const seen = new Set();
  let failures = 0;
  for (const parent of config.catalogIds) {
    try {
      for await (const entry of items(client, 'Items', {
        ParentId: parent,
        Fields: 'ProviderIds',
      })) {
        if (seen.has(entry.Id)) continue;
        seen.add(entry.Id);
        try {
          if (entry.Type === 'Movie' && config.movies) {
            await save(entry, config.movies);
          } else if (entry.Type === 'Series' && config.shows) {
            for await (const episode of items(
              client,
              `Shows/${encodeURIComponent(entry.Id)}/Episodes`
            )) {
              if (
                episode.LocationType === 'Virtual' ||
                episode.CanDownload === false
              )
                continue;
              await save(episode, config.shows, entry);
            }
          } else {
            console.log(`Skipped ${entry.Type}: ${entry.Name}`);
          }
        } catch (error) {
          failures++;
          console.error(`Item ${entry.Id}: ${error.code ?? error.message}`);
        }
      }
    } catch (error) {
      failures++;
      console.error(`Catalog ${parent}: ${error.code ?? error.message}`);
    }
  }

  async function save(item, destination, series) {
    try {
      const target = await exportItem(client, item, destination.directory, {
        series,
      });
      if (target) console.log(target);
    } catch (error) {
      failures++;
      console.error(`Item ${item.Id}: ${error.code ?? error.message}`);
    }
  }

  // Refresh even after a partial run, so a prior failed Plex request is retried.
  for (const destination of [config.movies, config.shows].filter(Boolean)) {
    try {
      const url = new URL(
        `/library/sections/${destination.section}/refresh`,
        config.plexUrl
      );
      const response = await fetch(url, {
        headers: plexToken ? { 'X-Plex-Token': plexToken } : {},
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      failures++;
      console.error(`Plex section ${destination.section}: ${error.message}`);
    }
  }
  return failures;
}

try {
  const [filename, mode] = process.argv.slice(2);
  const token = process.env.AIOSTREAMS_JELLYFIN_TOKEN;
  if (!filename || !token || (mode && mode !== '--once'))
    throw new Error(
      'Usage: node scripts/sync-plex-library.mjs <config.json> [--once], with AIOSTREAMS_JELLYFIN_TOKEN set.'
    );
  const config = JSON.parse(await readFile(filename, 'utf8'));
  if (
    !Array.isArray(config.catalogIds) ||
    !config.catalogIds.length ||
    config.catalogIds.some((id) => typeof id !== 'string' || !id) ||
    (!config.movies && !config.shows)
  ) {
    throw new Error('Configure catalogIds and at least one Plex library.');
  }
  for (const destination of [config.movies, config.shows].filter(Boolean)) {
    if (
      typeof destination.directory !== 'string' ||
      !destination.directory ||
      !/^\d+$/.test(destination.section)
    ) {
      throw new Error(
        'Each Plex library requires a directory and numeric section.'
      );
    }
  }
  const client = jellyfinClient(config.jellyfinUrl, token);
  new URL(config.plexUrl);
  const minutes = config.intervalMinutes ?? 60;
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
    throw new Error('intervalMinutes must be between 1 and 1440.');
  }
  do {
    const failures = await sync(config, client, process.env.PLEX_TOKEN);
    console.log(`Plex sync finished with ${failures} failure(s).`);
    if (mode === '--once') {
      process.exitCode = failures ? 1 : 0;
      break;
    }
    await setTimeout(minutes * 60_000);
  } while (true);
} catch (error) {
  console.error(`Sync failed. ${error.code ?? error.message}`);
  process.exitCode = 1;
}
