import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the debrid services import each other.
import '../index.js';
import { runPlayChain, type FailoverAttempt } from './failover.js';
import { FAILOVER_LOST, removeDownloadOnAbort } from '../debrid/utils.js';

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
): FailoverAttempt {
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
            outcome === 'pending'
              ? new Error(`${id} aborted`)
              : Object.assign(new Error(`${id} failed`), {
                  code: 'DOWNLOAD_FAILED',
                  body: { id: outcome === 'fails-late' ? id : 'other' },
                })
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
