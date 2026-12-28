import { EventEmitter } from 'node:events';
import type { ArrLink } from '../../arr/types.js';
import { getDb } from '../db.js';
import { join, raw, sql } from '../sql.js';

/** Fires 'change' whenever a row is added, changes what it lists, or goes. */
export const torrentLibraryBus: EventEmitter = new EventEmitter();
// Each open dashboard stream adds a listener.
torrentLibraryBus.setMaxListeners(50);

function changed(): void {
  torrentLibraryBus.emit('change');
}

export interface TorrentLibraryFile {
  /** Its place in the torrent's file list, which streams open it by. */
  index: number;
  path: string;
  size: number;
}

export type TorrentLibraryOrigin = 'playback' | 'dashboard' | 'qbittorrent';

/** `metadata` until a peer sends the torrent's details. */
export type TorrentLibraryStatus = 'metadata' | 'ready' | 'failed';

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
  origin: TorrentLibraryOrigin;
  category?: string;
  status: TorrentLibraryStatus;
  failReason?: string;
  arrLink?: ArrLink;
  /** When the arr finished with it; streams and links still reach it. */
  hiddenAt?: number;
  addedAt: number;
  lastUsedAt: number;
  protected: boolean;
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
  origin: string;
  category: string | null;
  status: string;
  fail_reason: string | null;
  arr_link: string | null;
  hidden_at: number | string | null;
  added_at: number | string;
  last_used_at: number | string;
  protected: number | boolean | null;
  [k: string]: unknown;
}

const COLUMNS = raw(
  'hash, name, size, files, sources, private, kept, torrent_file, owner, origin, category, status, fail_reason, arr_link, hidden_at, added_at, last_used_at, protected'
);

function parseJson<T>(text: string | null, valid: (v: unknown) => boolean) {
  if (!text) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return valid(value) ? (value as T) : undefined;
  } catch {
    return undefined;
  }
}

function fromRow(row: TorrentRow): TorrentLibraryEntry {
  return {
    hash: row.hash,
    name: row.name,
    size: Number(row.size),
    files: parseJson<TorrentLibraryFile[]>(row.files, Array.isArray) ?? [],
    sources: parseJson<string[]>(row.sources, Array.isArray) ?? [],
    private: Boolean(Number(row.private)),
    kept: Boolean(Number(row.kept)),
    torrentFile: row.torrent_file ?? undefined,
    owner: row.owner ?? undefined,
    origin: row.origin as TorrentLibraryOrigin,
    category: row.category ?? undefined,
    status: row.status as TorrentLibraryStatus,
    failReason: row.fail_reason ?? undefined,
    arrLink: parseJson<ArrLink>(
      row.arr_link,
      (v) => typeof v === 'object' && v !== null
    ),
    hiddenAt: row.hidden_at == null ? undefined : Number(row.hidden_at),
    addedAt: Number(row.added_at),
    lastUsedAt: Number(row.last_used_at),
    protected: Boolean(Number(row.protected ?? 0)),
  };
}

export type TorrentMetadata = Pick<
  TorrentLibraryEntry,
  'hash' | 'name' | 'size' | 'files' | 'sources' | 'private' | 'kept'
> &
  Partial<Pick<TorrentLibraryEntry, 'torrentFile' | 'owner' | 'origin'>>;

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

  static async listForLibrary(
    limit: number
  ): Promise<
    Pick<
      TorrentLibraryEntry,
      'hash' | 'name' | 'size' | 'private' | 'addedAt'
    >[]
  > {
    const rows = await getDb().query<
      Pick<TorrentRow, 'hash' | 'name' | 'size' | 'private' | 'added_at'>
    >(
      sql`SELECT hash, name, size, private, added_at FROM torrent_library
           ORDER BY last_used_at DESC LIMIT ${limit}`
    );
    return rows.map((row) => ({
      hash: row.hash,
      name: row.name,
      size: Number(row.size),
      private: Boolean(Number(row.private)),
      addedAt: Number(row.added_at),
    }));
  }

  static async kept(): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library WHERE kept = 1 AND status = 'ready'`
    );
    return rows.map(fromRow);
  }

  /** Torrents the qBittorrent API added and the arr hasn't finished with. */
  static async listDownloads(): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library
           WHERE origin = 'qbittorrent' AND hidden_at IS NULL
           ORDER BY added_at DESC`
    );
    return rows.map(fromRow);
  }

  /** Ready torrents for the share tree, hidden ones too. */
  static async listForTree(): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library
           WHERE status = 'ready'
           ORDER BY added_at DESC LIMIT 5000`
    );
    return rows.map(fromRow);
  }

  static async waitingForMetadata(): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library WHERE status = 'metadata'`
    );
    return rows.map(fromRow);
  }

  /**
   * A torrent handed over by an arr or added on the dashboard, before its
   * metadata. An arr taking over one already here gives it its category and
   * brings it back from hidden; the dashboard never takes one from an arr. A
   * failed one waits for its metadata again.
   */
  static async addDownload(entry: {
    hash: string;
    name: string;
    sources: string[];
    origin: 'dashboard' | 'qbittorrent';
    category?: string;
    owner?: string;
  }): Promise<void> {
    const now = Date.now();
    await getDb().exec(
      sql`INSERT INTO torrent_library (hash, name, size, files, sources, private, kept,
                                       owner, origin, category, status, added_at, last_used_at)
          VALUES (${entry.hash}, ${entry.name}, 0, '[]', ${JSON.stringify(entry.sources)},
                  0, 0, ${entry.owner ?? null}, ${entry.origin},
                  ${entry.category ?? null}, 'metadata', ${now}, ${now})
          ON CONFLICT(hash) DO UPDATE SET
            origin = CASE WHEN torrent_library.origin = 'qbittorrent' THEN 'qbittorrent'
                          ELSE EXCLUDED.origin END,
            category = CASE WHEN EXCLUDED.origin = 'qbittorrent' THEN EXCLUDED.category
                            ELSE torrent_library.category END,
            hidden_at = CASE WHEN EXCLUDED.origin = 'qbittorrent' THEN NULL
                             ELSE torrent_library.hidden_at END,
            added_at = CASE WHEN EXCLUDED.origin = 'qbittorrent' OR torrent_library.status = 'failed'
                            THEN EXCLUDED.added_at ELSE torrent_library.added_at END,
            status = CASE WHEN torrent_library.status = 'failed' THEN 'metadata'
                          ELSE torrent_library.status END,
            fail_reason = NULL,
            last_used_at = EXCLUDED.last_used_at`
    );
    changed();
  }

  static async setKept(hash: string, kept: boolean): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET kept = ${kept ? 1 : 0} WHERE hash = ${hash}`
    );
    changed();
  }

  /**
   * Its metadata arrived: it is ready. A row already there keeps its origin,
   * category, owner, `.torrent` and kept flag.
   */
  static async save(entry: TorrentMetadata): Promise<void> {
    const now = Date.now();
    await getDb().exec(
      sql`INSERT INTO torrent_library (hash, name, size, files, sources, private, kept,
                                       torrent_file, owner, origin, status, added_at, last_used_at)
          VALUES (${entry.hash}, ${entry.name}, ${entry.size}, ${JSON.stringify(entry.files)},
                  ${JSON.stringify(entry.sources)}, ${entry.private ? 1 : 0}, ${entry.kept ? 1 : 0},
                  ${entry.torrentFile ?? null}, ${entry.owner ?? null},
                  ${entry.origin ?? 'playback'}, 'ready', ${now}, ${now})
          ON CONFLICT(hash) DO UPDATE SET
            name = EXCLUDED.name, size = EXCLUDED.size, files = EXCLUDED.files,
            sources = EXCLUDED.sources, private = EXCLUDED.private,
            kept = CASE WHEN torrent_library.kept = 1 THEN 1 ELSE EXCLUDED.kept END,
            torrent_file = COALESCE(torrent_library.torrent_file, EXCLUDED.torrent_file),
            owner = COALESCE(torrent_library.owner, EXCLUDED.owner),
            status = 'ready', fail_reason = NULL,
            last_used_at = EXCLUDED.last_used_at`
    );
    changed();
  }

  static async markFailed(hash: string, reason: string): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET status = 'failed', fail_reason = ${reason}
          WHERE hash = ${hash}`
    );
    changed();
  }

  static async retry(hash: string): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET status = 'metadata', fail_reason = NULL,
            added_at = ${Date.now()}
          WHERE hash = ${hash} AND status = 'failed'`
    );
    changed();
  }

  static async setCategory(hashes: string[], category?: string): Promise<void> {
    if (hashes.length === 0) return;
    await getDb().exec(
      sql`UPDATE torrent_library SET category = ${category ?? null}
          WHERE hash IN (${join(hashes.map((h) => sql`${h}`))})`
    );
    changed();
  }

  static async setHidden(hash: string, hidden: boolean): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET hidden_at = ${hidden ? Date.now() : null}
          WHERE hash = ${hash}`
    );
    changed();
  }

  static async setArrLink(hash: string, link: ArrLink | null): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET arr_link = ${link ? JSON.stringify(link) : null}
          WHERE hash = ${hash}`
    );
  }

  /** Rows with an arr replacement queued; the state lives in the JSON. */
  static async listPendingArrRepairs(
    limit = 50
  ): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library
          WHERE arr_link IS NOT NULL
          ORDER BY last_used_at DESC LIMIT 500`
    );
    return rows
      .map(fromRow)
      .filter((e) => {
        const state = e.arrLink?.repair?.state;
        return state === 'pending' || state === 'blocklisted';
      })
      .slice(0, Math.max(1, limit));
  }

  static async distinctCategories(): Promise<string[]> {
    const rows = await getDb().query<{ category: string }>(
      sql`SELECT DISTINCT category FROM torrent_library
          WHERE origin = 'qbittorrent' AND category IS NOT NULL`
    );
    return rows.map((r) => r.category);
  }

  static async touch(hash: string): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET last_used_at = ${Date.now()} WHERE hash = ${hash}`
    );
  }

  static async setProtected(hash: string, value: boolean): Promise<void> {
    await getDb().exec(
      sql`UPDATE torrent_library SET protected = ${value ? 1 : 0} WHERE hash = ${hash}`
    );
    changed();
  }

  static async unusedSince(
    before: number,
    limit: number
  ): Promise<TorrentLibraryEntry[]> {
    const rows = await getDb().query<TorrentRow>(
      sql`SELECT ${COLUMNS} FROM torrent_library
          WHERE protected = 0 AND last_used_at < ${before} AND status != 'metadata'
          ORDER BY last_used_at ASC LIMIT ${limit}`
    );
    return rows.map(fromRow);
  }

  static async unprotectedHashes(): Promise<string[]> {
    const rows = await getDb().query<{ hash: string }>(
      sql`SELECT hash FROM torrent_library WHERE protected = 0`
    );
    return rows.map((r) => r.hash);
  }

  static async clearUnprotected(): Promise<void> {
    await getDb().exec(sql`DELETE FROM torrent_library WHERE protected = 0`);
    changed();
  }

  static async remove(hash: string): Promise<boolean> {
    const { rowCount } = await getDb().exec(
      sql`DELETE FROM torrent_library WHERE hash = ${hash}`
    );
    if (rowCount > 0) changed();
    return rowCount > 0;
  }
}
