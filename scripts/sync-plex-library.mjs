import { fileURLToPath } from 'node:url';
import { resolve, relative } from 'node:path';
import { plexClient, syncGroups } from './sync-plex-groups.mjs';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { exportItem, items, jellyfinClient } from './export-plex-movie.mjs';

export async function syncPlexLibrary(
  config,
  client,
  plexToken,
  log = console,
  writeItem = exportItem,
  beforeRefresh = () => {},
  shared = (run) => run()
) {
  const seen = new Set();
  let failures = 0;
  let catalogFailed = false;
  const exports = new Map();
  const groups = new Map();
  const plex = plexClient(config.plexUrl, plexToken);

  async function visit(entry) {
    if (seen.has(entry.Id)) return;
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
            episode.CanDownload === false ||
            seen.has(episode.Id)
          )
            continue;
          seen.add(episode.Id);
          await save(episode, config.shows, entry);
        }
      } else if (config.groups && ['BoxSet', 'Playlist'].includes(entry.Type)) {
        const members = [];
        const path =
          entry.Type === 'Playlist'
            ? `Playlists/${encodeURIComponent(entry.Id)}/Items`
            : 'Items';
        for await (const member of items(client, path, {
          ParentId: entry.Id,
          Fields: 'ProviderIds',
        })) {
          members.push(member.Id);
          await visit(member);
        }
        groups.set(entry.Id, { ...entry, members });
      } else if (
        entry.Type === 'Episode' &&
        config.shows &&
        entry.SeriesId &&
        entry.CanDownload !== false
      ) {
        const series = await client(
          `Items/${encodeURIComponent(entry.SeriesId)}`,
          { Fields: 'ProviderIds' }
        );
        await save(entry, config.shows, series);
      }
    } catch (error) {
      // Enumeration failed, so the catalogue may be incomplete. Items that are
      // merely not playable fail inside save() and are omitted on purpose.
      failures++;
      catalogFailed = true;
      log.error(`Item ${entry.Id}: ${error.code ?? error.message}`);
    }
  }

  for (const parent of config.catalogIds) {
    try {
      for await (const entry of items(client, 'Items', {
        ParentId: parent,
        Fields: 'ProviderIds',
      })) {
        await visit(entry);
      }
    } catch (error) {
      failures++;
      catalogFailed = true;
      log.error(`Catalog ${parent}: ${error.code ?? error.message}`);
    }
  }
  if (config.groups) {
    try {
      for await (const entry of items(client, 'Items', {
        IncludeItemTypes: 'Playlist',
      })) {
        await visit(entry);
      }
    } catch (error) {
      failures++;
      catalogFailed = true;
      log.error(`Playlists: ${error.code ?? error.message}`);
    }
  }

  async function save(item, destination, series) {
    try {
      const target = await writeItem(client, item, destination.directory, {
        series,
        timeoutMs: config.downloadTimeoutMs,
      });
      if (target.created) log.log(target.path);
      const path = resolve(
        destination.plexDirectory ?? destination.directory,
        relative(destination.directory, target.path)
      );
      exports.set(item.Id, { path, section: String(destination.section) });
      if (series)
        exports.set(series.Id, {
          path,
          section: String(destination.section),
          show: true,
        });
    } catch (error) {
      failures++;
      log.error(`Item ${item.Id}: ${error.code ?? error.message}`);
    }
  }

  if ((await beforeRefresh(catalogFailed)) === false) return failures;

  // Refresh even after a partial run, so a prior failed Plex request is retried.
  await shared(async () => {
    for (const destination of [config.movies, config.shows].filter(Boolean)) {
      try {
        await plex(`/library/sections/${destination.section}/refresh`);
      } catch (error) {
        failures++;
        log.error(`Plex section ${destination.section}: ${error.message}`);
      }
    }
    if (groups.size) {
      try {
        await syncGroups(
          plex,
          groups,
          exports,
          [config.movies, config.shows]
            .filter(Boolean)
            .map((destination) => String(destination.section))
        );
      } catch (error) {
        failures++;
        log.error(`Plex groups: ${error.code ?? error.message}`);
      }
    }
  });
  return failures;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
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
    // Requests are made at absolute paths, so a path prefix would be dropped.
    if (new URL(config.plexUrl).pathname !== '/')
      throw new Error('plexUrl must be the server origin, without a path.');
    const minutes = config.intervalMinutes ?? 60;
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
      throw new Error('intervalMinutes must be between 1 and 1440.');
    }
    do {
      const failures = await syncPlexLibrary(
        config,
        client,
        process.env.PLEX_TOKEN
      );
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
}
