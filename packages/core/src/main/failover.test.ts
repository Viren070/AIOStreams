import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the debrid services import each other.
import '../index.js';
import { runPlayChain, type FailoverAttempt } from './failover.js';
import {
  FAILOVER_LOST,
  removeDownloadOnAbort,
  watchKeptDownload,
} from '../debrid/utils.js';

/** Wait until `done()` holds, failing after 5 s. */
async function until(done: () => boolean) {
  for (const start = performance.now(); !done();) {
    if (performance.now() - start > 5000) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

const cfg = {
  parallel: 2,
  staggerMs: 0,
  preferredGraceMs: 0,
  maxWaitMs: 1000,
};

function attempt(
  id: string,
  removed: string[],
  outcome:
    | 'win'
    | 'downloading'
    | 'fail'
    | 'timeout'
    | 'pending'
    | 'adding'
    | 'fails-late'
    | 'other-fails-late'
    | 'status-fails-late'
    | 'no-file-late'
): FailoverAttempt {
  const lateError = () => {
    if (outcome === 'status-fails-late')
      return Object.assign(new Error(`${id} failed`), {
        code: 'UNKNOWN',
        body: { id, status: 'failed' },
      });
    if (outcome === 'no-file-late')
      return Object.assign(new Error(`${id} has no file`), {
        code: 'NO_MATCHING_FILE',
        body: { id },
      });
    return Object.assign(new Error(`${id} failed`), {
      code: 'DOWNLOAD_FAILED',
      body: { id: outcome === 'fails-late' ? id : 'other' },
    });
  };
  return {
    label: id,
    resolve: (signal) => {
      if (outcome !== 'adding') {
        removeDownloadOnAbort(signal, { id }, async (removedId) => {
          removed.push(removedId);
        });
      }
      if (outcome === 'win') return Promise.resolve(`https://cdn.test/${id}`);
      if (outcome === 'downloading') return Promise.resolve(undefined);
      if (outcome === 'fail') return Promise.reject(new Error(`${id} failed`));
      if (outcome === 'timeout') {
        const err = Object.assign(new Error(`${id} timed out`), {
          code: 'TIMEOUT',
        });
        return Promise.reject(err);
      }
      return new Promise((_, reject) => {
        signal?.addEventListener('abort', () =>
          reject(
            outcome === 'pending' ? new Error(`${id} aborted`) : lateError()
          )
        );
      });
    },
  };
}

describe('runPlayChain', () => {
  it('removes the downloads of attempts that lose to a winner', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [attempt('slow', removed, 'pending'), attempt('fast', removed, 'win')],
      cfg
    );
    assert.equal(result.url, 'https://cdn.test/fast');
    assert.deepEqual(removed, ['slow']);
  });

  it('reports downloading and keeps the download at the deadline', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [attempt('bad', removed, 'fail'), attempt('slow', removed, 'pending')],
      { ...cfg, maxWaitMs: 20 }
    );
    assert.equal(result.url, undefined);
    assert.equal(result.error, undefined);
    assert.deepEqual(removed, ['bad']);
  });

  it('reports the error when no attempt in flight has added a download', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [attempt('bad', removed, 'fail'), attempt('probe', removed, 'adding')],
      { ...cfg, maxWaitMs: 20 }
    );
    assert.equal(result.error?.message, 'bad failed');
  });

  it('removes a download that fails after the deadline', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [attempt('slow', removed, 'fails-late')],
      { ...cfg, maxWaitMs: 20 }
    );
    assert.equal(result.url, undefined);
    assert.equal(result.error, undefined);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(removed, ['slow']);
  });

  it('removes a download the service reports failed after the deadline', async () => {
    const removed: string[] = [];
    await runPlayChain([attempt('slow', removed, 'status-fails-late')], {
      ...cfg,
      maxWaitMs: 20,
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(removed, ['slow']);
  });

  it('keeps the download when no file matches after the deadline', async () => {
    const removed: string[] = [];
    await runPlayChain([attempt('slow', removed, 'no-file-late')], {
      ...cfg,
      maxWaitMs: 20,
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(removed, []);
  });

  it('keeps the download when another item fails after the deadline', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [attempt('slow', removed, 'other-fails-late')],
      { ...cfg, maxWaitMs: 20 }
    );
    assert.equal(result.url, undefined);
    assert.equal(result.error, undefined);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(removed, []);
  });

  it('reports downloading over an error when no attempt is ready', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [
        attempt('queued', removed, 'downloading'),
        attempt('bad', removed, 'fail'),
      ],
      cfg
    );
    assert.equal(result.url, undefined);
    assert.equal(result.error, undefined);
    assert.deepEqual(removed, ['bad']);
  });

  it('removes the download of an attempt that failed when added', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [attempt('bad', removed, 'fail'), attempt('worse', removed, 'fail')],
      cfg
    );
    assert.ok(result.error);
    assert.deepEqual(removed.sort(), ['bad', 'worse']);
  });

  it('reports downloading and keeps the download of an attempt that timed out', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [attempt('slow', removed, 'timeout'), attempt('bad', removed, 'fail')],
      cfg
    );
    assert.equal(result.url, undefined);
    assert.equal(result.error, undefined);
    assert.deepEqual(removed, ['bad']);
  });
});

describe('runPlayChain with a watched timeout', () => {
  it('stops counting a timed-out attempt once its watch sees it fail', async () => {
    const removed: string[] = [];
    const result = await runPlayChain(
      [
        {
          label: 'timed-out',
          resolve: (signal) => {
            removeDownloadOnAbort(signal, { id: 't' }, async (id) => {
              removed.push(id);
            });
            watchKeptDownload(signal!, async () => 'failed', 1, 60_000);
            return Promise.reject(
              Object.assign(new Error('timed out'), { code: 'TIMEOUT' })
            );
          },
        },
        {
          label: 'slow-fail',
          resolve: async () => {
            await until(() => removed.length > 0);
            throw new Error('slow-fail failed');
          },
        },
      ],
      { ...cfg, maxWaitMs: 60_000 }
    );
    assert.deepEqual(removed, ['t']);
    assert.equal(result.url, undefined);
    assert.ok(result.error);
  });
});

describe('removeDownloadOnAbort', () => {
  it('ignores an abort without the failover reason', () => {
    const removed: string[] = [];
    const controller = new AbortController();
    removeDownloadOnAbort(controller.signal, { id: 1 }, async (id) => {
      removed.push(id);
    });
    controller.abort();
    assert.deepEqual(removed, []);
  });

  it('removes a download added after any abort', () => {
    const removed: string[] = [];
    const controller = new AbortController();
    controller.abort();
    removeDownloadOnAbort(controller.signal, { id: 1 }, async (id) => {
      removed.push(id);
    });
    assert.deepEqual(removed, ['1']);
  });

  it('removes the download on a lost failover race', () => {
    const removed: string[] = [];
    const controller = new AbortController();
    removeDownloadOnAbort(controller.signal, { id: 1 }, async (id) => {
      removed.push(id);
    });
    controller.abort(FAILOVER_LOST);
    assert.deepEqual(removed, ['1']);
  });
});

describe('watchKeptDownload', () => {
  /** Let any check already due run to completion. */
  const settle = async () => {
    for (let i = 0; i < 5; i++)
      await new Promise((resolve) => setTimeout(resolve, 2));
  };

  /** A clock the watcher's cap reads, moved only by the test. */
  function clock() {
    let now = 0;
    const mocked = mock.method(Date, 'now', () => now);
    return {
      set: (ms: number) => {
        now = ms;
      },
      restore: () => mocked.mock.restore(),
    };
  }

  function kept(removed: string[]) {
    const controller = new AbortController();
    removeDownloadOnAbort(controller.signal, { id: 1 }, async (id) => {
      removed.push(id);
    });
    controller.abort();
    return controller.signal;
  }

  it('removes a download that fails after the deadline', async () => {
    const removed: string[] = [];
    const statuses = ['downloading', 'failed'];
    watchKeptDownload(kept(removed), async () => statuses.shift(), 1, 60_000);
    await until(() => removed.length > 0);
    assert.deepEqual(removed, ['1']);
  });

  it('keeps a download that becomes ready and stops checking', async () => {
    const removed: string[] = [];
    let checks = 0;
    watchKeptDownload(
      kept(removed),
      async () => {
        checks++;
        return 'downloaded';
      },
      1,
      60_000
    );
    await until(() => checks > 0);
    await settle();
    assert.deepEqual(removed, []);
    assert.equal(checks, 1);
  });

  it('stops at the cap and keeps the download', async () => {
    const time = clock();
    try {
      const removed: string[] = [];
      let checks = 0;
      watchKeptDownload(
        kept(removed),
        async () => {
          if (++checks === 3) time.set(100);
          return 'downloading';
        },
        1,
        100
      );
      await until(() => checks === 3);
      await settle();
      assert.equal(checks, 3);
      assert.deepEqual(removed, []);
    } finally {
      time.restore();
    }
  });

  it('logs a failed check without its message and keeps checking', async () => {
    const removed: string[] = [];
    const logged: string[] = [];
    let checks = 0;
    watchKeptDownload(
      kept(removed),
      async () => {
        if (checks++ === 0)
          throw Object.assign(new Error('GET /x?token=secret failed'), {
            code: 'UNKNOWN',
          });
        return 'failed';
      },
      1,
      60_000,
      (m) => logged.push(m)
    );
    await until(() => removed.length > 0);
    assert.equal(logged.length, 1);
    assert.ok(!logged[0].includes('secret'));
    assert.deepEqual(removed, ['1']);
  });

  it('does nothing after a lost race', async () => {
    const controller = new AbortController();
    removeDownloadOnAbort(controller.signal, { id: 1 }, async () => {});
    controller.abort(FAILOVER_LOST);
    let checks = 0;
    watchKeptDownload(
      controller.signal,
      async () => {
        checks++;
        return 'failed';
      },
      1,
      60_000
    );
    await settle();
    assert.equal(checks, 0);
  });

  it('ignores a status that comes back after the cap', async () => {
    const time = clock();
    try {
      const removed: string[] = [];
      let checked = false;
      watchKeptDownload(
        kept(removed),
        async () => {
          time.set(100);
          checked = true;
          return 'failed';
        },
        1,
        100
      );
      await until(() => checked);
      await settle();
      assert.deepEqual(removed, []);
    } finally {
      time.restore();
    }
  });

  it('stops checking once the attempt loses the race', async () => {
    const controller = new AbortController();
    removeDownloadOnAbort(controller.signal, { id: 1 }, async () => {});
    let checks = 0;
    watchKeptDownload(
      controller.signal,
      async () => {
        if (++checks === 2) controller.abort(FAILOVER_LOST);
        return 'downloading';
      },
      1,
      60_000
    );
    await until(() => checks === 2);
    await settle();
    assert.equal(checks, 2);
  });
});
