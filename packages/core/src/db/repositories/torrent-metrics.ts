import { getDb } from '../db.js';
import { sql } from '../sql.js';

export interface TorrentTraffic {
  downloaded: number;
  uploaded: number;
  wasted: number;
  cacheReads: number;
}

export interface TorrentTrafficBucket extends TorrentTraffic {
  bucketMs: number;
}

interface TrafficRow {
  downloaded: number | string | null;
  uploaded: number | string | null;
  wasted: number | string | null;
  cache_reads: number | string | null;
  [k: string]: unknown;
}

const HOUR_MS = 3_600_000;

function traffic(r: TrafficRow | undefined): TorrentTraffic {
  return {
    downloaded: Number(r?.downloaded ?? 0),
    uploaded: Number(r?.uploaded ?? 0),
    wasted: Number(r?.wasted ?? 0),
    cacheReads: Number(r?.cache_reads ?? 0),
  };
}

/** The torrent engine's traffic by the hour, drained from its counters. */
export class TorrentMetricsRepository {
  static async add(delta: TorrentTraffic, atMs = Date.now()): Promise<void> {
    if (
      !delta.downloaded &&
      !delta.uploaded &&
      !delta.wasted &&
      !delta.cacheReads
    ) {
      return;
    }
    const hourMs = atMs - (atMs % HOUR_MS);
    await getDb().exec(
      sql`INSERT INTO torrent_metrics (hour_ms, downloaded, uploaded, wasted, cache_reads)
          VALUES (${hourMs}, ${delta.downloaded}, ${delta.uploaded}, ${delta.wasted}, ${delta.cacheReads})
          ON CONFLICT(hour_ms) DO UPDATE SET
            downloaded = torrent_metrics.downloaded + EXCLUDED.downloaded,
            uploaded = torrent_metrics.uploaded + EXCLUDED.uploaded,
            wasted = torrent_metrics.wasted + EXCLUDED.wasted,
            cache_reads = torrent_metrics.cache_reads + EXCLUDED.cache_reads`
    );
  }

  static async total(sinceMs: number): Promise<TorrentTraffic> {
    const row = await getDb().maybeOne<TrafficRow>(
      sql`SELECT SUM(downloaded) AS downloaded, SUM(uploaded) AS uploaded,
                 SUM(wasted) AS wasted, SUM(cache_reads) AS cache_reads
            FROM torrent_metrics WHERE hour_ms >= ${sinceMs}`
    );
    return traffic(row ?? undefined);
  }

  static async timeSeries(
    sinceMs: number,
    bucketMs: number
  ): Promise<TorrentTrafficBucket[]> {
    const rows = await getDb().query<TrafficRow & { bucket_ms: number }>(
      sql`SELECT (hour_ms - (hour_ms % ${bucketMs})) AS bucket_ms,
                 SUM(downloaded) AS downloaded, SUM(uploaded) AS uploaded,
                 SUM(wasted) AS wasted, SUM(cache_reads) AS cache_reads
            FROM torrent_metrics
           WHERE hour_ms >= ${sinceMs}
           GROUP BY bucket_ms
           ORDER BY bucket_ms ASC`
    );
    return rows.map((r) => ({
      bucketMs: Number(r.bucket_ms),
      ...traffic(r),
    }));
  }

  static async firstHour(): Promise<number | undefined> {
    const row = await getDb().maybeOne<{ hour_ms: number | string | null }>(
      sql`SELECT MIN(hour_ms) AS hour_ms FROM torrent_metrics`
    );
    return row?.hour_ms == null ? undefined : Number(row.hour_ms);
  }

  static async pruneOlderThan(cutoffMs: number): Promise<number> {
    const res = await getDb().exec(
      sql`DELETE FROM torrent_metrics WHERE hour_ms < ${cutoffMs}`
    );
    return res.rowCount ?? 0;
  }
}
