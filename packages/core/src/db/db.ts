import path from 'path';
import fs from 'fs';
import { URL } from 'url';
import type { DbDriver } from './driver/types.js';
import { SqliteDriver } from './driver/sqlite.js';
import { PostgresDriver } from './driver/postgres.js';
import {
  runMigrations,
  assertSchemaUpToDate,
  getMigrationStatus,
} from './migrations/runner.js';
import { createLogger } from '../logging/logger.js';

const logger = createLogger('database');

type ParsedUri =
  | { dialect: 'sqlite'; filename: string }
  | { dialect: 'postgres'; connectionString: string };

function parseUri(uri: string): ParsedUri {
  const url = new URL(uri);
  switch (url.protocol) {
    case 'sqlite:': {
      if (url.hostname && url.hostname !== '.') {
        throw new Error("Invalid SQLite path, must start with '/' or './'");
      }
      if (!url.pathname) {
        throw new Error('Invalid SQLite path, must be absolute');
      }
      let filename = url.pathname;
      if (url.hostname === '.') {
        filename = path.join(process.cwd(), url.pathname.replace(/^\//, ''));
      }
      return { dialect: 'sqlite', filename };
    }
    case 'postgresql:':
    case 'postgres:':
      return { dialect: 'postgres', connectionString: uri };
    default:
      throw new Error(`Unsupported database scheme: ${url.protocol}`);
  }
}

function createDriver(uri: string): DbDriver {
  const parsed = parseUri(uri);
  if (parsed.dialect === 'sqlite') {
    const parentDir = path.dirname(parsed.filename);
    if (parentDir && !fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    return new SqliteDriver(parsed.filename);
  }
  return new PostgresDriver(parsed.connectionString);
}

let driverInstance: DbDriver | null = null;
let initPromise: Promise<DbDriver> | null = null;

/**
 * Initialise the database: open the connection, run migrations, verify
 * the schema version.
 */
export async function initDb(uri: string): Promise<DbDriver> {
  if (driverInstance) return driverInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const driver = createDriver(uri);
    try {
      await driver.ping();
      await runMigrations(driver);
      await assertSchemaUpToDate(driver);
    } catch (err) {
      await driver.close().catch(() => undefined);
      initPromise = null;
      throw err;
    }
    driverInstance = driver;
    const { applied, pending } = await getMigrationStatus(driver);

    logger.info(
      {
        dialect: driver.dialect,
        migrations: {
          applied: applied.map((m) => m.name),
          pending: pending.map((m) => m.name),
        },
      },
      'db initialised'
    );
    return driver;
  })();

  return initPromise;
}

/**
 * Get the initialised driver. Throws if `initDb` has not completed.
 * Repositories call this lazily (per-method) so module load order
 * doesn't matter.
 */
export function getDb(): DbDriver {
  if (!driverInstance) {
    throw new Error('Database not initialised. Call initDb(uri) first.');
  }
  return driverInstance;
}

export async function closeDb(): Promise<void> {
  if (!driverInstance) return;
  await driverInstance.close();
  driverInstance = null;
  initPromise = null;
}
