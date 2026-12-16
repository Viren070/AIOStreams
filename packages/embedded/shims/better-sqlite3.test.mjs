import { describe, expect, it } from 'vitest';
import Database from './better-sqlite3.mjs';

describe('better-sqlite3 shim', () => {
  it('runs, reads and reports changes like better-sqlite3', () => {
    const db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER)');
    const insert = db.prepare('INSERT INTO t (id, n) VALUES (?, ?)');
    expect(insert.reader).toBe(false);
    expect(insert.run('a', 1).changes).toBe(1);
    const select = db.prepare('SELECT id, n FROM t WHERE n >= ?');
    expect(select.reader).toBe(true);
    expect(select.all(0)).toEqual([{ id: 'a', n: 1 }]);
    expect(select.get(0)).toEqual({ id: 'a', n: 1 });
    db.close();
  });

  it('names constraint failures as the SQLite driver expects', () => {
    const db = new Database(':memory:');
    db.exec('CREATE TABLE p (id TEXT PRIMARY KEY)');
    db.exec('CREATE TABLE u (k TEXT UNIQUE)');
    db.exec('CREATE TABLE c (p TEXT REFERENCES p(id))');
    db.prepare('INSERT INTO p VALUES (?)').run('x');
    db.prepare('INSERT INTO u VALUES (?)').run('x');
    const code = (fn) => {
      try {
        fn();
      } catch (err) {
        return err.code;
      }
    };
    expect(code(() => db.prepare('INSERT INTO p VALUES (?)').run('x'))).toBe(
      'SQLITE_CONSTRAINT_PRIMARYKEY'
    );
    expect(code(() => db.prepare('INSERT INTO u VALUES (?)').run('x'))).toBe(
      'SQLITE_CONSTRAINT_UNIQUE'
    );
    expect(code(() => db.prepare('INSERT INTO c VALUES (?)').run('y'))).toBe(
      'SQLITE_CONSTRAINT_FOREIGNKEY'
    );
    db.close();
  });
});
