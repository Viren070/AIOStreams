import { describe, it, before, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { initDb } from '../db/index.js';
import {
  MemoryCacheBackend,
  RedisCacheBackend,
  SQLCacheBackend,
} from './cache-adapter.js';

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
});

describe('MemoryCacheBackend.compareAndSet', () => {
  it('writes only over the expected value', async () => {
    const cache = new MemoryCacheBackend<string, string | null>(100);
    assert.equal(await cache.compareAndSet('k', undefined, null, 60), true);
    assert.equal(await cache.compareAndSet('k', undefined, 'a', 60), false);
    assert.equal(await cache.compareAndSet('k', 'b', 'a', 60), false);
    assert.equal(await cache.compareAndSet('k', null, 'a', 60), true);
    assert.equal(await cache.get('k'), 'a');
  });

  it('treats an expired entry as absent', async () => {
    const cache = new MemoryCacheBackend<string, string>(100);
    await cache.set('k', 'old', 0.001);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(await cache.compareAndSet('k', undefined, 'new', 60), true);
    assert.equal(await cache.get('k'), 'new');
  });
});

describe('SQLCacheBackend.compareAndSet', () => {
  before(async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aiostreams-cache-'));
    await initDb(`sqlite://${path.join(dir, 'cache.db')}`);
  });

  it('writes only over the expected value', async () => {
    const cache = new SQLCacheBackend<string, string[] | null>('cas:', 0);
    assert.equal(await cache.compareAndSet('k', undefined, null, 60), true);
    assert.equal(await cache.compareAndSet('k', undefined, ['a'], 60), false);
    assert.equal(await cache.compareAndSet('k', ['b'], ['a'], 60), false);
    assert.equal(await cache.compareAndSet('k', null, ['a'], 60), true);
    assert.deepEqual(await cache.get('k'), ['a']);
  });

  it('compares against a buffered write', async () => {
    const cache = new SQLCacheBackend<string, string>('cas:', 0);
    await cache.set('buffered', 'link', 60);
    assert.equal(
      await cache.compareAndSet('buffered', undefined, 'other', 60),
      false
    );
    assert.equal(await cache.get('buffered'), 'link');
  });
});

describe('RedisCacheBackend.compareAndSet', () => {
  function fakeClient(reply: number | string | null) {
    const calls: unknown[][] = [];
    const client = {
      isOpen: true,
      withTypeMapping: () => client,
      set: async (...args: unknown[]) => {
        calls.push(['set', ...args]);
        return reply;
      },
      eval: async (
        _script: string,
        options: { keys: string[]; arguments: unknown[] }
      ) => {
        calls.push(['eval', ...options.keys, ...options.arguments]);
        return reply;
      },
    };
    return { client: client as any, calls };
  }

  it('writes an absent key with SET NX and no script', async () => {
    const { client, calls } = fakeClient('OK');
    const cache = new RedisCacheBackend<string, string | null>(client, 'cas:');
    assert.equal(await cache.compareAndSet('k', undefined, null, 60), true);
    const [[command, key, ...args]] = calls;
    assert.equal(command, 'set');
    assert.match(String(key), /cas:k$/);
    assert.deepEqual(args, ['null', { NX: true, EX: 60 }]);
  });

  it('compares against the expected value in one script', async () => {
    const { client, calls } = fakeClient(1);
    const cache = new RedisCacheBackend<string, string | null>(client, 'cas:');
    assert.equal(await cache.compareAndSet('k', null, 'a', 30), true);
    const [[command, key, ...args]] = calls;
    assert.equal(command, 'eval');
    assert.match(String(key), /cas:k$/);
    assert.deepEqual(args, ['null', '"a"', '30']);
  });

  it('reports a refused write', async () => {
    assert.equal(
      await new RedisCacheBackend<string, string>(
        fakeClient(0).client,
        'cas:'
      ).compareAndSet('k', 'a', 'b', 60),
      false
    );
    assert.equal(
      await new RedisCacheBackend<string, string>(
        fakeClient(null).client,
        'cas:'
      ).compareAndSet('k', undefined, 'b', 60),
      false
    );
  });

  it('refuses while a write for the key is still buffered', async () => {
    const { client, calls } = fakeClient('OK');
    client.multi = () => ({
      set: () => undefined,
      exec: async () => {
        throw new Error('flush failed');
      },
    });
    const cache = new RedisCacheBackend<string, string>(client, 'cas:');
    await cache.set('buffered', 'link', 60);
    assert.equal(
      await cache.compareAndSet('buffered', undefined, 'other', 60),
      false
    );
    assert.deepEqual(calls, []);
  });
});
