import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it, mock } from 'node:test';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { shuffleCache } from './caches.js';
import { applyCatalogModifications } from './catalog.js';
import type { AIOStreamsContext } from './types.js';

function applyShuffle(
  cacheKey: string,
  itemId: string,
  persistShuffleFor: number
) {
  const ctx = {
    userData: {
      catalogModifications: [
        { id: 'catalog', type: 'movie', shuffle: true, persistShuffleFor },
      ],
    },
  } as AIOStreamsContext;
  return applyCatalogModifications(
    ctx,
    [{ id: itemId, type: 'movie' }],
    'catalog',
    'movie',
    undefined,
    cacheKey
  );
}

describe('catalog shuffle persistence', () => {
  const runId = randomUUID();

  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => [
      {
        key: 'resources.cache.maxValueBytes',
        value: '256',
        updated_at: new Date(0),
        updated_by: null,
      },
    ]);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    mock.restoreAll();
    if (process.env.REDIS_URI) {
      // Keep Redis's periodic write flush out of the order under test.
      mock.timers.enable({ apis: ['setInterval'] });
      await shuffleCache.waitUntilReady();
    }
  });

  after(() => {
    if (process.env.REDIS_URI) mock.timers.reset();
  });

  it('refreshes the cached shuffle when the persistence duration changes', async () => {
    const key = `${runId}:duration-change`;
    const original = await applyShuffle(key, 'original', 24);
    await shuffleCache.flush();
    assert.deepEqual(await applyShuffle(key, 'ignored', 24), original);

    const refreshed = await applyShuffle(key, 'refreshed', 1);
    assert.equal(refreshed[0].id, 'refreshed');
    assert.equal((await applyShuffle(key, 'restored', 24))[0].id, 'restored');
  });

  it(
    'discards a cached shuffle when Redis rejects its replacement',
    { skip: !process.env.REDIS_URI },
    async () => {
      const key = `${runId}:oversized-replacement`;
      await applyShuffle(key, 'original', 24);
      assert.equal((await applyShuffle(key, 'ignored', 24))[0].id, 'original');

      const oversized = 'oversized:' + 'x'.repeat(1024);
      assert.equal((await applyShuffle(key, oversized, 1))[0].id, oversized);
      const afterReplacement = await shuffleCache.get(`v2:${key}`);

      assert.equal((await applyShuffle(key, 'restored', 24))[0].id, 'restored');
      assert.equal(afterReplacement, undefined);
    }
  );

  it('shuffles fresh without caching when persistence is disabled', async () => {
    const key = `${runId}:persistence-disabled`;
    await applyShuffle(key, 'original', 24);

    assert.equal((await applyShuffle(key, 'fresh', 0))[0].id, 'fresh');
    assert.equal((await applyShuffle(key, 'next', 0))[0].id, 'next');
    assert.equal((await applyShuffle(key, 'restored', 24))[0].id, 'restored');
  });

  it('discards a pending shuffle write when persistence is disabled', async () => {
    const key = `${runId}:pending-shuffle`;
    await shuffleCache.set(
      `v2:${key}`,
      { persistShuffleFor: 24, items: [{ id: 'pending', type: 'movie' }] },
      24 * 3600
    );

    assert.equal((await applyShuffle(key, 'fresh', 0))[0].id, 'fresh');
    await shuffleCache.flush();
    assert.equal((await applyShuffle(key, 'restored', 24))[0].id, 'restored');
  });
});
