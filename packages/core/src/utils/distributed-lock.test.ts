import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  DistributedLock,
  registerLockErrorClass,
  resolveErrorCtor,
  flattenError,
  stringifyLockResult,
  parseLockResult,
} from './distributed-lock.js';

class TestDebridError extends Error {
  code: string;
  type: string;
  statusCode: number;
  constructor(message: string, code: string, statusCode: number) {
    super(message);
    this.code = code;
    this.type = 'api_error';
    this.statusCode = statusCode;
  }
}
registerLockErrorClass(TestDebridError);

class UnregisteredError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
    this.name = 'UnregisteredError';
  }
}

describe('distributed-lock error serialization', () => {
  test('a registered class survives a value-shaped round-trip with prototype, message, and fields intact', () => {
    const err = new TestDebridError(
      'ACTIVE_LIMIT: too many downloads',
      'STORE_LIMIT_EXCEEDED',
      500
    );
    const wire = stringifyLockResult({
      value: { error: err, failedOver: true },
    });
    const revived = parseLockResult<{
      value: { error: Error; failedOver: boolean };
    }>(wire);

    assert.ok(revived.value.error instanceof TestDebridError);
    assert.equal(
      revived.value.error.message,
      'ACTIVE_LIMIT: too many downloads'
    );
    assert.equal(
      (revived.value.error as TestDebridError).code,
      'STORE_LIMIT_EXCEEDED'
    );
    assert.equal((revived.value.error as TestDebridError).statusCode, 500);
    assert.equal(revived.value.failedOver, true);
  });

  test('a registered class survives a thrown-error round-trip too', () => {
    const err = new TestDebridError('rate limited', 'TOO_MANY_REQUESTS', 429);
    const wire = stringifyLockResult({ error: err });
    const revived = parseLockResult<{ error: Error }>(wire);

    assert.ok(revived.error instanceof TestDebridError);
    assert.equal(revived.error.message, 'rate limited');
    assert.equal((revived.error as TestDebridError).code, 'TOO_MANY_REQUESTS');
  });

  test('an unregistered class loses its exact prototype but keeps its data', () => {
    const err = new UnregisteredError('boom', 'X1');
    const wire = stringifyLockResult({ error: err });
    const revived = parseLockResult<{ error: Error }>(wire);

    assert.equal(revived.error instanceof UnregisteredError, false);
    assert.ok(revived.error instanceof Error);
    assert.equal(revived.error.message, 'boom');
    assert.equal((revived.error as any).code, 'X1');
  });

  test('native Error subclasses resolve via globalThis with zero registration', () => {
    const err = new TypeError('bad argument');
    const wire = stringifyLockResult({ error: err });
    const revived = parseLockResult<{ error: Error }>(wire);

    assert.ok(revived.error instanceof TypeError);
    assert.equal(revived.error.message, 'bad argument');
  });

  test('a native class with a getter-only `name` (e.g. DOMException) round-trips without throwing', () => {
    const err = new DOMException('The operation was aborted', 'TimeoutError');
    const wire = stringifyLockResult({ error: err });
    const revived = parseLockResult<{ error: Error }>(wire);

    assert.ok(revived.error instanceof DOMException);
    assert.equal(revived.error.name, 'TimeoutError');
    assert.equal(revived.error.message, 'The operation was aborted');
  });

  test('resolveErrorCtor resolves registered, native, and unresolvable names', () => {
    assert.equal(resolveErrorCtor('TestDebridError'), TestDebridError);
    assert.equal(resolveErrorCtor('TypeError'), TypeError);
    assert.equal(resolveErrorCtor('SomeClassThatDoesNotExist'), undefined);
    assert.equal(resolveErrorCtor(undefined), undefined);
    // a global non-Error function must never be mistaken for one
    assert.equal(resolveErrorCtor('Array'), undefined);
  });

  test('a circular `cause` is dropped, never reaching the wire, and the rest of the error still round-trips', () => {
    const circular: any = {};
    circular.self = circular;
    const err = new TestDebridError('with circular cause', 'UNKNOWN', 500);
    (err as any).cause = circular;

    const flat = flattenError(err);
    assert.equal('cause' in flat, false);

    const wire = stringifyLockResult({ error: err });
    const revived = parseLockResult<{ error: Error }>(wire);
    assert.ok(revived.error instanceof TestDebridError);
    assert.equal(revived.error.message, 'with circular cause');
    assert.equal((revived.error as any).cause, undefined);
  });

  test('an error field named like a protocol key cannot clobber it', () => {
    const err = new TestDebridError('collision', 'UNKNOWN', 500);
    (err as any).__lockError = false;
    (err as any).className = 'not-the-real-class-name';

    const wire = stringifyLockResult({ error: err });
    const revived = parseLockResult<{ error: Error }>(wire);
    assert.ok(revived.error instanceof TestDebridError);
    assert.equal(revived.error.message, 'collision');
  });

  test('a circular field elsewhere (e.g. body) falls back to a minimal error instead of throwing', () => {
    const circular: any = {};
    circular.self = circular;
    const err = new TestDebridError('with circular body', 'UNKNOWN', 500);
    (err as any).body = circular;

    const wire = stringifyLockResult({ error: err });
    assert.doesNotThrow(() => JSON.parse(wire));

    const revived = parseLockResult<{ error: Error }>(wire);
    assert.ok(revived.error instanceof Error);
    assert.equal(revived.error.message, 'Unserializable lock result');
  });

  test('plain, error-free values round-trip unchanged', () => {
    const value = {
      url: 'https://example.com/stream',
      failedOver: false,
      label: 'A',
    };
    const wire = stringifyLockResult({ value });
    const revived = parseLockResult<{ value: typeof value }>(wire);
    assert.deepEqual(revived.value, value);
  });
});

function fakeRedisCluster() {
  const kv = new Map<string, { value: string; ex?: number }>();
  const channels = new Map<string, Set<(msg: string) => void>>();
  const subscribers = (channel: string) =>
    channels.get(channel) ?? channels.set(channel, new Set()).get(channel)!;
  const cluster = {
    kv,
    gets: [] as string[],
    released: [] as number[],
    published: [] as string[],
    subscribes: 0,
    beforeGet: undefined as ((key: string) => Promise<void>) | undefined,
    replica: () =>
      Object.assign(new (DistributedLock as any)(), {
        redis,
        subRedis,
        initialised: true,
      }) as DistributedLock,
  };
  const redis = {
    async set(
      key: string,
      value: string,
      opts?: { NX?: boolean; EX?: number }
    ) {
      if (opts?.NX && kv.has(key)) return null;
      kv.set(key, { value, ex: opts?.EX });
      return 'OK';
    },
    async get(key: string) {
      cluster.gets.push(key);
      await cluster.beforeGet?.(key);
      return kv.get(key)?.value ?? null;
    },
    async eval(_: string, opts: { keys: string[]; arguments: string[] }) {
      const [key] = opts.keys;
      const deleted = kv.get(key)?.value === opts.arguments[0] ? 1 : 0;
      if (deleted) kv.delete(key);
      cluster.released.push(deleted);
      return deleted;
    },
    pubSubNumSub: async (channel: string) => ({
      [channel]: subscribers(channel).size,
    }),
    async publish(channel: string, message: string) {
      cluster.published.push(message);
      const listeners = [...subscribers(channel)];
      for (const listener of listeners) listener(message);
      return listeners.length;
    },
  };
  const subRedis = {
    async subscribe(channel: string, listener: (msg: string) => void) {
      cluster.subscribes++;
      subscribers(channel).add(listener);
    },
    async unsubscribe(channel: string, listener: (msg: string) => void) {
      subscribers(channel).delete(listener);
    },
  };
  return cluster;
}

/** A task that returns `value` once `open` is called. */
function gated<T>(value: T) {
  const gate = Promise.withResolvers<void>();
  return {
    open: () => gate.resolve(),
    task: async () => {
      await gate.promise;
      return value;
    },
  };
}

describe('DistributedLock Redis backend', () => {
  test('release does not delete a lock taken over by another owner', async () => {
    const cluster = fakeRedisCluster();
    const res = await cluster.replica().withLock(
      'owner-key',
      async () => {
        // Another replica takes over after TTL expiry.
        for (const k of cluster.kv.keys()) {
          cluster.kv.set(k, { value: 'other-owner' });
        }
        return 'done';
      },
      { type: 'redis' }
    );
    assert.deepEqual(res, { result: 'done', cached: false });
    assert.deepEqual(cluster.released, [0]);
    assert.deepEqual(
      [...cluster.kv.values()].map((v) => v.value),
      ['other-owner']
    );
  });

  test('a waiter that receives the result does not also run fn', async () => {
    const cluster = fakeRedisCluster();
    const a = gated('A');
    const holder = cluster.replica().withLock('race-key', a.task, {
      type: 'redis',
    });

    // Hold the waiter's double-check GET until the holder has published.
    const getHit = Promise.withResolvers<void>();
    const unblockGet = Promise.withResolvers<void>();
    cluster.beforeGet = async (k) => {
      if (!k.endsWith('race-key')) return;
      getHit.resolve();
      await unblockGet.promise;
    };
    let waiterRuns = 0;
    const waiter = cluster.replica().withLock(
      'race-key',
      async () => {
        waiterRuns++;
        return 'B';
      },
      { type: 'redis' }
    );

    await getHit.promise;
    a.open();
    await holder;
    unblockGet.resolve();
    assert.deepEqual(await waiter, { result: 'A', cached: true });
    await new Promise((r) => setImmediate(r));
    assert.equal(waiterRuns, 0);
  });

  test('waiters share one subscription and read a large result once', async () => {
    const cluster = fakeRedisCluster();
    const payload = { blob: 'z'.repeat(5 * 1024) };
    const a = gated(payload);
    const holder = cluster.replica().withLock('large-key', a.task, {
      type: 'redis',
    });
    const replicaB = cluster.replica();
    const waiters = Array.from({ length: 3 }, () =>
      replicaB.withLock<typeof payload>(
        'large-key',
        async () => {
          throw new Error('waiter should not run fn');
        },
        { type: 'redis' }
      )
    );

    await new Promise((r) => setTimeout(r, 15));
    a.open();
    const [resA, ...resB] = await Promise.all([holder, ...waiters]);
    assert.deepEqual(resA, { result: payload, cached: false });
    for (const r of resB)
      assert.deepEqual(r, { result: payload, cached: true });
    resB[0].result.blob = 'changed';
    assert.equal(resB[1].result.blob, payload.blob);

    assert.equal(cluster.subscribes, 1);
    assert.equal(cluster.published.length, 1);
    const message = cluster.published[0];
    assert.ok(message.length < 512);
    const resultKey = JSON.parse(message).__lockResultKey;
    assert.equal(cluster.kv.get(resultKey)?.ex, 10);
    assert.equal(cluster.gets.filter((k) => k === resultKey).length, 1);

    // Older replicas read the pointer as a lock timeout.
    const legacy = parseLockResult<{ error?: Error; value?: unknown }>(message);
    assert.ok(legacy.error instanceof Error);
    assert.match(legacy.error.message, /Timed out waiting for redis lock/);
    assert.equal(legacy.value, undefined);
  });

  test('a waiter that cannot read a large result runs fn itself', async () => {
    const cluster = fakeRedisCluster();
    const a = gated({ blob: 'z'.repeat(5 * 1024) });
    const holder = cluster.replica().withLock('lost-key', a.task, {
      type: 'redis',
    });
    const waiter = cluster
      .replica()
      .withLock('lost-key', async () => ({ blob: 'own' }), { type: 'redis' });
    await new Promise((r) => setTimeout(r, 15));
    cluster.beforeGet = async (key) => {
      if (key.includes(':result:')) throw new Error('redis timeout');
    };
    a.open();
    await holder;
    assert.deepEqual(await waiter, { result: { blob: 'own' }, cached: false });
  });

  test('a waiter that timed out during a failed read does not run fn', async () => {
    const cluster = fakeRedisCluster();
    const a = gated({ blob: 'z'.repeat(5 * 1024) });
    const holder = cluster.replica().withLock('late-key', a.task, {
      type: 'redis',
    });
    let runs = 0;
    const waiter = cluster.replica().withLock(
      'late-key',
      async () => {
        runs++;
        return { blob: 'own' };
      },
      { type: 'redis', timeout: 50 }
    );
    await new Promise((r) => setTimeout(r, 15));
    const failRead = Promise.withResolvers<void>();
    cluster.beforeGet = async (key) => {
      if (key.includes(':result:')) await failRead.promise;
    };
    a.open();
    await holder;
    await assert.rejects(waiter, /Timed out/);
    failRead.reject(new Error('redis timeout'));
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(runs, 0);
  });

  test('a caller after the lease expires runs instead of joining a hung run', async () => {
    const cluster = fakeRedisCluster();
    const lock = cluster.replica();
    const hung = gated('A');
    const first = lock.withLock('lease-key', hung.task, {
      type: 'redis',
      ttl: 20,
    });

    await new Promise((r) => setTimeout(r, 30));
    cluster.kv.clear();
    const second = await lock.withLock('lease-key', async () => 'B', {
      type: 'redis',
      ttl: 20,
    });
    assert.deepEqual(second, { result: 'B', cached: false });

    hung.open();
    assert.deepEqual(await first, { result: 'A', cached: false });
  });

  test('a joiner is rejected when the shared result cannot be cloned', async () => {
    const cluster = fakeRedisCluster();
    const lock = cluster.replica();
    let deep: Record<string, unknown> = {};
    for (let i = 0; i < 20_000; i++) deep = { next: deep };
    const run = gated(deep);
    const holder = lock.withLock('clone-key', run.task, { type: 'redis' });
    const joiner = lock.withLock('clone-key', run.task, {
      type: 'redis',
      timeout: 1000,
    });

    run.open();
    await holder;
    await assert.rejects(joiner, RangeError);
  });
});

describe('DistributedLock memory backend', () => {
  test('delayed cleanup does not delete a newer lock holder', async (t) => {
    const lock = new (DistributedLock as any)() as DistributedLock;
    (lock as any).initialised = true;
    const cleanups: Array<() => void> = [];
    const realSetTimeout = globalThis.setTimeout;
    t.mock.method(globalThis, 'setTimeout', (fn: () => void, ms: number) => {
      if (ms !== 2000) return realSetTimeout(fn, ms);
      cleanups.push(fn);
      return { unref() {} };
    });

    const first = gated('first');
    const p1 = lock.withLock('mem-overlap', first.task, {
      type: 'memory',
      ttl: 10,
    });
    await new Promise((r) => realSetTimeout(r, 25));
    const second = gated('second');
    const p2 = lock.withLock('mem-overlap', second.task, {
      type: 'memory',
      ttl: 60_000,
    });
    first.open();
    assert.deepEqual(await p1, { result: 'first', cached: false });
    assert.equal(cleanups.length, 1);
    // Holder 1's cleanup fires while holder 2 still runs.
    cleanups[0]();

    let thirdRan = false;
    const p3 = lock.withLock(
      'mem-overlap',
      async () => {
        thirdRan = true;
        return 'third';
      },
      { type: 'memory', timeout: 1000 }
    );
    second.open();
    assert.deepEqual(await Promise.all([p2, p3]), [
      { result: 'second', cached: false },
      { result: 'second', cached: true },
    ]);
    assert.equal(thirdRan, false);
  });
});
