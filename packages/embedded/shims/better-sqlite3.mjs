// better-sqlite3's API, as much of it as the SQLite driver uses, on Node's own
// `node:sqlite`, so the bundle needs no native addon built for the device.
import { DatabaseSync } from 'node:sqlite';

// SQLite's extended result codes, by the names better-sqlite3 gives them.
const CODES = new Map([
  [2067, 'SQLITE_CONSTRAINT_UNIQUE'],
  [1555, 'SQLITE_CONSTRAINT_PRIMARYKEY'],
  [787, 'SQLITE_CONSTRAINT_FOREIGNKEY'],
  [19, 'SQLITE_CONSTRAINT'],
  [5, 'SQLITE_BUSY'],
]);

function translate(err) {
  if (err && typeof err === 'object' && typeof err.errcode === 'number') {
    const code = CODES.get(err.errcode);
    if (code) {
      try {
        Object.defineProperty(err, 'code', { value: code, configurable: true });
      } catch {
        // a frozen error keeps its own code
      }
    }
  }
  return err;
}

function guard(fn) {
  try {
    return fn();
  } catch (err) {
    throw translate(err);
  }
}

class Statement {
  constructor(statement) {
    this.statement = statement;
    this.reader = statement.columns().length > 0;
  }

  run(...params) {
    const info = guard(() => this.statement.run(...params));
    return {
      changes: Number(info.changes),
      lastInsertRowid: info.lastInsertRowid,
    };
  }

  all(...params) {
    return guard(() => this.statement.all(...params));
  }

  get(...params) {
    return guard(() => this.statement.get(...params));
  }
}

export default class Database {
  constructor(filename) {
    this.db = new DatabaseSync(filename, { enableForeignKeyConstraints: true });
  }

  pragma(source) {
    return guard(() => this.db.prepare(`PRAGMA ${source}`).all());
  }

  exec(source) {
    guard(() => this.db.exec(source));
    return this;
  }

  prepare(source) {
    return new Statement(guard(() => this.db.prepare(source)));
  }

  close() {
    this.db.close();
  }
}
