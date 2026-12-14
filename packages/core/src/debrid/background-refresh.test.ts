import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { BackgroundRefresh } from './background-refresh.js';

describe('BackgroundRefresh', () => {
  test('runs one refresh per key at a time', async () => {
    const refresh = new BackgroundRefresh();
    const gate = Promise.withResolvers<void>();
    let calls = 0;
    const fn = () => {
      calls++;
      return gate.promise;
    };
    const first = refresh.run('k', fn);
    assert.equal(refresh.shouldStart('k'), false);
    const second = refresh.run('k', fn);
    gate.resolve();
    await Promise.all([first, second]);
    assert.equal(calls, 1);
    assert.equal(refresh.shouldStart('k'), true);
  });

  test('backs a key off for a minute after a failed refresh', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 0 });
    const refresh = new BackgroundRefresh();
    let calls = 0;
    const failing = async () => {
      calls++;
      throw new Error('provider 503');
    };
    await assert.rejects(refresh.run('k', failing));
    await refresh.run('k', failing);
    assert.equal(calls, 1);
    assert.equal(refresh.shouldStart('other'), true);
    t.mock.timers.tick(60_001);
    assert.equal(refresh.shouldStart('k'), true);
    await refresh.run('k', async () => {});
    assert.equal(refresh.shouldStart('k'), true);
  });
});
