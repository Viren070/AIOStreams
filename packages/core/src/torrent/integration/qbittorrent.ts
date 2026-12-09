import { posix } from 'node:path';
import {
  TorrentLibraryRepository,
  type TorrentLibraryEntry,
} from '../../db/index.js';
import { sanitizeShareName } from '../../shares/index.js';
import { appConfig, createLogger } from '../../utils/index.js';
import { torrentEngine } from '../engine/host.js';
import type { EngineSwarm } from '../engine/client.js';
import { qbittorrentCategories } from './arr-bridge.js';
import { addTorrentDownload, retireTorrentDownload } from './downloads.js';
import { torrentMagnet } from './library.js';
import { torrentCompletedJobPath } from './share-provider.js';
import type {
  TorrentFile,
  TorrentInfo,
  TorrentState,
} from '../../qbittorrent/api.js';

const logger = createLogger('torrent/qbittorrent');

/**
 * qBittorrent's Web API over the torrent library, so Sonarr, Radarr and the
 * like can use AIOStreams as a torrent download client. A torrent is complete
 * to them once its metadata is in, as any file of it streams on demand; they
 * import from `torrents/completed/` on the share. The HTTP layer (sessions,
 * multipart) lives in the server package.
 */

export const QBITTORRENT_VERSION = 'v5.1.2';
/** 2.11 and up take `stopped` rather than `paused` on add. */
export const QBITTORRENT_API_VERSION = '2.11.4';

export interface QbittorrentRequest {
  /** The method below `/api/v2/`, such as `torrents/info`. */
  method: string;
  /** Query and form fields, one value each. */
  params: Record<string, string>;
  /** `.torrent` files a `torrents/add` uploads. */
  files: Buffer[];
  /** The authenticated AIOSTREAMS_AUTH user, the library `owner`. */
  owner: string;
}

/** A string answers as text, anything else as JSON. */
export interface QbittorrentResult {
  status: number;
  body: unknown;
}

const ok = (body: unknown = ''): QbittorrentResult => ({ status: 200, body });
const notFound = (): QbittorrentResult => ({ status: 404, body: 'Not Found' });
const conflict = (body: string): QbittorrentResult => ({ status: 409, body });

/** Categories created through the API that no download or instance claims yet. */
const created = new Set<string>();

/** A category's folder as the arr sees the share: under its mount when set. */
function savePath(category?: string): string {
  const mountDir = appConfig.arr.mountDir.trim().replace(/[\\/]+$/, '');
  return posix.join(
    mountDir || '/',
    'torrents',
    'completed',
    category ? sanitizeShareName(category) : ''
  );
}

/**
 * Ready torrents are complete to the arr. A kept one seeds until its goals and
 * reports so, since the arr only removes a download that has stopped.
 */
function stateOf(
  entry: TorrentLibraryEntry,
  swarm?: EngineSwarm
): TorrentState {
  if (entry.status === 'metadata') return 'metaDL';
  if (entry.status === 'failed') return 'error';
  if (!entry.kept) return 'stoppedUP';
  if (!swarm) return 'stalledUP';
  return swarm.seeding || !swarm.kept?.completed ? 'uploading' : 'stoppedUP';
}

const unix = (ms: number): number => Math.floor(ms / 1000);

async function swarms(): Promise<Map<string, EngineSwarm>> {
  const engine = await torrentEngine();
  const listed = (await engine?.list().catch(() => [])) ?? [];
  return new Map(
    listed.flatMap((t) => (t.swarm ? [[t.hash, t.swarm] as const] : []))
  );
}

async function info(
  entry: TorrentLibraryEntry,
  swarm?: EngineSwarm
): Promise<TorrentInfo> {
  const ready = entry.status === 'ready';
  const job = ready ? await torrentCompletedJobPath(entry) : undefined;
  const save = savePath(entry.category);
  const content = job
    ? posix.join(savePath(), job.category, job.job)
    : posix.join(save, sanitizeShareName(entry.name) || entry.hash);
  const totals = swarm?.kept ?? swarm;
  const uploaded = totals?.uploaded ?? 0;
  return {
    hash: entry.hash,
    infohash_v1: entry.hash,
    infohash_v2: '',
    name: entry.name,
    magnet_uri: torrentMagnet(entry),
    size: entry.size,
    total_size: entry.size,
    progress: ready ? 1 : 0,
    completed: ready ? entry.size : 0,
    amount_left: ready ? 0 : entry.size,
    downloaded: totals?.downloaded ?? 0,
    uploaded,
    ratio: entry.size > 0 ? uploaded / entry.size : 0,
    dlspeed: swarm?.downRate ?? 0,
    upspeed: swarm?.upRate ?? 0,
    // qBittorrent's "unknown".
    eta: ready ? 0 : 8640000,
    state: stateOf(entry, swarm),
    category: entry.category ?? '',
    tags: '',
    save_path: save,
    content_path: content,
    download_path: '',
    added_on: unix(entry.addedAt),
    completion_on: ready ? unix(entry.addedAt) : -1,
    last_activity: unix(entry.lastUsedAt),
    seeding_time: Math.floor((swarm?.kept?.seededMs ?? 0) / 1000),
    time_active: 0,
    ratio_limit: -2,
    seeding_time_limit: -2,
    inactive_seeding_time_limit: -2,
    max_ratio: -1,
    max_seeding_time: -1,
    num_seeds: swarm?.seeds ?? 0,
    num_leechs: Math.max(0, (swarm?.connected ?? 0) - (swarm?.seeds ?? 0)),
    num_complete: swarm?.seeds ?? 0,
    num_incomplete: 0,
    availability: ready ? 1 : -1,
    private: entry.private,
    priority: 0,
    dl_limit: -1,
    up_limit: -1,
    seq_dl: false,
    f_l_piece_prio: false,
    force_start: false,
    super_seeding: false,
    auto_tmm: false,
    tracker: '',
  };
}

/** `a|b|c`, or `all` for every one. */
function hashList(value: string | undefined): string[] | 'all' {
  if (!value || value === 'all') return 'all';
  return value
    .split('|')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

async function listed(
  params: Record<string, string>
): Promise<TorrentLibraryEntry[]> {
  let entries = await TorrentLibraryRepository.listDownloads();
  const hashes = hashList(params.hashes);
  if (hashes !== 'all')
    entries = entries.filter((e) => hashes.includes(e.hash));
  if ('category' in params) {
    entries = entries.filter((e) => (e.category ?? '') === params.category);
  }
  switch (params.filter) {
    case 'downloading':
    case 'stalled_downloading':
      return entries.filter((e) => e.status === 'metadata');
    case 'completed':
    case 'seeding':
    case 'stopped':
    case 'paused':
      return entries.filter((e) => e.status === 'ready');
    case 'errored':
      return entries.filter((e) => e.status === 'failed');
    default:
      return entries;
  }
}

async function torrentsInfo(params: Record<string, string>) {
  const [entries, live] = await Promise.all([listed(params), swarms()]);
  const offset = Math.max(0, Number(params.offset) || 0);
  const limit = Number(params.limit) > 0 ? Number(params.limit) : undefined;
  const page = entries.slice(offset, limit ? offset + limit : undefined);
  return Promise.all(page.map((e) => info(e, live.get(e.hash))));
}

async function categories(): Promise<Record<string, unknown>> {
  const names = new Set([...(await qbittorrentCategories()), ...created]);
  return Object.fromEntries(
    [...names].map((name) => [name, { name, savePath: savePath(name) }])
  );
}

/** One handed-over torrent, hidden ones too: the arr may still ask after them. */
async function handedOver(
  hash: string | undefined
): Promise<TorrentLibraryEntry | undefined> {
  if (!hash) return undefined;
  const entry = await TorrentLibraryRepository.get(hash.toLowerCase());
  return entry?.origin === 'qbittorrent' ? entry : undefined;
}

async function add(req: QbittorrentRequest): Promise<QbittorrentResult> {
  const category = req.params.category?.trim() || undefined;
  const links = (req.params.urls ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const inputs = [
    ...links.map((link) => ({ link })),
    ...req.files.map((file) => ({ file })),
  ];
  if (inputs.length === 0) return { status: 415, body: 'Fails.' };
  let failed = 0;
  for (const input of inputs) {
    try {
      await addTorrentDownload({
        ...input,
        origin: 'qbittorrent',
        category,
        owner: req.owner,
      });
    } catch (err) {
      failed++;
      logger.warn(
        { err: (err as Error)?.message, category },
        'a torrent the arr sent could not be added'
      );
    }
  }
  return failed === inputs.length ? { status: 415, body: 'Fails.' } : ok('Ok.');
}

/** The handed-over torrents a `hashes` field names. */
async function named(
  value: string | undefined
): Promise<TorrentLibraryEntry[]> {
  const hashes = hashList(value);
  if (hashes === 'all') return TorrentLibraryRepository.listDownloads();
  const entries = await Promise.all(hashes.map(handedOver));
  return entries.filter((e): e is TorrentLibraryEntry => !!e);
}

async function remove(params: Record<string, string>): Promise<void> {
  const deleteFiles = params.deleteFiles === 'true';
  for (const entry of await named(params.hashes)) {
    await retireTorrentDownload(entry.hash, { deleteFiles });
  }
}

async function transferInfo() {
  const engine = await torrentEngine();
  const status = await engine?.status().catch(() => undefined);
  return {
    connection_status: status ? 'connected' : 'disconnected',
    dl_info_speed: status?.downRate ?? 0,
    up_info_speed: status?.upRate ?? 0,
    dl_info_data: 0,
    up_info_data: 0,
    dl_rate_limit: 0,
    up_rate_limit: 0,
    dht_nodes: 0,
  };
}

/**
 * The client's settings as the arrs read them: no queueing, and a global
 * ratio of 0 that only stops a download, so a stopped one counts as done
 * seeding and the arr removes it once imported.
 */
function preferences() {
  return {
    save_path: savePath(),
    temp_path_enabled: false,
    create_subfolder_enabled: true,
    torrent_content_layout: 'Original',
    auto_tmm_enabled: false,
    queueing_enabled: false,
    max_ratio_enabled: true,
    max_ratio: 0,
    max_ratio_act: 0,
    max_seeding_time_enabled: false,
    max_seeding_time: -1,
    max_inactive_seeding_time_enabled: false,
    max_inactive_seeding_time: -1,
    dht: true,
    pex: true,
    lsd: false,
  };
}

/** Methods that change what a real client would do, and nothing here. */
const ACCEPTED = new Set([
  'app/setPreferences',
  'torrents/setShareLimits',
  'torrents/setForceStart',
  'torrents/stop',
  'torrents/start',
  'torrents/pause',
  'torrents/resume',
  'torrents/recheck',
  'torrents/reannounce',
  'torrents/editCategory',
  'torrents/createTags',
  'torrents/deleteTags',
  'torrents/addTags',
  'torrents/removeTags',
  'torrents/setSuperSeeding',
  'torrents/setAutoManagement',
  'torrents/toggleSequentialDownload',
  'torrents/toggleFirstLastPiecePrio',
  'torrents/setDownloadLimit',
  'torrents/setUploadLimit',
]);

export async function handleQbittorrentRequest(
  req: QbittorrentRequest
): Promise<QbittorrentResult> {
  const { method, params } = req;
  if (ACCEPTED.has(method)) return ok();
  switch (method) {
    case 'app/version':
      return ok(QBITTORRENT_VERSION);
    case 'app/webapiVersion':
      return ok(QBITTORRENT_API_VERSION);
    case 'app/buildInfo':
      return ok({ qt: '6.8.2', libtorrent: '2.0.11.0', bitness: 64 });
    case 'app/preferences':
      return ok(preferences());
    case 'app/defaultSavePath':
      return ok(savePath());
    case 'transfer/info':
      return ok(await transferInfo());
    case 'torrents/info':
      return ok(await torrentsInfo(params));
    case 'torrents/properties': {
      const entry = await handedOver(params.hash);
      if (!entry) return notFound();
      const torrent = await info(entry);
      return ok({
        ...torrent,
        addition_date: torrent.added_on,
        completion_date: torrent.completion_on,
        total_downloaded: torrent.downloaded,
        total_uploaded: torrent.uploaded,
        share_ratio: torrent.ratio,
      });
    }
    case 'torrents/files': {
      const entry = await handedOver(params.hash);
      if (!entry) return notFound();
      const job = await torrentCompletedJobPath(entry);
      const folder = job?.job ?? sanitizeShareName(entry.name);
      return ok(
        entry.files.map((f): TorrentFile => ({
          index: f.index,
          name: posix.join(folder, posix.basename(f.path)),
          size: f.size,
          progress: entry.status === 'ready' ? 1 : 0,
          priority: 1,
          is_seed: entry.status === 'ready',
          availability: 1,
        }))
      );
    }
    case 'torrents/trackers':
    case 'torrents/webseeds':
    case 'torrents/tags':
      return ok([]);
    case 'torrents/add':
      return add(req);
    case 'torrents/delete':
      await remove(params);
      return ok();
    case 'torrents/categories':
      return ok(await categories());
    case 'torrents/createCategory': {
      const name = params.category?.trim();
      if (!name) return { status: 400, body: 'Invalid category name' };
      created.add(name);
      return ok();
    }
    case 'torrents/removeCategories':
      for (const name of (params.categories ?? '').split('\n')) {
        created.delete(name.trim());
      }
      return ok();
    case 'torrents/setCategory': {
      const entries = await named(params.hashes);
      await TorrentLibraryRepository.setCategory(
        entries.map((e) => e.hash),
        params.category?.trim() || undefined
      );
      return ok();
    }
    case 'torrents/topPrio':
    case 'torrents/bottomPrio':
    case 'torrents/increasePrio':
    case 'torrents/decreasePrio':
      return conflict('Torrent queueing must be enabled');
    case 'sync/maindata': {
      const [entries, live, cats, server] = await Promise.all([
        TorrentLibraryRepository.listDownloads(),
        swarms(),
        categories(),
        transferInfo(),
      ]);
      const torrents = await Promise.all(
        entries.map(async (e) => [e.hash, await info(e, live.get(e.hash))])
      );
      return ok({
        rid: (Number(params.rid) || 0) + 1,
        full_update: true,
        torrents: Object.fromEntries(torrents),
        categories: cats,
        tags: [],
        server_state: server,
      });
    }
    default:
      return notFound();
  }
}
