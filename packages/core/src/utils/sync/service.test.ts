import { before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  Cache,
  RegexAccess,
  SettingsRepository,
  settingsStore,
  withSyncRequest,
} from '../../index.js';

const url = 'https://example.com/a';

describe('request-scoped synced lists', () => {
  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    mock.method(RegexAccess, 'initialise', async () => {});
    RegexAccess.setSourceUrls('templates', [url]);
  });

  it('reads a list once per request and releases it after the response', async (t) => {
    const read = t.mock.method(
      Cache.getInstance('regex-patterns'),
      'get',
      async () => ({ items: [{ pattern: 'first' }] })
    );
    const resolve = () => RegexAccess.resolvePatterns([url]);
    await withSyncRequest(async (release) => {
      assert.deepEqual(await resolve(), [{ pattern: 'first' }]);
      assert.deepEqual(await resolve(), [{ pattern: 'first' }]);
      assert.equal(read.mock.callCount(), 1);
      release();
      await resolve();
    });
    assert.equal(read.mock.callCount(), 2);
  });
});
