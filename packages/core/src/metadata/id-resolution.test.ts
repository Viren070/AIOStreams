import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, test } from 'node:test';
import { buildAnimeEntry } from '../anime-database/builder.js';
import { mergeSources } from '../anime-database/merger.js';
import { animeListXmlSource } from '../anime-database/sources/anime-list-xml.js';
import { animeApiSource } from '../anime-database/sources/animeapi.js';
import { fribbSource } from '../anime-database/sources/fribb.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { IdParser } from '../utils/id-parser.js';
import { IdMappingDataset } from './id-mappings.js';
import { resolveCrossProviderIds } from './id-resolution.js';

before(async (t) => {
  t.mock.method(SettingsRepository, 'getAll', async () => []);
  t.mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
});

async function resolveAnime(
  mapping: unknown,
  extra?: { xml?: string; animeApi?: object }
) {
  const dir = await mkdtemp(path.join(tmpdir(), 'anime-ids-'));
  try {
    const file = path.join(dir, 'fixture.json');
    const row = {
      anidb_id: 1,
      type: 'MOVIE',
      imdb_id: 'tt3646944',
      themoviedb_id: mapping,
    };
    await writeFile(file, JSON.stringify([row]));
    const entries = await Array.fromAsync(fribbSource.parse(file));
    const batches = [{ sourceId: fribbSource.id, entries }];
    if (extra?.xml) {
      await writeFile(file, extra.xml);
      batches.push({
        sourceId: animeListXmlSource.id,
        entries: await Array.fromAsync(animeListXmlSource.parse(file)),
      });
    }
    if (extra?.animeApi) {
      await writeFile(file, JSON.stringify([{ anidb: 1, ...extra.animeApi }]));
      batches.push({
        sourceId: animeApiSource.id,
        entries: await Array.fromAsync(animeApiSource.parse(file)),
      });
    }
    const [record] = mergeSources(batches);
    const entry = buildAnimeEntry(record);
    return (type: 'movie' | 'series', id = row.imdb_id) =>
      resolveCrossProviderIds(IdParser.parse(id, type)!, entry, type);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('a parent series ID leaves the film available for IMDb lookup', async () => {
  const resolve = await resolveAnime({ tv: 1429 });
  assert.equal(resolve('movie').imdbId, 'tt3646944');
  assert.equal(resolve('movie').tmdbId, undefined);
  assert.equal(resolve('series').tmdbId, 1429);
});

test('uses the IMDb mapping when only a parent series is known', async (t) => {
  const resolve = await resolveAnime({ tv: 1429 });
  const lookup = t.mock.method(
    IdMappingDataset.getInstance(),
    'resolve',
    () => ({
      tmdbId: 23,
    })
  );
  assert.equal(resolve('movie').tmdbId, 23);
  const [type, ids] = lookup.mock.calls[0].arguments;
  assert.equal(type, 'movie');
  assert.equal(ids.imdbId, 'tt3646944');
  assert.equal(ids.tmdbId, undefined);
});

test('does not use a film ID for a series', async () => {
  const resolve = await resolveAnime({ movie: [23] });
  assert.equal(resolve('series').tmdbId, undefined);
});

test('selects the requested TMDB namespace and respects explicit IDs', async () => {
  const resolve = await resolveAnime({ tv: 1429, movie: [23, 24] });
  assert.equal(resolve('movie').tmdbId, 23);
  assert.equal(resolve('series').tmdbId, 1429);
  assert.equal(resolve('movie', 'tmdb:48').tmdbId, 48);
});

test('a standalone XML ID replaces only the Fribb movie mapping', async () => {
  const xml =
    '<anime-list><anime anidbid="1" tmdbid="23"></anime></anime-list>';
  for (const mapping of [{ tv: 42 }, { tv: 42, movie: [22] }]) {
    const resolve = await resolveAnime(mapping, { xml });
    assert.equal(resolve('movie').tmdbId, 23);
    assert.equal(resolve('series').tmdbId, 42);
  }
});

test('a later TV mapping does not overwrite a movie ID', async () => {
  const resolve = await resolveAnime(
    { movie: [23] },
    { animeApi: { themoviedb: 42, themoviedb_type: 'tv' } }
  );
  assert.equal(resolve('movie').tmdbId, 23);
  assert.equal(resolve('series').tmdbId, 42);
});

test('scalar mappings remain usable when no type is known', async () => {
  for (const id of [123, '123']) {
    const resolve = await resolveAnime(id);
    assert.equal(resolve('movie').tmdbId, 123);
    assert.equal(resolve('series').tmdbId, 123);
  }
});
