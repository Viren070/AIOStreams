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
const NON_CACHEABLE_KEYWORDS = new Set([
  'CREATE',
  'ALTER',
  'DROP',
  'PRAGMA',
  'ATTACH',
  'DETACH',
  'VACUUM',
]);

/**
 * Linear-time check for schema-mutating / non-cacheable leading SQL keywords
 * after skipping leading whitespace, `--` line comments, and `/* ... *\/`
 * block comments.
 */
function isNonCacheableSql(sql: string): boolean {
  const len = sql.length;
  let i = 0;

  while (i < len) {
    const ch = sql.charCodeAt(i);
    if (ch === 32 || (ch >= 9 && ch <= 13)) {
      i++;
      continue;
    }
    if (ch === 45 && i + 1 < len && sql.charCodeAt(i + 1) === 45) {
      const nl = sql.indexOf('\n', i + 2);
      if (nl === -1) return false;
      i = nl + 1;
      continue;
    }
    if (ch === 47 && i + 1 < len && sql.charCodeAt(i + 1) === 42) {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) return false;
      i = end + 2;
      continue;
    }
    break;
  }

  const start = i;
  while (i < len) {
    const ch = sql.charCodeAt(i);
    if (
      (ch >= 65 && ch <= 90) ||
      (ch >= 97 && ch <= 122) ||
      (ch >= 48 && ch <= 57) ||
      ch === 95
    ) {
      i++;
    } else {
      break;
    }
  }
  if (i === start) return false;
  return NON_CACHEABLE_KEYWORDS.has(sql.slice(start, i).toUpperCase());
}

function normalize(
  s: SqlInput,
  params?: readonly unknown[]
): { text: string; params: readonly unknown[] } {
  if (s instanceof SqlFragment) return { text: s.text, params: s.params };
  return { text: s, params: params ?? EMPTY_PARAMS };
}

/**
 * Snapshot and coerce params synchronously before deferred mutex execution so
 * later caller mutations cannot affect queued queries.
 */
function snapshotAndCoerce(params: readonly unknown[]): readonly unknown[] {
  const len = params.length;
  if (len === 0) return EMPTY_PARAMS;
  const out = new Array<unknown>(len);
  for (let i = 0; i < len; i++) {
    const v = params[i];
    out[i] =
      v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v;
  }
  return out;
}

/**
 * Coerce JS values into types better-sqlite3 accepts.
 * - undefined → null
 * - boolean → 0 / 1
 *
 * Zero-copy fast path for synchronous transaction execution: returns `params`
 * untouched when no coercion is needed.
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

    const isDdl = isNonCacheableSql(text);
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
  args: readonly unknown[]
): ExecResult {
  try {
    const info = stmts.prepare(text).run(...args);
    return { rowCount: Number(info.changes ?? 0) };
  } catch (err) {
    throw new DbError(classifySqliteError(err), (err as Error).message, err);
  }
}

function querySync<T>(
  stmts: StatementCache,
  text: string,
  args: readonly unknown[]
): T[] {
  try {
    const stmt = stmts.prepare(text);
    // statements that don't return rows (e.g. DDL) blow up on .all() —
    // detect and switch to .run() in that case so a misclassified query
    // still works.
    if (!stmt.reader) {
      stmt.run(...args);
      return [];
    }
    return stmt.all(...args) as T[];
  } catch (err) {
    throw new DbError(classifySqliteError(err), (err as Error).message, err);
  }
}

function getSync<T>(
  stmts: StatementCache,
  text: string,
  args: readonly unknown[]
): T | undefined {
  try {
    const stmt = stmts.prepare(text);
    if (!stmt.reader) {
      stmt.run(...args);
      return undefined;
    }
    if (!stmt.readonly) {
      return (stmt.all(...args) as T[])[0];
    }
    return stmt.get(...args) as T | undefined;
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
    const args = snapshotAndCoerce(p);
    return this.mutex.run(() => execSync(this.stmts, text, args));
  }

  async query<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T[]> {
    const { text, params: p } = normalize(s, params);
    const args = snapshotAndCoerce(p);
    return this.mutex.run(() => querySync<T>(this.stmts, text, args));
  }

  async one<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T> {
    const { text, params: p } = normalize(s, params);
    const args = snapshotAndCoerce(p);
    const row = await this.mutex.run(() => getSync<T>(this.stmts, text, args));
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
    const args = snapshotAndCoerce(p);
    const row = await this.mutex.run(() => getSync<T>(this.stmts, text, args));
    return row ?? null;
  }

  async count(s: SqlInput, params?: readonly unknown[]): Promise<number> {
    const { text, params: p } = normalize(s, params);
    const args = snapshotAndCoerce(p);
    const row = await this.mutex.run(() =>
      getSync<Row>(this.stmts, text, args)
    );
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
    return execSync(this.stmts, text, coerce(p));
  }

  async query<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T[]> {
    const { text, params: p } = normalize(s, params);
    return querySync<T>(this.stmts, text, coerce(p));
  }

  async one<T extends Row = Row>(
    s: SqlInput,
    params?: readonly unknown[]
  ): Promise<T> {
    const { text, params: p } = normalize(s, params);
    const row = getSync<T>(this.stmts, text, coerce(p));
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
    const row = getSync<T>(this.stmts, text, coerce(p));
    return row ?? null;
  }

  async count(s: SqlInput, params?: readonly unknown[]): Promise<number> {
    const { text, params: p } = normalize(s, params);
    const row = getSync<Row>(this.stmts, text, coerce(p));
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
