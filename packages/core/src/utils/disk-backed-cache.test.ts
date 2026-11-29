import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, promises as fs, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Side-effect import that establishes a safe evaluation order for the
// pre-existing logging/config import cycle (logger.ts → ring-buffer.ts →
// config/bootstrap → … → utils/general.ts → logger.ts): entering via
// general.ts lets config (and thus logger.ts) finish evaluating before
// general.ts's module scope calls createLogger. Importing the module under
// test first would enter via logging/logger.ts and hit a TDZ on pino's root.
import './general.js';
import {
  DiskBackedCache,
  type DiskBackedCacheOptions,
} from './disk-backed-cache.js';

/**
 * Regression tests for the issue #1946 fixes: pooled (recycled) disk reads on
 * the hot path, deferred unlinks for evictions that race in-flight writes,
 * write-pool byte bounds, and the write-queue stats that make a saturated
 * queue observable.
 */

/** A value whose `body` aliases the deserialize input, like a segment. */
interface Framed {
  n: number;
  body: Buffer;
}

function framedCodec(dir: string): DiskBackedCacheOptions<Framed> {
  return {
    name: 'test-framed',
    dir,
    // L1 disabled, like the segment cache: every hit exercises the disk tier.
    maxMemBytes: 0,
    maxDiskBytes: 64 * 1024 * 1024,
    serialize: (v) => Buffer.concat([u32(v.n), v.body]),
    deserialize: (buf) => ({ n: buf.readUInt32LE(0), body: buf.subarray(4) }),
    sizeOf: (v) => v.body.length,
    serializeInto: (v, dst) => {
      dst.writeUInt32LE(v.n, 0);
      v.body.copy(dst, 4);
      return 4 + v.body.length;
    },
    serializedSize: (v) => 4 + v.body.length,
  };
}

function u32(n: number): Buffer {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32LE(n, 0);
  return b;
}

const tmpRoots: string[] = [];

async function freshDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dbc-test-'));
  tmpRoots.push(dir);
  return dir;
}

after(async () => {
  await Promise.all(
    tmpRoots.map((d) => fs.rm(d, { recursive: true, force: true }))
  );
});

async function waitUntil(
  cond: () => boolean,
  what: string,
  ms = 2000
): Promise<void> {
  const deadline = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('DiskBackedCache pooled reads (issue #1946)', () => {
  test('a pooled disk read recycles the same buffer across hits instead of allocating per hit', async () => {
    const cache = new DiskBackedCache<Framed>(framedCodec(await freshDir()));
    try {
      // set() does not await the constructor's async load(): the first write
      // could race the namespace mkdir otherwise (review finding).
      await cache.whenReady();
      const body = Buffer.from('x'.repeat(1024));
      cache.set('k', { n: 7, body });
      await cache.flush();

      const h1 = await cache.getAsyncPooled('k');
      assert.ok(h1, 'expected a pooled hit');
      assert.equal(h1.value.n, 7);
      assert.equal(h1.value.body.toString(), body.toString());
      const backing1 = h1.value.body.buffer;
      h1.release();

      const h2 = await cache.getAsyncPooled('k');
      assert.ok(h2, 'expected a second pooled hit');
      assert.equal(h2.value.body.toString(), body.toString());
      // The whole point: the read buffer was recycled, not re-allocated.
      assert.equal(
        h2.value.body.buffer,
        backing1,
        'second hit should reuse the released read slot'
      );
      // Idempotent release must not corrupt the pool.
      h2.release();
      h2.release();

      const h3 = await cache.getAsyncPooled('k');
      assert.ok(h3);
      assert.equal(h3.value.body.toString(), body.toString());
      h3.release();
    } finally {
      await cache.close();
    }
  });

  test('pooled and classic lookups agree, and misses stay misses', async () => {
    const cache = new DiskBackedCache<Framed>(framedCodec(await freshDir()));
    try {
      await cache.whenReady();
      const body = Buffer.from('y'.repeat(64));
      cache.set('present', { n: 1, body });
      await cache.flush();

      const classic = await cache.getAsync('present');
      assert.ok(classic);
      assert.equal(classic.body.toString(), body.toString());

      const pooled = await cache.getAsyncPooled('absent');
      assert.equal(pooled, undefined);
      const stats = cache.stats();
      assert.ok(stats.diskHits >= 1);
      assert.ok(stats.misses >= 1);
    } finally {
      await cache.close();
    }
  });

  test('oversized entries take the owned fallback and still round-trip', async () => {
    const cache = new DiskBackedCache<Framed>(framedCodec(await freshDir()));
    try {
      await cache.whenReady();
      const body = Buffer.alloc(9 * 1024 * 1024, 0xab);
      cache.set('big', { n: 3, body });
      await cache.flush();

      const hit = await cache.getAsyncPooled('big');
      assert.ok(hit);
      assert.equal(hit.value.n, 3);
      assert.equal(hit.value.body.length, body.length);
      hit.release();
    } finally {
      await cache.close();
    }
  });

  test('an eviction racing an in-flight write unlinks only after the write settles', async () => {
    const dir = await freshDir();
    const cache = new DiskBackedCache<Framed>(framedCodec(dir));
    const filesDir = path.join(dir, 'test-framed');
    try {
      await cache.whenReady();
      // set() registers the write synchronously, so the delete below lands
      // while fs.writeFile is still in flight: the unlink must be deferred
      // to the write's completion (previously it raced and orphaned files).
      cache.set('k', { n: 1, body: Buffer.from('z'.repeat(512)) });
      await cache.delete('k');

      // The index entry is gone immediately, but the file removal completes
      // asynchronously once the pending write settles.
      assert.equal(await cache.getAsync('k'), undefined);
      await waitUntil(
        () => existsSync(filesDir) && readdirSync(filesDir).length === 0,
        'evicted file to be unlinked after the pending write settles'
      );
    } finally {
      await cache.close();
    }
  });

  test('stats expose write-queue health', async () => {
    const cache = new DiskBackedCache<Framed>(framedCodec(await freshDir()));
    try {
      await cache.whenReady();
      cache.set('k', { n: 1, body: Buffer.from('q'.repeat(256)) });
      await cache.flush();

      const stats = cache.stats();
      assert.equal(stats.pendingWrites, 0);
      assert.equal(stats.droppedPersists, 0);
      assert.equal(stats.failedPersists, 0);
    } finally {
      await cache.close();
    }
  });

  test('a recency refresh preserves the indexed weight (review finding: touchDisk)', async () => {
    const cache = new DiskBackedCache<Framed>(framedCodec(await freshDir()));
    try {
      await cache.whenReady();
      const body = Buffer.from('w'.repeat(2048)); // indexed at 2048…
      cache.set('k', { n: 1, body });
      await cache.flush();

      const before = cache.stats().diskBytes;
      // …while the serialized file is 4 + 12 + 2048 bytes. Hits must not
      // replace the indexed weight with the file length, or deletes subtract
      // more than set() added and diskBytes drifts low.
      const hit = await cache.getAsync('k');
      assert.ok(hit);
      const pooledHit = await cache.getAsyncPooled('k');
      assert.ok(pooledHit);
      pooledHit.release();
      assert.equal(cache.stats().diskBytes, before);

      await cache.delete('k');
      assert.equal(cache.stats().diskBytes, 0);
    } finally {
      await cache.close();
    }
  });

  test('an evict → re-persist → re-evict interleaving does not orphan the file (review finding: deferred deletes)', async () => {
    const dir = await freshDir();
    const cache = new DiskBackedCache<Framed>(framedCodec(dir));
    const filesDir = path.join(dir, 'test-framed');
    try {
      await cache.whenReady();
      const body = Buffer.from('v'.repeat(512));
      // W1 in flight…
      cache.set('k', { n: 1, body });
      // …evicted while in flight (marker queued, unlink deferred)…
      await cache.delete('k');
      // …re-persisted (re-indexes the entry, W2 replaces W1 in flight)…
      cache.set('k', { n: 2, body });
      // …and evicted again before either write settles. The marker must
      // survive W1's completion (which sees W2 still in flight) so W2's
      // completion performs the unlink; consuming it at W1 would orphan the
      // file until a restart.
      await cache.delete('k');

      assert.equal(await cache.getAsync('k'), undefined);
      await waitUntil(
        () => existsSync(filesDir) && readdirSync(filesDir).length === 0,
        're-evicted file to be unlinked after the last write settles'
      );
    } finally {
      await cache.close();
    }
  });
});
