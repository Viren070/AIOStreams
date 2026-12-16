import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { zstdCompressSync } from 'node:zlib';
import type { RedisClientType } from 'redis';
import '../index.js';
import { config, settingsStore } from '../config/index.js';
import { RedisCacheBackend } from './cache-adapter.js';

Object.assign(settingsStore.current, {
  resources: { cache: { maxValueBytes: 0 } },
});

function redisCache(
  mGet: (keys: string[]) => Promise<(Buffer | null)[]>,
  timeout = 5000
) {
  const client = {
    isOpen: true,
    withTypeMapping: () => ({ mGet }),
    del: async () => 0,
  } as unknown as RedisClientType;
  return new RedisCacheBackend<string, string>(client, 'test:', 100, timeout);
}

describe('Redis cache multi-gets', () => {
  const size = config.bootstrap.redisMgetBatchSize;

  it('reads keys in bounded batches and returns them in request order', async () => {
    const batches: number[] = [];
    const cache = redisCache(async (keys) => {
      batches.push(keys.length);
      return keys.map((key) => {
        if (key.endsWith(':bad')) return Buffer.from('invalid');
        if (key.endsWith(':miss')) return null;
        if (key.endsWith(':compressed')) return zstdCompressSync('"large"');
        return Buffer.from(JSON.stringify(key.split(':').at(-1)));
      });
    });
    const keys = Array.from({ length: size }, (_, i) => String(i));
    assert.deepEqual(await cache.getMany([]), []);
    assert.deepEqual(
      await cache.getMany([...keys, 'bad', 'compressed', 'miss', '0']),
      [...keys, undefined, 'large', undefined, '0']
    );
    assert.equal(batches[0], size);
    assert.ok(batches.every((n) => n <= size));
  });

  it('returns completed hits when a later chunk times out', async () => {
    const late = Promise.withResolvers<Buffer[]>();
    const cache = redisCache(async (keys) => {
      if (keys[0].endsWith(':slow')) return late.promise;
      return keys.map(() => Buffer.from('"hit"'));
    }, 100);
    const results = await cache.getMany([...Array(size).fill('ok'), 'slow']);
    late.resolve([Buffer.from('"late"')]);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(results, [...Array(size).fill('hit'), undefined]);
  });

  it('serves buffered writes locally and fetches only the other keys', async (t) => {
    const batches: string[][] = [];
    const cache = redisCache(async (keys) => {
      batches.push(keys);
      return keys.map(() => Buffer.from('"remote"'));
    });
    const large = 'x'.repeat(5000);
    await cache.set('large', large, 60);
    await cache.set('small', 'local', 60);
    t.after(async () => {
      await cache.delete('small');
      await cache.delete('large');
    });
    assert.equal(await cache.get('large'), large);
    assert.ok((await cache.getTTL('small')) > 55);
    assert.deepEqual(
      await cache.getMany(['small', 'other', 'large', 'small']),
      ['local', 'remote', large, 'local']
    );
    assert.deepEqual(batches, [['aiostreams:test:other']]);
  });
});
