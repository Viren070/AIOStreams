import { test, describe, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { StremThruService } from './stremthru.js';
import { BackgroundRefresh } from './background-refresh.js';
import { DebridDownload } from './base.js';
import { appConfig } from '../utils/index.js';

describe('StremThruService library cache', () => {
  const libraryCache = (StremThruService as any).libraryCache;

  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
  });

  beforeEach(async () => {
    await libraryCache.clear();
    (StremThruService as any).libraryRefresh = new BackgroundRefresh();
  });

  test('serves a stale library during one refresh and keeps it on failure', async () => {
    const svc = new StremThruService({
      serviceName: 'realdebrid',
      stremthru: { baseUrl: 'http://st', store: 'realdebrid', token: 'swr' },
      capabilities: { torrents: true, usenet: true },
    });
    const cacheKey = (svc as any).getLibraryCacheKey('usenet');
    const staleItems: DebridDownload[] = [
      { id: '1', hash: 'nzb1', name: 'Stale NZB', status: 'downloaded' },
    ];
    const { libraryCacheTtl, libraryStaleThreshold } =
      appConfig.builtins.debrid;
    await libraryCache.set(
      cacheKey,
      staleItems,
      libraryCacheTtl - libraryStaleThreshold - 10,
      true
    );

    let apiCalls = 0;
    const api = Promise.withResolvers<void>();
    (svc as any).stremthru.store.listNewz = async () => {
      apiCalls++;
      await api.promise;
      throw new Error('provider 503');
    };

    const results = await Promise.all([svc.listNzbs(), svc.listNzbs()]);
    assert.deepEqual(results, [staleItems, staleItems]);
    assert.deepEqual(await libraryCache.get(cacheKey), staleItems);
    api.resolve();
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(apiCalls, 1);
    assert.deepEqual(await libraryCache.get(cacheKey), staleItems);
  });
});
