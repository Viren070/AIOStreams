import { createLogger } from '../logging/logger.js';
import {
  getDb,
  join,
  raw,
  sql,
  MediaInfoRepository,
  ReleaseBlocklistRepository,
  TorrentLibraryRepository,
  UsenetLibraryRepository,
  type SqlFragment,
  type TorrentLibraryEntry,
  type TorrentLibraryStatus,
  type UsenetLibraryEntry,
  type UsenetLibraryStatus,
} from '../db/index.js';
import type { ArrLink } from '../arr/types.js';
import { featureFiles } from '../debrid/utils.js';
import { blocklistEvalOptions } from '../release-blocklist/index.js';
import { nzbContentKey, torrentKey } from '../release-blocklist/keys.js';
import { runningTorrentEngine } from '../torrent/engine/host.js';
import type { EngineSwarm } from '../torrent/engine/client.js';
import { torrentFiles, torrentMagnet } from '../torrent/integration/library.js';
import {
  runningUsenetEngine,
  type EngineRepair,
} from '../usenet/engine/index.js';
import { rebuildState } from '../usenet/integration/rebuild.js';

/**
 * The engine's library: usenet releases and torrents in one list, paged and
 * sorted across both tables, with each kind's own details alongside.
 */

const logger = createLogger('engine/library');

export type EngineLibraryKind = 'usenet' | 'torrent';

/** One lifecycle for both kinds; each maps its own statuses onto it. */
export type EngineLibraryState =
  'queued' | 'active' | 'ready' | 'degraded' | 'failed';

/** `arr` is a download client's: SABnzbd for usenet, qBittorrent for torrents. */
export type EngineLibraryOrigin = 'playback' | 'dashboard' | 'arr';

export type EngineLibrarySort = 'activity' | 'added' | 'name' | 'size';

export interface EngineLibraryQuery {
  kind?: EngineLibraryKind;
  states?: EngineLibraryState[];
  origins?: EngineLibraryOrigin[];
  /** Case-insensitive substring of the name. */
  search?: string;
  sort?: EngineLibrarySort;
  dir?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

interface LibraryItemBase {
  /** The NZB's content hash or the torrent's info hash. */
  id: string;
  name: string;
  /** Bytes; 0 until known. */
  size: number;
  state: EngineLibraryState;
  origin: EngineLibraryOrigin;
  failReason?: string;
  owner?: string;
  category?: string;
  /** Epoch ms. */
  addedAt: number;
  lastUsedAt: number;
  /** The arr imported it and took it off its queue. */
  hidden: boolean;
  protected: boolean;
  arrLink?: ArrLink;
  files: number;
  /** Its video files that get probed, and how many have media info. */
  probeableFiles: number;
  probedFiles: number;
  /** Every blocklist key it is known by. */
  releaseKeys: string[];
  blocked: boolean;
}

export interface UsenetLibraryItem extends LibraryItemBase {
  kind: 'usenet';
  usenet: Omit<UsenetLibraryEntry, 'files'> & {
    /** A rebuild from its PAR2 set that is waiting, running or just ended. */
    rebuild?: EngineRepair;
  };
}

export interface TorrentLibraryItem extends LibraryItemBase {
  kind: 'torrent';
  torrent: {
    private: boolean;
    kept: boolean;
    magnet: string;
    /** What the engine reports of it, while it has it. */
    swarm?: EngineSwarm;
  };
}

export type EngineLibraryItem = UsenetLibraryItem | TorrentLibraryItem;

export interface EngineLibraryPage {
  items: EngineLibraryItem[];
  total: number;
}

const USENET_STATES: Record<UsenetLibraryStatus, EngineLibraryState> = {
  queued: 'queued',
  inspecting: 'active',
  streaming: 'active',
  available: 'ready',
  degraded: 'degraded',
  failed: 'failed',
};

const TORRENT_STATES: Record<TorrentLibraryStatus, EngineLibraryState> = {
  metadata: 'active',
  ready: 'ready',
  failed: 'failed',
};

/** The table's statuses in the given states; null when every one is wanted. */
function statusesIn<S extends string>(
  states: Record<S, EngineLibraryState>,
  wanted: EngineLibraryState[] | undefined
): S[] | null {
  if (!wanted?.length) return null;
  return (Object.keys(states) as S[]).filter((s) => wanted.includes(states[s]));
}

const SORT_COLUMNS: Record<EngineLibrarySort, string> = {
  activity: 'last_used_at',
  added: 'added_at',
  name: 'name',
  size: 'size',
};

interface Branch {
  kind: EngineLibraryKind;
  from: SqlFragment;
  where: SqlFragment[];
}

/**
 * Each table's rows that pass the filters, as a branch of one UNION, or
 * undefined when its kind is filtered out. Legacy usenet rows have no origin
 * and take it from how they were added.
 */
function branches(query: EngineLibraryQuery): Branch[] {
  const out: Branch[] = [];
  const search = query.search?.trim().toLowerCase();
  const nameLike = search ? sql`LOWER(name) LIKE ${`%${search}%`}` : undefined;
  const origins = query.origins?.length ? query.origins : null;

  const usenetStatuses = statusesIn(USENET_STATES, query.states);
  if (query.kind !== 'torrent' && usenetStatuses?.length !== 0) {
    const where: SqlFragment[] = [];
    if (usenetStatuses) {
      where.push(
        sql`status IN (${join(usenetStatuses.map((s) => sql`${s}`))})`
      );
    }
    if (nameLike) where.push(nameLike);
    if (origins) {
      const values = origins.map((o) => (o === 'arr' ? 'sabnzbd' : o));
      where.push(
        sql`COALESCE(origin, CASE WHEN source = 'manual' THEN 'dashboard' ELSE 'playback' END)
            IN (${join(values.map((o) => sql`${o}`))})`
      );
    }
    out.push({
      kind: 'usenet',
      from: sql`SELECT 'usenet' AS kind, nzb_hash AS id, COALESCE(name, nzb_hash) AS name,
                       COALESCE(size, 0) AS size, added_at, last_used_at
                FROM usenet_library`,
      where,
    });
  }

  const torrentStatuses = statusesIn(TORRENT_STATES, query.states);
  if (query.kind !== 'usenet' && torrentStatuses?.length !== 0) {
    const where: SqlFragment[] = [];
    if (torrentStatuses) {
      where.push(
        sql`status IN (${join(torrentStatuses.map((s) => sql`${s}`))})`
      );
    }
    if (nameLike) where.push(nameLike);
    if (origins) {
      const values = origins.map((o) => (o === 'arr' ? 'qbittorrent' : o));
      where.push(sql`origin IN (${join(values.map((o) => sql`${o}`))})`);
    }
    out.push({
      kind: 'torrent',
      from: sql`SELECT 'torrent' AS kind, hash AS id, name, size, added_at, last_used_at
                FROM torrent_library`,
      where,
    });
  }
  return out;
}

function whereOf(branch: Branch): SqlFragment {
  return branch.where.length
    ? sql`${branch.from} WHERE ${join(branch.where, ' AND ')}`
    : branch.from;
}

/** One page of the library, in the asked order across both kinds. */
export async function listEngineLibrary(
  query: EngineLibraryQuery = {}
): Promise<EngineLibraryPage> {
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
  const offset = Math.max(query.offset ?? 0, 0);
  const parts = branches(query);
  if (parts.length === 0) return { items: [], total: 0 };

  // Both come from allow-lists, so `raw` is safe.
  const column = SORT_COLUMNS[query.sort ?? 'activity'] ?? 'last_used_at';
  const dir = query.dir === 'asc' ? 'ASC' : 'DESC';
  const union = join(parts.map(whereOf), ' UNION ALL ');
  const [page, counts] = await Promise.all([
    getDb().query<{ kind: EngineLibraryKind; id: string }>(
      sql`SELECT kind, id FROM (${union}) AS items
          ${raw(`ORDER BY ${column} ${dir}, id ASC`)}
          LIMIT ${limit} OFFSET ${offset}`
    ),
    Promise.all(
      parts.map((part) =>
        getDb().maybeOne<{ count: number | string }>(
          sql`SELECT COUNT(*) AS count FROM (${whereOf(part)}) AS items`
        )
      )
    ),
  ]);
  const total = counts.reduce((sum, row) => sum + Number(row?.count ?? 0), 0);

  const ids = (kind: EngineLibraryKind) =>
    page.filter((row) => row.kind === kind).map((row) => row.id);
  const [usenet, torrents] = await Promise.all([
    UsenetLibraryRepository.getMany(ids('usenet')),
    TorrentLibraryRepository.getMany(ids('torrent')),
  ]);
  const items = await annotate(
    page.flatMap((row): EngineLibraryItem[] => {
      if (row.kind === 'usenet') {
        const entry = usenet.get(row.id);
        return entry ? [usenetItem(entry)] : [];
      }
      const entry = torrents.get(row.id);
      return entry ? [torrentItem(entry)] : [];
    })
  );
  return { items, total };
}

/** Whether an item stays until someone deletes it; false when there's no such item. */
export async function setLibraryProtected(
  kind: EngineLibraryKind,
  id: string,
  value: boolean
): Promise<boolean> {
  if (kind === 'usenet') {
    const resolved = await UsenetLibraryRepository.getResolved(id);
    if (!resolved) return false;
    await UsenetLibraryRepository.setProtected(resolved.entry.nzbHash, value);
    return true;
  }
  const entry = await TorrentLibraryRepository.get(id.toLowerCase());
  if (!entry) return false;
  await TorrentLibraryRepository.setProtected(entry.hash, value);
  return true;
}

export type EngineLibraryCounts = Record<
  EngineLibraryKind,
  { total: number; importing: number }
>;

/** How many items each kind has, and how many of them are importing now. */
export async function countEngineLibrary(): Promise<EngineLibraryCounts> {
  type Row = { status: string; count: number | string };
  const [usenet, torrent] = await Promise.all([
    getDb().query<Row>(
      sql`SELECT status, COUNT(*) AS count FROM usenet_library GROUP BY status`
    ),
    getDb().query<Row>(
      sql`SELECT status, COUNT(*) AS count FROM torrent_library GROUP BY status`
    ),
  ]);
  const count = <S extends string>(
    rows: Row[],
    states: Record<S, EngineLibraryState>
  ) => ({
    total: rows.reduce((sum, row) => sum + Number(row.count), 0),
    importing: rows
      .filter((row) => states[row.status as S] === 'active')
      .reduce((sum, row) => sum + Number(row.count), 0),
  });
  return {
    usenet: count(usenet, USENET_STATES),
    torrent: count(torrent, TORRENT_STATES),
  };
}

export interface EngineDisk {
  /** Null while that engine isn't running. */
  usenet: { cache: number; nzbs: number; rebuilt: number } | null;
  torrent: { cache: number; downloads: number; metadata: number } | null;
}

export async function engineDisk(): Promise<EngineDisk> {
  const [usenet, torrent] = await Promise.all([
    runningUsenetEngine()
      ?.disk()
      .catch(() => null) ?? null,
    runningTorrentEngine()
      ?.disk()
      .catch(() => null) ?? null,
  ]);
  return { usenet, torrent };
}

function usenetItem(entry: UsenetLibraryEntry): UsenetLibraryItem {
  const { files, ...rest } = entry;
  const exact = nzbContentKey(entry.nzbHash);
  return {
    kind: 'usenet',
    id: entry.nzbHash,
    name: entry.name ?? entry.nzbHash,
    size: entry.size ?? 0,
    state: USENET_STATES[entry.status],
    origin: entry.origin === 'sabnzbd' ? 'arr' : entry.origin,
    failReason: entry.failReason,
    owner: entry.owner,
    category: entry.category,
    addedAt: entry.addedAt,
    lastUsedAt: entry.lastUsedAt,
    hidden: !!entry.hiddenAt,
    protected: entry.protected,
    arrLink: entry.arrLink,
    files: files.length,
    probeableFiles: featureFiles(files).length,
    probedFiles: 0,
    releaseKeys: [entry.releaseKey, exact].filter((k): k is string => !!k),
    blocked: false,
    usenet: { ...rest, rebuild: rebuildState(entry.nzbHash) },
  };
}

function torrentItem(entry: TorrentLibraryEntry): TorrentLibraryItem {
  const key = torrentKey(entry.hash);
  return {
    kind: 'torrent',
    id: entry.hash,
    name: entry.name,
    size: entry.size,
    state: TORRENT_STATES[entry.status],
    origin: entry.origin === 'qbittorrent' ? 'arr' : entry.origin,
    failReason: entry.failReason,
    owner: entry.owner,
    category: entry.category,
    addedAt: entry.addedAt,
    lastUsedAt: entry.lastUsedAt,
    hidden: !!entry.hiddenAt,
    protected: entry.protected,
    arrLink: entry.arrLink,
    files: entry.files.length,
    probeableFiles: featureFiles(torrentFiles(entry.files)).length,
    probedFiles: 0,
    releaseKeys: key ? [key] : [],
    blocked: false,
    torrent: {
      private: entry.private,
      kept: entry.kept,
      magnet: torrentMagnet(entry),
    },
  };
}

/**
 * What the page's items need from elsewhere: blocklist verdicts, media info
 * counts and the engine's swarms. Each is best-effort; a failure leaves its
 * defaults.
 */
async function annotate(
  items: EngineLibraryItem[]
): Promise<EngineLibraryItem[]> {
  const keys = [...new Set(items.flatMap((item) => item.releaseKeys))];
  const hasTorrents = items.some((item) => item.kind === 'torrent');
  const [verdicts, probed, swarms] = await Promise.all([
    keys.length
      ? ReleaseBlocklistRepository.evaluateKeys(
          keys,
          blocklistEvalOptions()
        ).catch((err) => {
          logger.warn({ err }, 'blocklist annotation of the library failed');
          return undefined;
        })
      : undefined,
    MediaInfoRepository.countByRelease(
      items.map((item) =>
        item.kind === 'usenet' ? `nh1:${item.id}` : `btih:${item.id}`
      )
    ).catch((err) => {
      logger.warn({ err }, 'media info annotation of the library failed');
      return new Map<string, number>();
    }),
    hasTorrents ? torrentSwarms() : new Map<string, EngineSwarm>(),
  ]);
  for (const item of items) {
    item.blocked = item.releaseKeys.some((k) => verdicts?.get(k)?.filtered);
    item.probedFiles =
      probed.get(
        item.kind === 'usenet' ? `nh1:${item.id}` : `btih:${item.id}`
      ) ?? 0;
    if (item.kind === 'torrent') item.torrent.swarm = swarms.get(item.id);
  }
  return items;
}

async function torrentSwarms(): Promise<Map<string, EngineSwarm>> {
  const engine = runningTorrentEngine();
  const listed = (await engine?.list().catch(() => [])) ?? [];
  return new Map(
    listed.flatMap((t) => (t.swarm ? [[t.hash, t.swarm] as const] : []))
  );
}
