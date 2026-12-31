import { describe, it, before, mock } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the debrid services import each other.
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { Cache, DistributedLock } from '../utils/index.js';
import { DebridFailureCache } from './base.js';
import { TorboxDebridService } from './torbox.js';
import { FAILOVER_LOST } from './utils.js';

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
  mock.method(DebridFailureCache, 'check', async () => {});
  mock.method(DebridFailureCache, 'mark', async () => {});
  (TorboxDebridService as any).playbackLinkCache = Cache.getInstance(
    'tb:link:test',
    undefined,
    'memory'
  );
  mock.method(
    DistributedLock.getInstance(),
    'withLock',
    async (_key: string, fn: () => Promise<unknown>) => ({
      result: await fn(),
      cached: false,
    })
  );
});

const playback = {
  type: 'usenet' as const,
  hash: 'abc',
  nzb: 'https://indexer.test/getnzb?id=1',
};

/** Wait until `done()` holds, failing after 5 s. */
async function until(done: () => boolean) {
  for (const start = performance.now(); !done();) {
    if (performance.now() - start > 5000) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

describe('TorboxDebridService', () => {
  it('fails an NZB that is already failed when added', async () => {
    const s = new TorboxDebridService({ token: 'test' });
    s.addNzb = async () => ({ id: 7, status: 'failed' });
    const removed: string[] = [];
    s.removeNzb = async (id) => {
      removed.push(id);
    };
    const controller = new AbortController();
    await assert.rejects(
      s.resolve(playback, 'Film.mkv', false, undefined, controller.signal),
      { code: 'DOWNLOAD_FAILED', body: { id: 7 } }
    );
    controller.abort(FAILOVER_LOST);
    assert.deepEqual(removed, ['7']);

    // No "still downloading" entry is cached, so a retry sees the failure.
    await assert.rejects(
      s.resolve(
        playback,
        'Film.mkv',
        false,
        undefined,
        new AbortController().signal
      ),
      { code: 'DOWNLOAD_FAILED' }
    );
  });

  it('stops waiting between polls as soon as the abort comes', async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 60_000, maxWaitTime: 600_000 }
    );
    const controller = new AbortController();
    s.addNzb = async () => {
      setImmediate(() => controller.abort());
      return { id: 11, status: 'downloading' };
    };
    (s as any)._fetchNzbList = async () => [{ id: 11, status: 'downloading' }];
    const started = Date.now();
    await assert.rejects(
      s.resolve(
        { ...playback, nzb: 'https://indexer.test/getnzb?id=5' },
        'Film.mkv',
        true,
        undefined,
        controller.signal
      ),
      { statusCode: 499 }
    );
    assert.ok(Date.now() - started < 30_000);
  });

  it('answers a failed NZB as before outside failover', async () => {
    const s = new TorboxDebridService({ token: 'test' });
    s.addNzb = async () => ({ id: 9, status: 'failed' });
    assert.equal(
      await s.resolve(
        { ...playback, nzb: 'https://indexer.test/getnzb?id=3' },
        'Film.mkv',
        false
      ),
      undefined
    );
  });

  it('returns at a plain abort and keeps watching the NZB outside the resolve', async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 1, maxWaitTime: 600_000 }
    );
    s.addNzb = async () => ({ id: 10, status: 'downloading' });
    const removed: string[] = [];
    s.removeNzb = async (id) => {
      removed.push(id);
    };
    const controller = new AbortController();
    let status = 'downloading';
    let checks = 0;
    (s as any)._fetchNzbList = async () => {
      if (++checks === 2) controller.abort();
      return [{ id: 10, status }];
    };
    const watched = { ...playback, nzb: 'https://indexer.test/getnzb?id=4' };
    const started = Date.now();
    await assert.rejects(
      s.resolve(watched, 'Film.mkv', true, undefined, controller.signal),
      { statusCode: 499 }
    );
    assert.ok(Date.now() - started < 30_000);

    // A repeat play right after the deadline is answered at once.
    const repeat = Date.now();
    assert.equal(await s.resolve(watched, 'Film.mkv', false), undefined);
    assert.ok(Date.now() - repeat < 30_000);

    const atAbort = checks;
    await until(() => checks > atAbort);
    status = 'failed';
    await until(() => removed.length > 0);
    assert.deepEqual(removed, ['10']);
  });

  it('stops a poll whose status call is still pending at the abort', async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 1, maxWaitTime: 600_000 }
    );
    s.addNzb = async () => ({ id: 12, status: 'downloading' });
    const controller = new AbortController();
    (s as any)._fetchNzbList = () => {
      setImmediate(() => controller.abort());
      return new Promise((_, reject) =>
        setTimeout(() => reject(new Error('late')), 60_000).unref()
      );
    };
    const started = Date.now();
    await assert.rejects(
      s.resolve(
        { ...playback, nzb: 'https://indexer.test/getnzb?id=6' },
        'Film.mkv',
        true,
        undefined,
        controller.signal
      ),
      { statusCode: 499 }
    );
    assert.ok(Date.now() - started < 30_000);
  });

  it('keeps watching an NZB whose own poll budget ran out', async () => {
    // The watcher's cap reads this clock, so no delay here can reach it.
    const clock = mock.method(Date, 'now', () => 0);
    try {
      const s = new TorboxDebridService(
        { token: 'test' },
        { pollInterval: 1, maxWaitTime: 5 }
      );
      s.addNzb = async () => ({ id: 13, status: 'downloading' });
      const removed: string[] = [];
      s.removeNzb = async (id) => {
        removed.push(id);
      };
      let status = 'downloading';
      (s as any)._fetchNzbList = async () => [{ id: 13, status }];
      await assert.rejects(
        s.resolve(
          { ...playback, nzb: 'https://indexer.test/getnzb?id=7' },
          'Film.mkv',
          true,
          undefined,
          new AbortController().signal
        ),
        { code: 'TIMEOUT' }
      );
      status = 'failed';
      await until(() => removed.length > 0);
      assert.deepEqual(removed, ['13']);
    } finally {
      clock.mock.restore();
    }
  });

  it('keeps a downloading NZB on a plain abort', async () => {
    const s = new TorboxDebridService({ token: 'test' });
    s.addNzb = async () => ({ id: 8, status: 'downloading' });
    const removed: string[] = [];
    s.removeNzb = async (id) => {
      removed.push(id);
    };
    const controller = new AbortController();
    assert.equal(
      await s.resolve(
        { ...playback, nzb: 'https://indexer.test/getnzb?id=2' },
        'Film.mkv',
        false,
        undefined,
        controller.signal
      ),
      undefined
    );
    controller.abort();
    assert.deepEqual(removed, []);
  });
});
