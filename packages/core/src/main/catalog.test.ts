import assert from 'node:assert/strict';
import { before, describe, it, mock } from 'node:test';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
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
  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    mock.restoreAll();
  });

  it('refreshes the cached shuffle when the persistence duration changes', async () => {
    const key = 'duration-change';
    const original = await applyShuffle(key, 'original', 24);
    assert.deepEqual(await applyShuffle(key, 'ignored', 24), original);

    const refreshed = await applyShuffle(key, 'refreshed', 1);
    assert.equal(refreshed[0].id, 'refreshed');
    assert.deepEqual(await applyShuffle(key, 'ignored', 1), refreshed);
    assert.equal((await applyShuffle(key, 'restored', 24))[0].id, 'restored');
  });

  it('shuffles fresh without caching when persistence is disabled', async () => {
    const key = 'persistence-disabled';
    await applyShuffle(key, 'original', 24);

    assert.equal((await applyShuffle(key, 'fresh', 0))[0].id, 'fresh');
    assert.equal((await applyShuffle(key, 'next', 0))[0].id, 'next');
    assert.equal((await applyShuffle(key, 'restored', 24))[0].id, 'restored');
  });
});
