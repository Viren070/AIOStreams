import Database from 'better-sqlite3';
import type {
  DbDriver,
  ExecResult,
  IntervalUnit,
  Row,
  SqlInput,
} from './types.js';
import { SqlFragment } from '../sql.js';
import { DbError, classifySqliteError } from '../errors.js';

/**
 * SQLite `datetime('now', '-N units')` expression. Both `datetime` and
 * the modifier string accept the plural unit names we use.
 */
function sqliteIntervalAgo(amount: number, unit: IntervalUnit): SqlFragment {
  return new SqlFragment(`datetime('now', '-' || ? || ' ${unit}')`, [amount]);
}

const EMPTY_PARAMS: readonly unknown[] = [];

const STMT_CACHE_MAX = 256;
const STMT_CACHE_MAX_SQL_LEN = 4096;
const NON_CACHEABLE_SQL =
  /^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*(?:CREATE|ALTER|DROP|PRAGMA|ATTACH|DETACH|VACUUM)\b/i;

function normalize(
  s: SqlInput,
  params?: readonly unknown[]
): { text: string; params: readonly unknown[] } {
  if (s instanceof SqlFragment) return { text: s.text, params: s.params };
  return { text: s, params: params ?? EMPTY_PARAMS };
}

/**
 * Coerce JS values into types better-sqlite3 accepts.
 * - undefined → null
 * - boolean → 0 / 1
 *
 * Returns `params` untouched when no coercion is needed.
 */
function coerce(params: readonly unknown[]): readonly unknown[] {
  for (let i = 0; i < params.length; i++) {
    const p = params[i];
    if (p === undefined || typeof p === 'boolean') {
      const out = params.slice();
      for (let j = i; j < out.length; j++) {
        const v = out[j];
        if (v === undefined) out[j] = null;
        else if (typeof v === 'boolean') out[j] = v ? 1 : 0;
      }
      return out;
    }
  }
  return params;
}

function extractCount(first: Row | undefined): number {
  if (!first) return 0;
  const v =
    (first.count as unknown) ??
    (first.c as unknown) ??
    Object.values(first)[0];
  return Number(v ?? 0);
}

/**
 * Bounded LRU cache for prepared `better-sqlite3` statements.
 * Skips oversized dynamic SQL (>4 KB) and DDL/PRAGMA statements, and clears
 * cached plans whenever a schema-mutating statement is prepared.
 */
class StatementCache {
  private readonly cache = new Map<string, Database.Statement>();

  constructor(
    private readonly db: Database.Database,
    private readonly maxSize = STMT_CACHE_MAX
  ) {}

  prepare(text: string): Database.Statement {
    const cached = this.cache.get(text);
    if (cached !== undefined) {
      this.cache.delete(text);
      this.cache.set(text, cached);
      return cached;
    }

    const isDdl = NON_CACHEABLE_SQL.test(text);
    if (isDdl) {
      this.cache.clear();
    }

    const stmt = this.db.prepare(text);
    if (!isDdl && text.length <= STMT_CACHE_MAX_SQL_LEN) {
      if (this.cache.size >= this.maxSize) {
        const oldest = this.cache.keys().next().value;
        if (oldest !== undefined) this.cache.delete(oldest);
      }
      this.cache.set(text, stmt);
    }
    return stmt;
  }

  clear(): void {
    this.cache.clear();
  }
}

function execSync(
  stmts: StatementCache,
  text: string,
  params: readonly unknown[]
): ExecResult {
  try {
    const info = stmts.prepare(text).run(...coerce(params));
    return { rowCount: Number(info.changes ?? 0) };
  } catch (err) {
    throw new DbError(classifySqliteError(err), (err as Error).message, err);
  }
}

function querySync<T>(
  stmts: StatementCache,
  text: string,
  params: readonly unknown[]
): T[] {
  try {
    const stmt = stmts.prepare(text);
    // statements that don't return rows (e.g. DDL) blow up on .all() —
    // detect and switch to .run() in that case so a misclassified query
    // still works.
    if (!stmt.reader) {
      stmt.run(...coerce(params));
      return [];
    }
    return stmt.all(...coerce(params)) as T[];
  } catch (err) {
    throw new DbError(classifySqliteError(err), (err as Error).message, err);
  }
}

function getSync<T>(
  stmts: StatementCache,
  text: string,
  params: readonly unknown[]
): T | undefined {
  try {
    const stmt = stmts.prepare(text);
    if (!stmt.reader) {
      stmt.run(...coerce(params));
      return undefined;
    }
    return stmt.get(...coerce(params)) as T | undefined;
  } catch (err) {
    throw new DbError(classifySqliteError(err), (err as Error).message, err);
  }
}

/**
 * Serializes async tasks. Used to guard transactions — better-sqlite3's
 * single shared connection means a transaction must own the connection
 * for its entire lifetime, which we enforce here.
 */
class Mutex {
  private chain: Promise<unknown> = Promise.resolve();

  run<T>(fn: () => Promise<T> | T): Promise<T> {
    const prev = this.chain;
    const next = prev.then(() => fn());
    // swallow rejections from the chain so one failure doesn't poison subsequent tasks
    this.chain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

export class SqliteDriver implements DbDriver {
  readonly dialect = 'sqlite' as const;
  private readonly db: Database.Database;
  private readonly stmts: StatementCache;
  private readonly mutex = new Mutex();

  constructor(filename: string) {
    this.db = new Database(filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('busy_timeout = 5000');
    this.db.pragma('foreign_keys = ON');
    this.stmts = new StatementCache(this.db);
  }

  // --- public

  async exec(s: SqlInput, params?: readonly unknown[]): Promise<ExecResult> {
    const { text, params: p } = normalize(s, params);
    return this.mutex.run(() => execSync(this.stmts, text, p));
  }

  async query<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T[]> {
    const { text, params: p } = normalize(s, params);
    return this.mutex.run(() => querySync<T>(this.stmts, text, p));
  }

  async one<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T> {
    const { text, params: p } = normalize(s, params);
    const row = await this.mutex.run(() => getSync<T>(this.stmts, text, p));
    if (row === undefined) {
      throw new DbError('not-found', 'Expected 1 row, got 0');
    }
    return row;
  }

  async maybeOne<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T | null> {
    const { text, params: p } = normalize(s, params);
    const row = await this.mutex.run(() => getSync<T>(this.stmts, text, p));
    return row ?? null;
  }

  async count(s: SqlInput, params?: readonly unknown[]): Promise<number> {
    const { text, params: p } = normalize(s, params);
    const row = await this.mutex.run(() => getSync<Row>(this.stmts, text, p));
    return extractCount(row);
  }

  async tx<T>(fn: (tx: DbDriver) => Promise<T>): Promise<T> {
    return this.mutex.run(async () => {
      this.db.exec('BEGIN');
      const txDriver = new SqliteTxDriver(this.stmts);
      try {
        const r = await fn(txDriver);
        this.db.exec('COMMIT');
        return r;
      } catch (e) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // rollback failure is informational; the original error is what matters
        }
        throw e;
      }
    });
  }

  intervalAgo(amount: number, unit: IntervalUnit): SqlFragment {
    return sqliteIntervalAgo(amount, unit);
  }

  async close(): Promise<void> {
    this.stmts.clear();
    this.db.close();
  }

  async ping(): Promise<void> {
    this.stmts.prepare('SELECT 1').get();
  }
}

/**
 * Transaction-scoped driver. Shares the same native handle as the parent;
 * bypasses the parent's mutex because the parent already holds it for the
 * duration of `tx()`.
 */
class SqliteTxDriver implements DbDriver {
  readonly dialect = 'sqlite' as const;
  constructor(private readonly stmts: StatementCache) {}

  async exec(s: SqlInput, params?: readonly unknown[]): Promise<ExecResult> {
    const { text, params: p } = normalize(s, params);
    return execSync(this.stmts, text, p);
  }

  async query<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T[]> {
    const { text, params: p } = normalize(s, params);
    return querySync<T>(this.stmts, text, p);
  }

  async one<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T> {
    const { text, params: p } = normalize(s, params);
    const row = getSync<T>(this.stmts, text, p);
    if (row === undefined) {
      throw new DbError('not-found', 'Expected 1 row, got 0');
    }
    return row;
  }

  async maybeOne<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T | null> {
    const { text, params: p } = normalize(s, params);
    const row = getSync<T>(this.stmts, text, p);
    return row ?? null;
  }

  async count(s: SqlInput, params?: readonly unknown[]): Promise<number> {
    const { text, params: p } = normalize(s, params);
    const row = getSync<Row>(this.stmts, text, p);
    return extractCount(row);
  }

  tx<T>(_fn: (tx: DbDriver) => Promise<T>): Promise<T> {
    return Promise.reject(new Error('Nested transactions are not supported'));
  }

  intervalAgo(amount: number, unit: IntervalUnit): SqlFragment {
    return sqliteIntervalAgo(amount, unit);
  }

  async close(): Promise<void> {
    // owned by parent driver
  }

  async ping(): Promise<void> {
    this.stmts.prepare('SELECT 1').get();
  }
}
