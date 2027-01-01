import { describe, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { SqliteDriver } from './sqlite.js';
import { sql } from '../sql.js';
import { DbError } from '../errors.js';

async function createTestDriver(): Promise<SqliteDriver> {
  const driver = new SqliteDriver(':memory:');
  await driver.exec(`
    CREATE TABLE items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      active INTEGER NOT NULL,
      note TEXT
    )
  `);
  return driver;
}

describe('SqliteDriver', () => {
  test('coerces undefined and boolean params without mutating caller array', async (t) => {
    const driver = await createTestDriver();
    t.after(() => driver.close());

    const rawParams: unknown[] = ['alpha', true, undefined];
    const snapshot = [...rawParams];

    const res = await driver.exec(
      'INSERT INTO items (name, active, note) VALUES (?, ?, ?)',
      rawParams
    );
    assert.equal(res.rowCount, 1);
    assert.deepEqual(rawParams, snapshot);

    await driver.exec(
      sql`INSERT INTO items (name, active, note) VALUES (${'beta'}, ${false}, ${'ok'})`
    );

    const rows = await driver.query<{
      name: string;
      active: number;
      note: string | null;
    }>('SELECT name, active, note FROM items ORDER BY id');

    assert.deepEqual(
      rows.map((r) => ({ name: r.name, active: r.active, note: r.note })),
      [
        { name: 'alpha', active: 1, note: null },
        { name: 'beta', active: 0, note: 'ok' },
      ]
    );
  });

  test('one, maybeOne, and count preserve exact single-row and non-reader semantics', async (t) => {
    const driver = await createTestDriver();
    t.after(() => driver.close());

    await driver.exec(
      sql`INSERT INTO items (name, active, note) VALUES (${'alpha'}, ${true}, ${'first'})`
    );
    await driver.exec(
      sql`INSERT INTO items (name, active, note) VALUES (${'beta'}, ${false}, ${null})`
    );

    const hit = await driver.one<{ name: string; active: number }>(
      'SELECT name, active FROM items WHERE name = ?',
      ['alpha']
    );
    assert.deepEqual(
      { name: hit.name, active: hit.active },
      { name: 'alpha', active: 1 }
    );

    await assert.rejects(
      () => driver.one('SELECT name FROM items WHERE name = ?', ['missing']),
      (err: unknown) => err instanceof DbError && err.kind === 'not-found'
    );

    const maybeHit = await driver.maybeOne<{ name: string }>(
      sql`SELECT name FROM items WHERE name = ${'beta'}`
    );
    assert.equal(maybeHit?.name, 'beta');
    assert.equal(
      await driver.maybeOne(sql`SELECT name FROM items WHERE name = ${'none'}`),
      null
    );

    assert.equal(await driver.count('SELECT COUNT(*) AS count FROM items'), 2);
    assert.equal(
      await driver.count('SELECT COUNT(*) AS c FROM items WHERE active = ?', [
        true,
      ]),
      1
    );
    assert.equal(
      await driver.count('SELECT COUNT(*) FROM items WHERE active = ?', [false]),
      1
    );
    assert.equal(
      await driver.count('SELECT id FROM items WHERE name = ?', ['missing']),
      0
    );

    // Non-reader statements passed to reader methods fall back to .run()
    assert.deepEqual(
      await driver.query('UPDATE items SET note = ? WHERE name = ?', [
        'v1',
        'alpha',
      ]),
      []
    );
    assert.equal(
      await driver.maybeOne('UPDATE items SET note = ? WHERE name = ?', [
        'v2',
        'alpha',
      ]),
      null
    );
    await assert.rejects(
      () =>
        driver.one('UPDATE items SET note = ? WHERE name = ?', ['v3', 'alpha']),
      (err: unknown) => err instanceof DbError && err.kind === 'not-found'
    );
  });

  test('transactions commit, roll back, reject nesting, and share the statement cache', async (t) => {
    const driver = await createTestDriver();
    t.after(() => driver.close());

    await driver.exec(
      sql`INSERT INTO items (name, active, note) VALUES (${'alpha'}, ${true}, ${null})`
    );

    const prepareSpy = mock.method((driver as any).db, 'prepare');
    const lookupSql = 'SELECT id, name FROM items WHERE name = ?';

    await driver.maybeOne(lookupSql, ['alpha']);
    assert.equal(prepareSpy.mock.callCount(), 1);

    await driver.tx(async (tx) => {
      const row = await tx.maybeOne<{ name: string }>(lookupSql, ['alpha']);
      assert.equal(row?.name, 'alpha');
      // Reused parent's prepared statement
      assert.equal(prepareSpy.mock.callCount(), 1);

      await tx.exec(
        sql`INSERT INTO items (name, active, note) VALUES (${'gamma'}, ${true}, ${'tx'})`
      );
      const inserted = await tx.one<{ name: string }>(
        sql`SELECT name FROM items WHERE name = ${'gamma'}`
      );
      assert.equal(inserted.name, 'gamma');
      assert.equal(await tx.count('SELECT COUNT(*) AS count FROM items'), 2);
      await assert.rejects(
        () => tx.tx(async () => undefined),
        /Nested transactions/
      );
    });

    assert.equal(await driver.count('SELECT COUNT(*) AS count FROM items'), 2);

    await assert.rejects(
      () =>
        driver.tx(async (tx) => {
          await tx.exec(
            sql`INSERT INTO items (name, active, note) VALUES (${'rolled'}, ${true}, ${null})`
          );
          throw new Error('rollback test');
        }),
      /rollback test/
    );

    assert.equal(await driver.count('SELECT COUNT(*) AS count FROM items'), 2);
  });

  test('statement cache reuses statements, evicts LRU past 256, skips >4KB and DDL, and clears on close', async () => {
    const driver = await createTestDriver();
    const prepareSpy = mock.method((driver as any).db, 'prepare');

    try {
      const q = 'SELECT id, name FROM items WHERE name = ?';

      // Reuse across calls
      await driver.maybeOne(q, ['a']);
      await driver.maybeOne(q, ['b']);
      assert.equal(prepareSpy.mock.callCount(), 1);

      // Oversized (>4KB) SQL is not cached
      prepareSpy.mock.resetCalls();
      const bigSql = `SELECT id FROM items WHERE name = ? /* ${'x'.repeat(4200)} */`;
      await driver.maybeOne(bigSql, ['a']);
      await driver.maybeOne(bigSql, ['a']);
      assert.equal(prepareSpy.mock.callCount(), 2);

      // DDL/PRAGMA (including with leading comment) skips cache and invalidates cached plans
      prepareSpy.mock.resetCalls();
      await driver.exec('-- ddl\nCREATE TABLE tmp_cache_test (k TEXT PRIMARY KEY)');
      await driver.exec('DROP TABLE tmp_cache_test');
      await driver.maybeOne(q, ['a']);
      assert.equal(prepareSpy.mock.callCount(), 3);

      // LRU eviction past 256 entries
      prepareSpy.mock.resetCalls();
      for (let i = 0; i < 260; i++) {
        await driver.maybeOne(`SELECT ${i} AS n`);
      }
      assert.equal(prepareSpy.mock.callCount(), 260);

      // Most-recently-used entry is still cached
      await driver.maybeOne('SELECT 259 AS n');
      assert.equal(prepareSpy.mock.callCount(), 260);

      // Oldest entry was evicted and re-prepares
      await driver.maybeOne('SELECT 0 AS n');
      assert.equal(prepareSpy.mock.callCount(), 261);

      // ping() uses cached statement
      prepareSpy.mock.resetCalls();
      await driver.ping();
      await driver.ping();
      assert.equal(prepareSpy.mock.callCount(), 1);
    } finally {
      await driver.close();
    }

    assert.equal((driver as any).stmts.cache.size, 0);
  });
});
