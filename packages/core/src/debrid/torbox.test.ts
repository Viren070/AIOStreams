import { test, before, mock } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { TorboxDebridService } from './torbox.js';
import { getSimpleTextHash } from '../utils/index.js';

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
});

test('checkNzbs reads the cache in one call and tolerates failed cache writes', async (t) => {
  const cache = (TorboxDebridService as any).instantAvailabilityCache;
  await cache.clear();
  const svc = new TorboxDebridService({ token: 'tb-batch' });
  const nzbs = Array.from({ length: 220 }, (_, i) => ({ hash: `nzb-${i}` }));
  for (const { hash } of nzbs.slice(0, 20)) {
    await cache.set(
      getSimpleTextHash(hash),
      { id: -1, hash, status: 'cached', size: 100 },
      60
    );
  }
  const get = t.mock.method(cache, 'get');
  const getMany = t.mock.method(cache, 'getMany');
  t.mock.method(cache, 'set', async () => {
    throw new Error('simulated cache write failure');
  });
  let apiHashes: string[] = [];
  (svc as any).torboxApi.usenet.getUsenetCachedAvailability = async (
    _: string,
    { hashes }: { hashes: string[] }
  ) => {
    apiHashes = hashes;
    const data = hashes
      .slice(0, 2)
      .map((hash) => ({ hash, size: 500, files: [] }));
    return { data: { success: true, data }, metadata: { status: 200 } };
  };
  let unhandled: unknown = null;
  const onUnhandled = (reason: unknown) => (unhandled = reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  const res = await svc.checkNzbs(nzbs);
  // Let the rejected fire-and-forget writes settle.
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(get.mock.callCount(), 0);
  assert.deepEqual(
    getMany.mock.calls.map(
      (c: { arguments: unknown[] }) => (c.arguments[0] as string[]).length
    ),
    [220]
  );
  assert.equal(apiHashes.length, 200);
  assert.equal(res.length, 22);
  assert.equal(unhandled, null);
});
