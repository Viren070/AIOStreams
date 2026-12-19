import { describe, it, before, mock } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the debrid services import each other.
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { Cache, DistributedLock } from '../utils/index.js';
import { DebridFailureCache } from './base.js';
import { TorboxDebridService } from './torbox.js';
import { runPlayChain, type FailoverAttempt } from '../main/failover.js';
import {
  FAILOVER_LOST,
  getNoLinkState,
  markNoLinkFailed,
  removeDownloadOnAbort,
  setNoLink,
} from './utils.js';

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
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(removed, ['7']);

    await assert.rejects(s.resolve(playback, 'Film.mkv', false), {
      code: 'DOWNLOAD_FAILED',
    });
  });

  it('resolves again after a lost race removed the download', async () => {
    const s = new TorboxDebridService({ token: 'test' });
    let adds = 0;
    s.addNzb = async () => ({ id: 8 + adds++, status: 'downloading' });
    s.removeNzb = async () => {};
    const lost = { ...playback, nzb: 'https://indexer.test/getnzb?id=2' };
    const controller = new AbortController();
    assert.equal(
      await s.resolve(lost, 'Film.mkv', false, undefined, controller.signal),
      undefined
    );
    controller.abort(FAILOVER_LOST);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(await s.resolve(lost, 'Film.mkv', false), undefined);
    assert.equal(adds, 2);
  });

  it("skips another account's cached failure after its own download was removed", async () => {
    const s = new TorboxDebridService({ token: 'test' });
    s.addNzb = async () => ({ id: 20, status: 'downloading' });
    s.removeNzb = async () => {};
    const shared = { ...playback, nzb: 'https://indexer.test/getnzb?id=3' };
    const controller = new AbortController();
    await s.resolve(shared, 'Film.mkv', false, undefined, controller.signal);
    controller.abort(FAILOVER_LOST);
    await new Promise((resolve) => setImmediate(resolve));
    const check = mock.method(DebridFailureCache, 'check', async () => {
      throw new Error('another account failed');
    });
    try {
      assert.equal(await s.resolve(shared, 'Film.mkv', false), undefined);
    } finally {
      check.mock.restore();
    }
  });

  it('skips it with Cache and Play on too', async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 1, maxWaitTime: 5 }
    );
    s.addNzb = async () => ({ id: 21, status: 'downloading' });
    s.removeNzb = async () => {};
    (s as any)._fetchNzbList = async () => [{ id: 21, status: 'downloading' }];
    const shared = { ...playback, nzb: 'https://indexer.test/getnzb?id=4' };
    const controller = new AbortController();
    await s.resolve(shared, 'Film.mkv', false, undefined, controller.signal);
    controller.abort(FAILOVER_LOST);
    await new Promise((resolve) => setImmediate(resolve));
    const check = mock.method(DebridFailureCache, 'check', async () => {
      throw new Error('another account failed');
    });
    try {
      await assert.rejects(s.resolve(shared, 'Film.mkv', true), {
        code: 'TIMEOUT',
      });
    } finally {
      check.mock.restore();
    }
  });

  it('reports a library item that fails while polling as failed on retry', async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 1, maxWaitTime: 50 }
    );
    let polls = 0;
    (s as any)._fetchNzbList = async () => [
      { id: 9, hash: 'lib', status: polls++ === 0 ? 'downloading' : 'failed' },
    ];
    const library = {
      type: 'usenet' as const,
      hash: 'lib',
      serviceItemId: '9',
    };
    await assert.rejects(s.resolve(library, 'Show.mkv', true), {
      code: 'DOWNLOAD_FAILED',
    });
    await assert.rejects(s.resolve(library, 'Show.mkv', false), {
      code: 'DOWNLOAD_FAILED',
    });
  });

  it("reports its own failure before another account's cached one", async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 1, maxWaitTime: 50 }
    );
    s.addNzb = async () => ({ id: 22, status: 'downloading' });
    let polls = 0;
    (s as any)._fetchNzbList = async () => [
      { id: 22, status: polls++ === 0 ? 'downloading' : 'failed' },
    ];
    const own = { ...playback, nzb: 'https://indexer.test/getnzb?id=5' };
    await assert.rejects(s.resolve(own, 'Film.mkv', true), {
      code: 'DOWNLOAD_FAILED',
    });
    const check = mock.method(DebridFailureCache, 'check', async () => {
      throw new Error('another account failed');
    });
    try {
      await assert.rejects(s.resolve(own, 'Film.mkv', false), {
        code: 'DOWNLOAD_FAILED',
        message: 'Download failed',
      });
      // With Cache and Play on, the provider is asked again.
      s.addNzb = async () => ({ id: 23, status: 'failed' });
      await assert.rejects(s.resolve(own, 'Film.mkv', true), {
        code: 'DOWNLOAD_FAILED',
        message: 'Usenet download failed',
      });
    } finally {
      check.mock.restore();
    }
  });

  it('does not poll a download it could not register for', async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 1, maxWaitTime: 50 }
    );
    s.addNzb = async () => ({ id: 24, status: 'downloading' });
    (s as any)._fetchNzbList = async () => {
      throw new Error('polled while unregistered');
    };
    const cas = mock.method(
      Cache.prototype,
      'compareAndSet',
      async () => false
    );
    try {
      await assert.rejects(
        s.resolve(
          { ...playback, nzb: 'https://indexer.test/getnzb?id=6' },
          'Film.mkv',
          true
        ),
        { code: 'CONFLICT' }
      );
    } finally {
      cas.mock.restore();
    }
  });

  it("keeps another download's pending entry when a poll fails", async () => {
    const s = new TorboxDebridService(
      { token: 'test' },
      { pollInterval: 20, maxWaitTime: 100 }
    );
    let polls = 0;
    (s as any)._fetchNzbList = async (id: string) => [
      id === '9'
        ? {
            id: 9,
            hash: 'two',
            status: polls++ === 0 ? 'downloading' : 'failed',
          }
        : { id: 10, hash: 'two', status: 'downloading' },
    ];
    const item = (serviceItemId: string) => ({
      type: 'usenet' as const,
      hash: 'two',
      serviceItemId,
    });
    const failing = s.resolve(item('9'), 'Show.mkv', true);
    assert.equal(await s.resolve(item('10'), 'Show.mkv', false), undefined);
    await assert.rejects(failing, { code: 'DOWNLOAD_FAILED' });
    (s as any)._fetchNzbList = async () => {
      throw new Error('pending entry was not reused');
    };
    assert.equal(await s.resolve(item('10'), 'Show.mkv', false), undefined);
  });
});

const cache = Cache.getInstance<string, string | null>(
  'no-link:test',
  undefined,
  'memory'
);

const scope = 'tb:usenet:test';

/** Remove download `id` of `scope` the way a lost failover race of `key` does. */
async function removeLost(
  id: number,
  key: string,
  remove: () => Promise<void> = async () => {}
) {
  const controller = new AbortController();
  removeDownloadOnAbort(controller.signal, { id, key, scope }, remove);
  controller.abort(FAILOVER_LOST);
  await new Promise((resolve) => setTimeout(resolve, 10));
}

describe('setNoLink', () => {
  it('never replaces a stored link', async () => {
    await cache.set('linked', 'https://cdn.test/a', 60, true);
    await setNoLink(cache, 'linked', scope, 1, 0);
    assert.equal(await cache.get('linked'), 'https://cdn.test/a');
  });

  it('waits on the download it was last written for', async () => {
    await setNoLink(cache, 'shared', scope, 1, 0);
    await setNoLink(cache, 'shared', scope, 2, 0);
    await markNoLinkFailed('shared', 1);
    assert.equal((await getNoLinkState('shared')).state, 'pending');
    await markNoLinkFailed('shared', 2);
    assert.equal((await getNoLinkState('shared')).state, 'failed');
  });

  it('writes no pending record when the hold cannot be recorded', async () => {
    await setNoLink(cache, 'unheld', scope, 1, 0);
    await markNoLinkFailed('unheld', 1);
    const cas = mock.method(
      Cache.prototype,
      'compareAndSet',
      async () => false
    );
    try {
      await setNoLink(cache, 'unheld', scope, 2, 0);
    } finally {
      cas.mock.restore();
    }
    assert.equal((await getNoLinkState('unheld')).state, 'failed');
  });

  it('publishes nothing for a download being removed', async () => {
    let during: boolean | undefined;
    await removeLost(5, 'first', async () => {
      during = await setNoLink(cache, 'during', scope, 5, 0);
    });
    assert.equal(during, false);
    assert.equal(await cache.get('during'), undefined);
  });

  it('waits on a new download with the id of a removed one', async () => {
    await removeLost(12, 'first');
    assert.equal(await setNoLink(cache, 'after', scope, 12, 0), true);
    assert.equal((await getNoLinkState('after')).state, 'pending');
  });
});

describe('getNoLinkState', () => {
  it('counts an entry with no pending record as pending', async () => {
    await cache.set('old', null, 60, true);
    assert.equal((await getNoLinkState('old')).state, 'pending');
  });

  it('reports a failure with its code', async () => {
    await setNoLink(cache, 'nofile', scope, 6, 0);
    await markNoLinkFailed('nofile', 6, 'NO_MATCHING_FILE');
    assert.deepEqual(await getNoLinkState('nofile'), {
      state: 'failed',
      code: 'NO_MATCHING_FILE',
      message: 'No matching file found',
    });
  });

  it('never lets a removal hide a failure', async () => {
    await setNoLink(cache, 'gone', scope, 3, 0);
    await removeLost(3, 'gone');
    assert.equal((await getNoLinkState('gone')).state, 'removed');
    await setNoLink(cache, 'bad', scope, 4, 0);
    await markNoLinkFailed('bad', 4);
    await removeLost(4, 'bad');
    assert.equal((await getNoLinkState('bad')).state, 'failed');
  });

  it('is not told about a removal that failed, and can be joined again', async () => {
    await setNoLink(cache, 'kept', scope, 7, 0);
    await removeLost(7, 'kept', async () => {
      throw new Error('provider down');
    });
    assert.equal((await getNoLinkState('kept')).state, 'pending');
    await setNoLink(cache, 'kept-too', scope, 7, 0);
    assert.equal(await cache.get('kept-too'), null);
  });

  it('keeps a lost download another play waits on', async () => {
    await setNoLink(cache, 'waiting', scope, 9, 0);
    const removed: string[] = [];
    await removeLost(9, 'lost', async () => {
      removed.push('9');
    });
    assert.deepEqual(removed, []);
  });

  it('gives no veto to a play that could not register', async () => {
    const cas = mock.method(
      Cache.prototype,
      'compareAndSet',
      async () => false
    );
    try {
      assert.equal(await setNoLink(cache, 'unregistered', scope, 10, 0), false);
    } finally {
      cas.mock.restore();
    }
    const removed: string[] = [];
    await removeLost(10, 'lost', async () => {
      removed.push('10');
    });
    assert.deepEqual(removed, ['10']);
  });

  it('never shortens a longer hold', async () => {
    await setNoLink(cache, 'long', scope, 31, 120_000);
    await setNoLink(cache, 'short', scope, 31, 0);
    const metadata = Cache.getInstance('debrid:no-link');
    assert.ok((await metadata.getTTL(`holders:${scope}:31`)) > 120);
  });

  it('is not told about a removal in another scope', async () => {
    await setNoLink(cache, 'other-account', scope, 8, 0);
    const controller = new AbortController();
    removeDownloadOnAbort(
      controller.signal,
      { id: 8, scope: 'tb:usenet:other' },
      async () => {}
    );
    controller.abort(FAILOVER_LOST);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal((await getNoLinkState('other-account')).state, 'pending');
  });
});

describe('runPlayChain', () => {
  function attempt(
    key: string,
    id: number,
    removed: string[],
    error: { code: string; body?: { id: number } }
  ): FailoverAttempt {
    return {
      label: key,
      resolve: (signal) => {
        removeDownloadOnAbort(signal, { id, key, scope }, async (removedId) => {
          removed.push(removedId);
        });
        const fail = () =>
          Object.assign(new Error(error.code), { code: error.code, ...error });
        if (error.code === 'fail') return Promise.reject(fail());
        return new Promise((_, reject) =>
          signal?.addEventListener('abort', () => reject(fail()))
        );
      },
    };
  }
  const cfg = { parallel: 2, staggerMs: 0, preferredGraceMs: 0, maxWaitMs: 20 };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  it('removes a download with no matching file after the deadline', async () => {
    await setNoLink(cache, 'episode-2', scope, 11, 0);
    const removed: string[] = [];
    const result = await runPlayChain(
      [
        attempt('episode-2', 11, removed, {
          code: 'NO_MATCHING_FILE',
          body: { id: 11 },
        }),
      ],
      cfg
    );
    assert.equal(result.url, undefined);
    await settle();
    assert.deepEqual(removed, ['11']);
  });

  it('keeps it while a play of another key waits on it', async () => {
    await setNoLink(cache, 'episode-1', scope, 12, 0);
    await setNoLink(cache, 'episode-3', scope, 12, 0);
    const removed: string[] = [];
    await runPlayChain(
      [
        attempt('episode-3', 12, removed, {
          code: 'NO_MATCHING_FILE',
          body: { id: 12 },
        }),
      ],
      cfg
    );
    await settle();
    assert.deepEqual(removed, []);
  });

  it('keeps it when the late error is about another item', async () => {
    await setNoLink(cache, 'episode-4', scope, 13, 0);
    const removed: string[] = [];
    await runPlayChain(
      [
        attempt('episode-4', 13, removed, {
          code: 'NO_MATCHING_FILE',
          body: { id: 99 },
        }),
      ],
      cfg
    );
    await settle();
    assert.deepEqual(removed, []);
  });

  it('lets no play start waiting during the removal', async () => {
    await setNoLink(cache, 'episode-5', scope, 14, 0);
    await runPlayChain(
      [
        {
          label: 'episode-5',
          resolve: (signal) => {
            removeDownloadOnAbort(
              signal,
              { id: 14, key: 'episode-5', scope },
              () => setNoLink(cache, 'episode-6', scope, 14, 0)
            );
            return new Promise((_, reject) =>
              signal?.addEventListener('abort', () =>
                reject(
                  Object.assign(new Error('No matching file found'), {
                    code: 'NO_MATCHING_FILE',
                    body: { id: 14 },
                  })
                )
              )
            );
          },
        },
      ],
      cfg
    );
    await settle();
    assert.equal(await cache.get('episode-6'), undefined);
    assert.equal((await getNoLinkState('episode-5')).state, 'removed');
  });

  it("keeps a failed attempt's download while another play waits on it", async () => {
    await setNoLink(cache, 'episode-7', scope, 15, 0);
    await setNoLink(cache, 'episode-8', scope, 15, 0);
    const removed: string[] = [];
    await runPlayChain(
      [attempt('episode-8', 15, removed, { code: 'fail' })],
      cfg
    );
    await settle();
    assert.deepEqual(removed, []);
  });
});
