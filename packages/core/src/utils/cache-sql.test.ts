import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import '../index.js';
import { config, settingsStore } from '../config/index.js';
import { initDb, closeDb, getDb } from '../db/db.js';
import type { DbDriver, SqlInput } from '../db/driver/types.js';
import { SQLCacheBackend } from './cache-adapter.js';
import { Cache } from './cache.js';

const filename = `cache-test-${randomUUID()}.sqlite`;
const text = (sql: SqlInput) => (typeof sql === 'string' ? sql : sql.text);

before(async () => {
  await initDb(`sqlite://./${filename}`);
  await settingsStore.initialise();
});
after(async () => {
  await closeDb();
  await unlink(filename);
});

const cache = new SQLCacheBackend<string, unknown>('test:', 100);
beforeEach(async () => {
  await cache.clear();
  SQLCacheBackend['writes']['retryAfter'] = 0;
  SQLCacheBackend['sizeEstimate'] = null;
  SQLCacheBackend['writesSinceCheck'] = 0;
});

describe('SQL cache write buffer', () => {
  it('reads pending writes as snapshots, before and during a drain', async (t) => {
    await cache.set('shared', 1, 60, true);
    await cache.set('local', { n: 2 }, 60);
    const query = t.mock.method(getDb(), 'query');
    const value = (await cache.get('local')) as { n: number };
    value.n = 3;
    assert.deepEqual(await cache.getMany(['local']), [{ n: 2 }]);
    assert.equal(query.mock.callCount(), 0);
    assert.deepEqual(await cache.getMany(['shared', 'local', 'absent']), [
      1,
      { n: 2 },
      undefined,
    ]);
    assert.equal(query.mock.callCount(), 1);
    const draining = cache.flush();
    assert.deepEqual(await cache.get('local'), { n: 2 });
    await draining;
  });

  it('flushes playback caches together without flushing other caches', async (t) => {
    const metadata = Cache.getInstance<string, number>('mds', 100, 'sql');
    const files = Cache.getInstance<string, number>('fis', 100, 'sql');
    t.after(async () => {
      await files.clear();
      await metadata.clear();
    });
    await cache.set('deferred', 1, 60);
    await metadata.set('movie', 2, 60);
    await files.set('large', 3, 60);
    await files.set('large', 4, 60);
    const db = getDb();
    const exec = t.mock.method(db, 'exec');
    await Cache.flushPending(metadata, files, undefined);
    assert.equal(exec.mock.callCount(), 1);
    assert.deepEqual(
      await db.query('SELECT key, value FROM cache ORDER BY key'),
      [
        { key: 'fis:large', value: '4' },
        { key: 'mds:movie', value: '2' },
      ]
    );
    await cache.flush();
    assert.equal(await db.count('SELECT COUNT(*) FROM cache'), 3);
  });

  it('drains a full buffer during retry backoff instead of dropping the write', async (t) => {
    const { maxValueBytes } = config.resources.cache;
    Object.assign(config.resources.cache, { maxValueBytes: 0 });
    t.after(() => Object.assign(config.resources.cache, { maxValueBytes }));
    SQLCacheBackend['writes']['retryAfter'] = Date.now() + 60_000;
    const large = 'x'.repeat(17 * 1024 * 1024);
    await cache.set('first', large, 60);
    await cache.set('second', large, 60);
    await cache.flush();
    assert.equal(await getDb().count('SELECT COUNT(*) FROM cache'), 2);
  });

  it('forced writes wait for a running drain when the buffer is full', async (t) => {
    const { maxValueBytes } = config.resources.cache;
    Object.assign(config.resources.cache, { maxValueBytes: 0 });
    t.after(() => Object.assign(config.resources.cache, { maxValueBytes }));
    const db = getDb();
    const exec = db.exec.bind(db);
    const gate = Promise.withResolvers<void>();
    t.mock.method(db, 'exec', async (...args: Parameters<typeof exec>) => {
      await gate.promise;
      return exec(...args);
    });
    const large = 'x'.repeat(17 * 1024 * 1024);
    await cache.set('draining', 1, 60);
    const draining = cache.flush();
    await cache.set('queued', large, 60);
    const forced = [
      cache.set('forced', large, 60, true),
      cache.set('replaced', `old${large}`, 60, true),
      cache.set('replaced', `new${large}`, 60, true),
      cache.set('deleted', large, 60, true),
    ];
    const deleting = cache.delete('deleted');
    gate.resolve();
    await Promise.all([draining, deleting, ...forced]);
    t.mock.restoreAll();
    assert.deepEqual(
      await db.query(
        `SELECT key, substr(value, 1, 4) AS head FROM cache
         WHERE key NOT IN ('test:draining', 'test:queued') ORDER BY key`
      ),
      [
        { key: 'test:forced', head: '"xxx' },
        { key: 'test:replaced', head: '"new' },
      ]
    );
  });

  it('writes in chunks and a failed chunk never overwrites newer changes', async (t) => {
    const db = getDb();
    const exec = db.exec.bind(db);
    const started = Promise.withResolvers<void>();
    const unblock = Promise.withResolvers<void>();
    const batches: number[] = [];
    t.mock.method(db, 'exec', async (query: SqlInput, params?: unknown[]) => {
      if (text(query).startsWith('INSERT INTO cache')) {
        batches.push(params!.length / 3);
        if (batches.length === 3) {
          started.resolve();
          await unblock.promise;
          throw new Error('simulated chunk failure');
        }
      }
      return exec(query, params);
    });
    for (let i = 0; i < 605; i++) {
      void cache.set(String(i).padStart(3, '0'), i, 60);
    }
    const flush = cache.flush();
    await started.promise;
    await cache.set('601', 'new', 60);
    const deleted = cache.delete('602');
    unblock.resolve();
    await Promise.all([flush, deleted]);
    await cache.flush();
    assert.deepEqual(batches, [100, 500, 5, 4]);
    assert.deepEqual(await cache.getMany(['600', '601', '602']), [
      600,
      'new',
      undefined,
    ]);
  });
});

describe('SQL cache size cap', () => {
  before(() => {
    Object.assign(config.resources.cache, { sqlMaxSize: 20 });
  });
  after(() => settingsStore.initialise());

  it('evicts after a flush, expired entries first, down to 85%', async (t) => {
    const db = getDb();
    const count = t.mock.method(db, 'count');
    for (let i = 0; i < 21; i++) await cache.set(String(i), i, 60);
    await cache.flush();
    assert.equal(count.mock.callCount(), 0);
    await db.exec(`UPDATE cache SET expires_at = 1 WHERE key='test:20'`);
    await db.exec(
      `UPDATE cache SET last_accessed = '2001-01-01 00:00:00' WHERE key IN ('test:4','test:5','test:6')`
    );
    await SQLCacheBackend['checkSize']();
    assert.equal(await db.count('SELECT COUNT(*) FROM cache'), 17);
    assert.deepEqual(await cache.getMany(['4', '5', '6', '20', '1']), [
      undefined,
      undefined,
      undefined,
      undefined,
      1,
    ]);
  });

  it('trims PostgreSQL in bounded transactions and recounts between runs', async (t) => {
    const db = getDb();
    const dialect = db.dialect;
    Object.assign(db, { dialect: 'postgres' });
    Object.assign(config.resources.cache, { sqlMaxSize: 40_000 });
    t.after(() => {
      Object.assign(db, { dialect });
      Object.assign(config.resources.cache, { sqlMaxSize: 20 });
    });
    let rows = 40_001;
    const deleted: number[] = [];
    t.mock.method(db, 'tx', async (run: (tx: DbDriver) => Promise<number>) => {
      let locked = false;
      let total = 0;
      const result = await run({
        dialect: 'postgres',
        async one(query: SqlInput) {
          assert.match(text(query), /pg_try_advisory_xact_lock/);
          locked = true;
          return { locked };
        },
        async count() {
          assert.ok(locked);
          return rows;
        },
        async exec(query: SqlInput) {
          assert.ok(locked);
          assert.match(text(query), /FOR UPDATE SKIP LOCKED/);
          if (text(query).includes('expires_at')) return { rowCount: 0 };
          const { params } = query as unknown as { params: number[] };
          const rowCount = Math.min(rows, params.at(-1)!);
          total += rowCount;
          rows -= rowCount;
          return { rowCount };
        },
      } as unknown as DbDriver);
      deleted.push(total);
      return result;
    });
    SQLCacheBackend['writesSinceCheck'] = 1;
    await SQLCacheBackend['checkSize']();
    assert.deepEqual(deleted, [5000]);
    rows -= 500; // Another replica made progress between checks.
    await SQLCacheBackend['checkSize']();
    assert.equal(rows, 34_000);
    assert.deepEqual(deleted, [5000, 501]);
  });

  it('reports the rows already removed when expiry cleanup fails partway', async (t) => {
    const db = getDb();
    await db.exec('DELETE FROM cache');
    const rows = Array.from({ length: 1500 }, (_, i) => `('old:${i}', '0', 1)`);
    await db.exec(
      `INSERT INTO cache (key, value, expires_at) VALUES ${rows.join(',')}`
    );
    const exec = db.exec.bind(db);
    let deletes = 0;
    t.mock.method(db, 'exec', (query: SqlInput) => {
      if (text(query).startsWith('DELETE') && ++deletes > 1)
        throw new Error('database is locked');
      return exec(query);
    });
    assert.equal(await SQLCacheBackend.clearExpired(), 1000);
    t.mock.restoreAll();
    assert.equal(await db.count('SELECT COUNT(*) FROM cache'), 500);
  });
});
