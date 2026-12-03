import {
  Cache,
  appConfig,
  constants,
  createLogger,
} from '../../utils/index.js';
import type { ParsedStream } from '../../db/schemas.js';
import { torrentEngine } from '../engine/host.js';
import type { TorrentSource } from '../engine/client.js';

const logger = createLogger('torrent');

const COUNTED_FOR = 3600;
const UNANSWERED_FOR = 600;
/** How long a request waits for trackers; most answer well within it. */
const WITHIN = 1000;

export interface Seeders {
  seeders: number | null;
  /** How it last went when played here. */
  last: string | null;
}

function counts() {
  return Cache.getInstance<string, Seeders>(
    'torrent:seeders',
    100_000,
    appConfig.bootstrap.redisUri ? 'redis' : 'memory'
  );
}

/** What trackers report of each torrent, shared across the instance for an hour. */
export async function trackerCounts(
  torrents: TorrentSource[]
): Promise<Map<string, Seeders>> {
  const found = new Map<string, Seeders>();
  const engine = await torrentEngine();
  if (!engine || torrents.length === 0) return found;
  const byHash = new Map<string, TorrentSource>();
  for (const t of torrents) byHash.set(t.source.toLowerCase(), t);
  const hashes = [...byHash.keys()];
  const cached = await counts().getMany(hashes);
  const missing: TorrentSource[] = [];
  hashes.forEach((hash, i) => {
    const hit = cached[i];
    if (hit) found.set(hash, hit);
    else missing.push({ ...byHash.get(hash)!, source: hash });
  });
  if (missing.length === 0) return found;
  const scraped = await engine.scrape(missing, WITHIN).catch((err) => {
    logger.warn({ err: (err as Error).message }, 'torrent scrape failed');
    return undefined;
  });
  if (!scraped) return found;
  for (const { source: hash } of missing) {
    const s = scraped[hash];
    const value = { seeders: s?.seeders ?? null, last: s?.last ?? null };
    found.set(hash, value);
    void counts().set(
      hash,
      value,
      value.seeders === null ? UNANSWERED_FOR : COUNTED_FOR
    );
  }
  return found;
}

/**
 * Torrents whose playing depends on their swarm get its current seeder count.
 * Never rejects, so callers can start it early and await it later.
 */
export async function applyLiveSeeders(streams: ParsedStream[]): Promise<void> {
  if (!appConfig.torrent.enabled || !appConfig.torrent.liveSeeders) return;
  const wanted = streams.filter(
    (s) =>
      s.torrent?.infoHash &&
      !s.torrent.private &&
      (s.type === 'p2p' ||
        s.service?.cached === false ||
        s.service?.id === constants.AIOSTREAMS_SERVICE)
  );
  if (wanted.length === 0) return;
  const found = await trackerCounts(
    wanted.map((s) => ({
      source: s.torrent!.infoHash!,
      sources: s.torrent!.sources,
    }))
  ).catch((err) => {
    logger.warn({ err }, 'live seeder counts failed');
    return new Map<string, Seeders>();
  });
  for (const s of wanted) {
    const seeders = found.get(s.torrent!.infoHash!.toLowerCase())?.seeders;
    if (seeders != null) s.torrent!.seeders = seeders;
  }
}
