import { test } from 'node:test';
import assert from 'node:assert/strict';
import { singleFlight, type KeyValueStore } from './single-flight.js';

function memoryStore(): KeyValueStore<string> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getAsync: async (key) => data.get(key),
    set: (key, value) => void data.set(key, value),
  };
}

test('concurrent fetches of one key run the producer once', async () => {
  const cache = singleFlight(memoryStore());
  let runs = 0;
  const produce = async () => {
    runs++;
    await new Promise((r) => setTimeout(r, 5));
    return 'subs';
  };
  const [a, b] = await Promise.all([
    cache.fetch('k', produce),
    cache.fetch('k', produce),
  ]);
  assert.deepEqual([a, b, runs], ['subs', 'subs', 1]);
});

test('a stored value is returned without running the producer', async () => {
  const store = memoryStore();
  store.data.set('k', 'stored');
  const value = await singleFlight(store).fetch('k', async () => {
    throw new Error('must not run');
  });
  assert.equal(value, 'stored');
});

test('a failed producer is not stored and the next fetch runs again', async () => {
  const store = memoryStore();
  const cache = singleFlight(store);
  await assert.rejects(
    cache.fetch('k', async () => {
      throw new Error('boom');
    }),
    /boom/
  );
  assert.equal(store.data.has('k'), false);
  assert.equal(await cache.fetch('k', async () => 'second'), 'second');
});

test('a lookup that answers late joins the run instead of producing again', async () => {
  // Each lookup resolves only when released, and always as a miss
  const release: (() => void)[] = [];
  const store: KeyValueStore<string> = {
    getAsync: () => new Promise((r) => release.push(() => r(undefined))),
    set: () => undefined,
  };
  const cache = singleFlight(store);
  let runs = 0;
  const produce = async () => `subs ${++runs}`;
  const first = cache.fetch('k', produce);
  const second = cache.fetch('k', produce);
  release[0]!();
  assert.equal(await first, 'subs 1');
  release[1]?.();
  assert.equal(await second, 'subs 1');
  assert.equal(runs, 1);
});

test('concurrent callers of a failing run all reject, and the key is free again', async () => {
  const cache = singleFlight(memoryStore());
  const boom = async () => {
    await new Promise((r) => setTimeout(r, 5));
    throw new Error('boom');
  };
  const results = await Promise.allSettled([
    cache.fetch('k', boom),
    cache.fetch('k', boom),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ['rejected', 'rejected']
  );
  assert.equal(await cache.fetch('k', async () => 'ok'), 'ok');
});
