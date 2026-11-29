import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Side-effect import that breaks the pre-existing logging/config import
// cycle in this package (see utils/disk-backed-cache.test.ts for the full
// explanation) by evaluating the config chain before the module under test.
import '../../utils/general.js';
import { SegmentCache } from './segment-cache.js';
import type { SegmentData } from '../types.js';

/**
 * Integration test for the issue #1946 fix on the real segment codec: the
 * archive window path re-fetches segments via `fetchSegmentShared`, whose
 * disk hits must not allocate a fresh full-segment buffer per read (the
 * freed-but-allocator-held pages grow RSS at the stream's bitrate).
 */

const tmpRoots: string[] = [];

async function freshCache(): Promise<SegmentCache> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'segcache-test-'));
  tmpRoots.push(dir);
  return new SegmentCache({
    arenaBytes: 1024 * 1024,
    // L1 disabled exactly like the engine's segment cache.
    memBytes: 0,
    diskBytes: 64 * 1024 * 1024,
    diskPath: dir,
    namespace: 'test-segments',
  });
}

after(async () => {
  await Promise.all(
    tmpRoots.map((d) => fs.rm(d, { recursive: true, force: true }))
  );
});

function segment(bytes: number, fill: number): SegmentData {
  const body = Buffer.alloc(bytes, fill);
  return {
    body,
    byteRange: [0, bytes],
    fileSize: bytes,
    totalParts: 1,
    name: 'test.bin',
    size: bytes,
  };
}

describe('SegmentCache pooled disk reads (issue #1946)', () => {
  test('pooled hits copy out of a recycled read buffer, hit after hit', async () => {
    const cache = await freshCache();
    try {
      // set() does not await the constructor's async load(); the first
      // background write could otherwise race the namespace mkdir.
      await cache.whenReady();
      const data = segment(700 * 1024, 0x5a);
      // Persisted through the same write path the engine uses (`skipMem`,
      // because a slot-backed body must not enter the disabled mem tier).
      cache.set('<part@test>', data, { skipMem: true });

      // No explicit flush needed: a pooled read awaits this key's in-flight
      // write before reading, exactly like a real serve-path re-touch.
      const h1 = await cache.getAsyncPooled('<part@test>');
      assert.ok(h1, 'expected a pooled disk hit');
      assert.equal(h1.value.body.length, data.body.length);
      assert.equal(h1.value.body.toString('hex'), data.body.toString('hex'));
      const backing1 = h1.value.body.buffer;
      h1.release();

      const h2 = await cache.getAsyncPooled('<part@test>');
      assert.ok(h2, 'expected a second pooled disk hit');
      assert.equal(h2.value.body.toString('hex'), data.body.toString('hex'));
      assert.equal(
        h2.value.body.buffer,
        backing1,
        'second hit should reuse the released read slot instead of allocating'
      );
      h2.release();
    } finally {
      await cache.close();
    }
  });

  test('metadata survives the pooled round-trip and misses stay misses', async () => {
    const cache = await freshCache();
    try {
      await cache.whenReady();
      const data = segment(4096, 0xa3);
      cache.set('<meta@test>', data, { skipMem: true });

      const hit = await cache.getAsyncPooled('<meta@test>');
      assert.ok(hit);
      assert.deepEqual(hit.value.byteRange, [0, 4096]);
      assert.equal(hit.value.name, 'test.bin');
      assert.equal(hit.value.size, 4096);
      hit.release();

      assert.equal(await cache.getAsyncPooled('<missing@test>'), undefined);
    } finally {
      await cache.close();
    }
  });

  test('cache stats carry the write-queue health fields', async () => {
    const cache = await freshCache();
    try {
      await cache.whenReady();
      cache.set('<stats@test>', segment(2048, 0x11), { skipMem: true });
      // A pooled read of the same key awaits its in-flight write, giving a
      // deterministic drain point without a public flush API.
      const hit = await cache.getAsyncPooled('<stats@test>');
      assert.ok(hit);
      hit.release();

      const stats = cache.stats();
      assert.equal(stats.pendingWrites, 0);
      assert.equal(stats.droppedPersists, 0);
      assert.equal(stats.failedPersists, 0);
      assert.ok(stats.diskCount >= 1);
    } finally {
      await cache.close();
    }
  });
});
