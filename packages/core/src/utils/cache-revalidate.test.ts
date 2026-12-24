import { afterEach, beforeEach, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { Cache } from './cache.js';

const STALE_TTL = 60;
beforeEach(() =>
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01') })
);
afterEach(() => mock.timers.reset());

it('reads the expiry of a fresh entry once and refreshes it when stale', async (t) => {
  const cache = Cache.getInstance<string, string>(
    'revalidate-test',
    10,
    'memory'
  );
  const ttl = t.mock.method(cache, 'getTTL');
  const load = async () => {
    await cache.set('key', 'loaded', STALE_TTL * 2);
    return 'loaded';
  };
  const refresh = t.mock.fn(() => cache.set('key', 'refreshed', STALE_TTL * 2));
  const read = () => cache.getOrRevalidate('key', load, refresh, STALE_TTL);

  assert.equal(await read(), 'loaded');
  for (let i = 0; i < 3; i++) assert.equal(await read(), 'loaded');
  assert.equal(ttl.mock.callCount(), 2);
  assert.equal(refresh.mock.callCount(), 0);

  mock.timers.tick((STALE_TTL + 1) * 1000);
  assert.equal(await read(), 'loaded');
  assert.equal(refresh.mock.callCount(), 1);
  assert.equal(await read(), 'refreshed');
  assert.equal(refresh.mock.callCount(), 1);

  await cache.delete('key');
  assert.equal(await read(), 'loaded');
});

it('reads the expiry again after an entry is replaced', async (t) => {
  const cache = Cache.getInstance<string, string>(
    'revalidate-replaced',
    10,
    'memory'
  );
  await cache.set('key', 'old', 3600 + STALE_TTL);
  const refresh = t.mock.fn(async () => undefined);
  const read = () =>
    cache.getOrRevalidate('key', async () => 'loaded', refresh, STALE_TTL);
  assert.equal(await read(), 'old');
  await cache.set('key', 'new', 10 + STALE_TTL);
  mock.timers.tick(11_000);
  assert.equal(await read(), 'new');
  assert.equal(refresh.mock.callCount(), 1);
});

it('does not remember the expiry of an entry replaced during the read', async (t) => {
  const cache = Cache.getInstance<string, string>(
    'revalidate-overlap',
    10,
    'memory'
  );
  await cache.set('key', 'old', 3600 + STALE_TTL);
  const refresh = t.mock.fn(async () => undefined);
  const read = () =>
    cache.getOrRevalidate('key', async () => 'loaded', refresh, STALE_TTL);
  await Promise.all([read(), cache.set('key', 'new', 10 + STALE_TTL)]);
  mock.timers.tick(11_000);
  assert.equal(await read(), 'new');
  assert.equal(refresh.mock.callCount(), 1);
});
