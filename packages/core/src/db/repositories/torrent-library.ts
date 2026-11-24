import { getDb } from '../db.js';
import { join, raw, sql } from '../sql.js';

export interface TorrentLibraryFile {
  /** Its place in the torrent's file list, which streams open it by. */
  index: number;
  path: string;
  size: number;
}

export interface TorrentLibraryEntry {
  hash: string;
  name: string;
  size: number;
  files: TorrentLibraryFile[];
  /** `tracker:` and `dht:` sources it was found with. */
  sources: string[];
  private: boolean;
  /** Downloaded whole and seeded, rather than streamed from the cache. */
  kept: boolean;
  /** A private torrent's `.torrent`, in base64. */
  torrentFile?: string;
  owner?: string;
  addedAt: number;
  lastUsedAt: number;
}

interface TorrentRow {
  hash: string;
  name: string;
  size: number | string;
  files: string;
  sources: string;
  private: number | boolean;
  kept: number | boolean;
  torrent_file: string | null;
  owner: string | null;
  added_at: number | string;
  last_used_at: number | string;
  [k: string]: unknown;
}

const COLUMNS = raw(
  'hash, name, size, files, sources, private, kept, torrent_file, owner, added_at, last_used_at'
);

function parseList<T>(text: string): T[] {
  try {
    const list: unknown = JSON.parse(text);
    return Array.isArray(list) ? (list as T[]) : [];
  } catch {
    return [];
  }
}

function fromRow(row: TorrentRow): TorrentLibraryEntry {
  return {
    hash: row.hash,
    name: row.name,
    size: Number(row.size),
    files: parseList<TorrentLibraryFile>(row.files),
    sources: parseList<string>(row.sources),
    private: Boolean(Number(row.private)),
    kept: Boolean(Number(row.kept)),
    torrentFile: row.torrent_file ?? undefined,
    owner: row.owner ?? undefined,
    addedAt: Number(row.added_at),
    lastUsedAt: Number(row.last_used_at),
  };
}

export class TorrentLibraryRepository {
  static async get(hash: string): Promise<TorrentLibraryEntry | undefined> {
    const row = await getDb().maybeOne<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library WHERE hash = ${hash}`
    );
    return row ? fromRow(row) : undefined;
  }

  static async getMany(
    hashes: string[]
  ): Promise<Map<string, TorrentLibraryEntry>> {
    const found = new Map<string, TorrentLibraryEntry>();
    for (let i = 0; i < hashes.length; i += 500) {
      const slice = hashes.slice(i, i + 500);
      const rows = await getDb().query<TorrentRow>(
        sql`SELECT ${COLUMNS} FROM torrent_library
             WHERE hash IN (${join(slice.map((h) => sql`${h}`))})`
      );
      for (const row of rows) found.set(row.hash, fromRow(row));
    }
    return found;
  }

  static async list(limit = 500): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library
           ORDER BY last_used_at DESC LIMIT ${limit}`
    );
    return rows.map(fromRow);
  }

  static async kept(): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library WHERE kept = 1`
    );
    return rows.map(fromRow);
  }

  /** An entry already there keeps its owner, added time, `.torrent` and kept flag. */
  static async save(
    entry: Omit<TorrentLibraryEntry, 'addedAt' | 'lastUsedAt'>
  ): Promise<void> {
    const now = Date.now();
    await getDb().exec(
      sql`INSERT INTO torrent_library (hash, name, size, files, sources, private, kept,
                                       torrent_file, owner, added_at, last_used_at)
          VALUES (${entry.hash}, ${entry.name}, ${entry.size}, ${JSON.stringify(entry.files)},
                  ${JSON.stringify(entry.sources)}, ${entry.private ? 1 : 0}, ${entry.kept ? 1 : 0},
                  ${entry.torrentFile ?? null}, ${entry.owner ?? null}, ${now}, ${now})
          ON CONFLICT(hash) DO UPDATE SET
            name = EXCLUDED.name, size = EXCLUDED.size, files = EXCLUDED.files,
            sources = EXCLUDED.sources, private = EXCLUDED.private,
            kept = CASE WHEN torrent_library.kept = 1 THEN 1 ELSE EXCLUDED.kept END,
            torrent_file = COALESCE(torrent_library.torrent_file, EXCLUDED.torrent_file),
            owner = COALESCE(torrent_library.owner, EXCLUDED.owner),
            last_used_at = EXCLUDED.last_used_at`
    );
  }

  static async touch(hash: string): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET last_used_at = ${Date.now()} WHERE hash = ${hash}`
    );
  }

  static async remove(hash: string): Promise<boolean> {
    const { rowCount } = await getDb().exec(
      sql`DELETE FROM torrent_library WHERE hash = ${hash}`
    );
    return rowCount > 0;
  }
}
