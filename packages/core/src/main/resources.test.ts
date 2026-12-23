import assert from 'node:assert/strict';
import { before, it } from 'node:test';
import { AnimeDatabase } from '../anime-database/database.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import type { Addon } from '../db/schemas.js';
import { IdMappingDataset } from '../metadata/id-mappings.js';
import { TMDBMetadata } from '../metadata/tmdb.js';
import { StreamContext } from '../streams/context.js';
import { Cache } from '../utils/cache.js';
import { AIOStreams } from './index.js';
import type { AIOStreamsContext } from './types.js';
import { Wrapper } from './wrapper.js';

before(async (t) => {
  t.mock.method(SettingsRepository, 'getVersion', async () => 0);
  t.mock.method(SettingsRepository, 'getAll', async () => [
    {
      key: 'resources.cache.pipeline.ttl',
      value: '60',
      updated_at: new Date(),
      updated_by: null,
    },
  ]);
  await settingsStore.initialise();
});

for (const {
  type,
  id,
  datasetId,
  datasetThrows,
  fallbackId,
  alias,
  imdbAddon,
  aliasFails,
} of [
  {
    type: 'movie',
    id: 'tmdb:693134',
    datasetId: 'tt15239678',
    alias: 'tt15239678',
    imdbAddon: true,
  },
  {
    type: 'series',
    id: 'tmdb:1396:2:3',
    datasetThrows: true,
    fallbackId: 'tt0903747',
    alias: 'tt0903747:2:3',
    imdbAddon: true,
  },
  { type: 'movie', id: 'tmdb:1', imdbAddon: true, aliasFails: true },
  { type: 'movie', id: 'tmdb:2', imdbAddon: false },
]) {
  it(`dispatches streams for ${id}${imdbAddon ? '' : ' without IMDb addons'}`, async (t) => {
    t.mock.method(AnimeDatabase.prototype, 'getEntryById', async () => null);
    t.mock.method(StreamContext.prototype, 'startMetadataFetch', () => {});
    t.mock.method(IdMappingDataset.prototype, 'isLoaded', () => true);
    const dataset = t.mock.method(
      IdMappingDataset.prototype,
      'imdbIdFor',
      () => {
        if (datasetThrows) throw new Error('Dataset unavailable');
        return datasetId;
      }
    );
    const tmdb = t.mock.method(
      TMDBMetadata.prototype,
      'getImdbId',
      async () => {
        if (!fallbackId) throw new Error('Mapping unavailable');
        return fallbackId;
      }
    );
    const dispatched = new Map<string, string>();
    t.mock.method(
      Wrapper.prototype,
      'getStreams',
      async function (this: Wrapper, _type: string, videoId: string) {
        const { addon } = this as unknown as { addon: Addon };
        dispatched.set(addon.name, videoId);
        return [];
      }
    );

    const engine = new AIOStreams({
      formatter: { id: 'prism' },
      presets: [],
      sortCriteria: { global: [] },
      tmdbApiKey: 'test',
    });
    const { ctx } = engine as unknown as { ctx: AIOStreamsContext };
    for (const name of imdbAddon ? ['tmdb', 'imdb'] : ['tmdb']) {
      ctx.addons.push({
        name,
        instanceId: name,
        manifestUrl: `https://${name}.example/manifest.json`,
        preset: { id: name, type: 'custom', options: {} },
        enabled: true,
        timeout: 1000,
      });
      ctx.supportedResources[name] = [
        {
          name: 'stream',
          types: [type],
          idPrefixes: name === 'tmdb' ? ['tmdb:', 'tt'] : ['tt'],
        },
      ];
    }

    const cacheWrite = aliasFails
      ? t.mock.method(Cache.getInstance('pipeline-result'), 'set')
      : undefined;
    const result = await engine.getStreams(id, type, !aliasFails);
    assert.deepEqual(result.errors, []);
    if (cacheWrite) assert.equal(cacheWrite.mock.callCount(), 0);
    const expected = new Map([['tmdb', id]]);
    if (alias) expected.set('imdb', alias);
    assert.deepEqual(dispatched, expected);
    assert.equal(engine.getStreamContext()?.id, id);
    assert.deepEqual(
      dataset.mock.calls.map((call) => call.arguments),
      imdbAddon ? [[type, 'tmdb', Number(id.split(':')[1])]] : []
    );
    assert.deepEqual(
      tmdb.mock.calls.map((call) => call.arguments),
      imdbAddon && !datasetId
        ? [[type === 'series' ? 'tv' : 'movie', Number(id.split(':')[1])]]
        : []
    );
  });
}
