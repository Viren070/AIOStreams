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
