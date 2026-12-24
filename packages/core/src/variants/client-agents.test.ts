import { test, describe, before, mock } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { Cache } from '../utils/cache.js';
import { recordClientAgent } from './client-agents.js';

describe('client agent tracking', () => {
  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
  });

  test('evicts only the least recently seen entry at the cap', async (t) => {
    const cache = Cache.getInstance<string, unknown>('client_agents');
    t.mock.method(cache, 'get', async () => undefined);
    const set = t.mock.method(cache, 'set', async () => {});
    for (const record of [
      (i: number) => recordClientAgent(`lru-${i}`, 'Stremio/5.0', 'stream'),
      (i: number) => recordClientAgent('one', `Agent/${i}`, 'stream'),
    ]) {
      for (let i = 0; i < 10_000; i++) await record(i);
      await record(0);
      await record(10_000);
      set.mock.resetCalls();
      for (const i of [0, 9999, 10_000]) await record(i);
      assert.equal(set.mock.callCount(), 0);
      await record(1);
      assert.equal(set.mock.callCount(), 1);
    }
  });
});
