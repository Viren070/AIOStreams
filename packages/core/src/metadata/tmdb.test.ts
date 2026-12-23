import assert from 'node:assert/strict';
import { before, it } from 'node:test';
import '../anime-database/database.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import './id-mappings.js';
import { TMDBMetadata } from './tmdb.js';
import '../streams/context.js';
import { Cache } from '../utils/cache.js';
import '../main/index.js';
import '../main/wrapper.js';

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

for (const { imdbId, days } of [
  { imdbId: null, days: 1 },
  { imdbId: 'tt1', days: 30 },
]) {
  it(`caches ${imdbId ?? 'a missing IMDb ID'} for ${days * 24} hours`, async (t) => {
    const metadata = new TMDBMetadata({ apiKey: 'test' });
    t.mock.method(
      metadata as unknown as { getJson: TMDBMetadata['getJson'] },
      'getJson',
      async () => ({ imdb_id: imdbId })
    );
    const cache = Cache.getInstance<string, string>('tmdb_imdb_id');
    t.mock.method(cache, 'get', async () => undefined);
    const cacheWrite = t.mock.method(cache, 'set', async () => {});

    assert.equal(await metadata.getImdbId('movie', 1), imdbId ?? undefined);
    assert.deepEqual(
      cacheWrite.mock.calls.map((call) => call.arguments),
      [['movie:1', imdbId ?? '', days * 24 * 60 * 60]]
    );
  });
}
