import { Card } from '@aiostreams/ui/card';
import { AreaChart, Stat } from '@aiostreams/ui/charts';
import { formatBytes, formatSpeed } from '@aiostreams/ui/core/format';
import {
  useUsenetLive,
  useUsenetStats,
  type UsenetWindow,
} from '../usenet/queries';
import { fmtBucketLabel } from '../usenet/usenet-activity';
import { useTorrentActivity, useTorrentLive } from './queries';
import { ratio } from './torrent-activity';

const split = (usenet: string, torrents: string) =>
  `usenet ${usenet} · torrents ${torrents}`;

/** Both engines together: speeds now, traffic over the window, and caches. */
export function AllActivity({ window }: { window: UsenetWindow }) {
  const usenetLive = useUsenetLive().data;
  const usenet = useUsenetStats(window).data;
  const torrentLive = useTorrentLive().data;
  const torrent = useTorrentActivity(window).data;

  const usenetSpeed = usenetLive?.live.currentBytesPerSec ?? 0;
  const torrentSpeed = torrentLive?.downRate ?? 0;
  const usenetBytes = usenet?.totals.bytes ?? 0;
  const torrentBytes = torrent?.totals.downloaded ?? 0;
  const uploaded = torrent?.totals.uploaded ?? 0;
  const usenetCache = usenetLive?.cache.diskBytes ?? 0;
  const torrentCache = torrentLive?.cache?.bytes ?? 0;

  const buckets = new Map<
    number,
    { usenet: number; torrents: number; uploaded: number }
  >();
  for (const b of usenet?.throughput ?? []) {
    buckets.set(b.bucketMs, { usenet: b.bytes, torrents: 0, uploaded: 0 });
  }
  for (const b of torrent?.throughput ?? []) {
    const row = buckets.get(b.bucketMs) ?? {
      usenet: 0,
      torrents: 0,
      uploaded: 0,
    };
    buckets.set(b.bucketMs, {
      ...row,
      torrents: b.downloaded,
      uploaded: b.uploaded,
    });
  }
  const chartData = [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([ms, row]) => ({ t: fmtBucketLabel(ms, window), ...row }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 page-lg:grid-cols-5 gap-3">
        <Stat
          label="Download speed"
          value={formatSpeed(usenetSpeed + torrentSpeed)}
          hint={split(formatSpeed(usenetSpeed), formatSpeed(torrentSpeed))}
        />
        <Stat
          label="Upload speed"
          value={formatSpeed(torrentLive?.upRate ?? 0)}
          hint="torrents"
        />
        <Stat
          label="Downloaded"
          value={formatBytes(usenetBytes + torrentBytes)}
          hint={split(formatBytes(usenetBytes), formatBytes(torrentBytes))}
        />
        <Stat
          label="Uploaded"
          value={formatBytes(uploaded)}
          hint={`torrent ratio ${ratio(uploaded, torrentBytes)}`}
        />
        <Stat
          label="Disk caches"
          value={formatBytes(usenetCache + torrentCache)}
          hint={split(formatBytes(usenetCache), formatBytes(torrentCache))}
        />
      </div>
      <Card className="p-4">
        <h3 className="text-sm font-semibold mb-3">Traffic</h3>
        {chartData.length === 0 ? (
          <p className="text-sm text-[--muted]">No data for this window yet.</p>
        ) : (
          <AreaChart
            data={chartData}
            xKey="t"
            series={[
              { key: 'usenet', label: 'Usenet', color: 'var(--brand)' },
              { key: 'torrents', label: 'Torrents', color: '#a855f7' },
              { key: 'uploaded', label: 'Uploaded', color: '#06b6d4' },
            ]}
            height={260}
            valueFormatter={(v) => formatBytes(Number(v))}
            yTickFormatter={(v) => formatBytes(Number(v))}
          />
        )}
      </Card>
    </div>
  );
}
