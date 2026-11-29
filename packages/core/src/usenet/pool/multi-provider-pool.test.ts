// Side-effect import that breaks the pre-existing logging/config import
// cycle in this package (see utils/disk-backed-cache.test.ts for the full
// explanation) by evaluating the config chain before the module under test.
import '../../utils/general.js';
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MultiProviderPool } from './multi-provider-pool.js';
import { SegmentCache } from './segment-cache.js';
import { StatsAccumulator } from '../stats/accumulator.js';
import {
  CommandPriority,
  DEFAULT_ENGINE_OPTIONS,
  type NzbSegmentRef,
  type SegmentData,
} from '../types.js';

/**
 * Regression test for the issue #1946 direct-path churn: replaying a release
 * whose segments are already in the disk cache serves every segment through
 * `fetchSegmentInto`'s disk hit, which must copy the body into the caller's
 * slot from a pooled read instead of allocating a fresh full-segment buffer
 * per hit.
 *
 * The disk-hit path never touches the network, so the pool is constructed
 * with zero providers.
 */

const tmpRoots: string[] = [];

async function freshPool(): Promise<{
  pool: MultiProviderPool;
  cache: SegmentCache;
}> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mpp-test-'));
  tmpRoots.push(dir);
  const cache = new SegmentCache({
    arenaBytes: 1024 * 1024,
    memBytes: 0,
    diskBytes: 64 * 1024 * 1024,
    diskPath: dir,
    namespace: 'pool-test',
  });
  const pool = new MultiProviderPool(
    [],
    DEFAULT_ENGINE_OPTIONS,
    cache,
    new StatsAccumulator()
  );
  return { pool, cache };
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

describe('MultiProviderPool direct-path disk hits (issue #1946)', () => {
  test('a disk hit copies into the caller slot, lazily, hit after hit', async () => {
    const { pool, cache } = await freshPool();
    try {
      await cache.whenReady();
      const ref: NzbSegmentRef = {
        messageId: '<serve@test>',
        number: 1,
        bytes: 716800,
      };
      const data = segment(700 * 1024, 0x5a);
      cache.set(ref.messageId, data, { skipMem: true });

      const slot = Buffer.allocUnsafe(1024 * 1024);
      let outCalls = 0;
      const out = (): Buffer => {
        outCalls++;
        return slot;
      };

      // getAsyncPooled awaits this key's in-flight write, so no flush needed.
      const got = await pool.fetchSegmentInto(
        ref,
        'nzb',
        undefined,
        CommandPriority.High,
        out
      );
      assert.equal(got.body.toString('hex'), data.body.toString('hex'));
      assert.equal(
        got.body.buffer,
        slot.buffer,
        'disk hit must land in the caller slot (zero fresh allocations)'
      );
      assert.equal(outCalls, 1, 'slot acquired lazily, exactly once');

      // A second serve of the same cached segment behaves identically.
      const got2 = await pool.fetchSegmentInto(
        ref,
        'nzb',
        undefined,
        CommandPriority.High,
        out
      );
      assert.equal(got2.body.toString('hex'), data.body.toString('hex'));
      assert.equal(got2.body.buffer, slot.buffer);
      assert.equal(outCalls, 2);
    } finally {
      pool.close();
      await cache.close();
    }
  });

  test('an oversized body falls back to an owned copy (caller releases its slot)', async () => {
    const { pool, cache } = await freshPool();
    try {
      await cache.whenReady();
      const ref: NzbSegmentRef = {
        messageId: '<oversize@test>',
        number: 1,
        bytes: 716800,
      };
      const data = segment(700 * 1024, 0xc3);
      cache.set(ref.messageId, data, { skipMem: true });

      const smallSlot = Buffer.allocUnsafe(64 * 1024);
      const got = await pool.fetchSegmentInto(
        ref,
        'nzb',
        undefined,
        CommandPriority.High,
        () => smallSlot
      );
      assert.equal(got.body.toString('hex'), data.body.toString('hex'));
      assert.notEqual(
        got.body.buffer,
        smallSlot.buffer,
        'oversized body must be an owned copy, not the undersized slot'
      );
    } finally {
      pool.close();
      await cache.close();
    }
  });
});
