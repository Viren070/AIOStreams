import { Alert } from '@aiostreams/ui/alert';
import { Card } from '@aiostreams/ui/card';
import { AreaChart, Stat } from '@aiostreams/ui/charts';
import {
  formatBytes,
  formatPercent,
  formatSpeed,
} from '@aiostreams/ui/core/format';
import { DashboardQueryBoundary } from '@/components/shared/dashboard-query-boundary';
import type { UsenetWindow } from '../usenet/queries';
import { fmtBucketLabel } from '../usenet/usenet-activity';
import {
  useTorrentActivity,
  useTorrentLive,
  type TorrentActivity,
  type TorrentActivityRow,
  type TorrentLive,
} from './queries';

export function ratio(up: number, down: number): string {
  return down > 0 ? (up / down).toFixed(2) : '—';
}

function LivePanel({ live }: { live: TorrentLive }) {
  const cache = live.cache;
  return (
    <div className="grid grid-cols-2 page-lg:grid-cols-4 gap-3">
      <Stat
        label="Download speed"
        value={formatSpeed(live.downRate)}
        hint={`${live.connected} peers connected`}
      />
      <Stat
        label="Upload speed"
        value={formatSpeed(live.upRate)}
        hint={`${live.active} of ${live.torrents} torrents active`}
      />
      <Stat
        label="Streams"
        value={String(live.streams)}
        hint="files open now"
      />
      <Stat
        label="Disk cache"
        value={cache ? formatBytes(cache.bytes) : 'off'}
        hint={
          cache
            ? `of ${formatBytes(cache.budget)} · ${cache.torrents} torrents`
            : ''
        }
      />
    </div>
  );
}

function StatsSection({ data }: { data: TorrentActivity }) {
  const t = data.totals;
  const chartData = data.throughput.map((b) => ({
    t: fmtBucketLabel(b.bucketMs, data.window),
    downloaded: b.downloaded,
    uploaded: b.uploaded,
  }));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 page-lg:grid-cols-5 gap-3">
        <Stat label="Downloaded" value={formatBytes(t.downloaded)} />
        <Stat label="Uploaded" value={formatBytes(t.uploaded)} />
        <Stat
          label="Ratio"
          value={ratio(t.uploaded, t.downloaded)}
          hint="uploaded / downloaded"
        />
        <Stat
          label="Wasted"
          value={formatBytes(t.wasted)}
          hint={
            t.downloaded
              ? `${formatPercent(t.wasted / t.downloaded)} of downloaded`
              : ''
          }
        />
        <Stat label="Read from cache" value={formatBytes(t.cacheReads)} />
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
              { key: 'downloaded', label: 'Downloaded', color: 'var(--brand)' },
              { key: 'uploaded', label: 'Uploaded', color: '#06b6d4' },
            ]}
            height={240}
            valueFormatter={(v) => formatBytes(Number(v))}
            yTickFormatter={(v) => formatBytes(Number(v))}
          />
        )}
      </Card>
    </div>
  );
}

function stateOf(t: TorrentActivityRow): string {
  if (t.seeding) return 'Seeding';
  if (t.kept) return 'Downloading';
  return t.parked ? 'Idle' : 'Active';
}

function TorrentTable({ items }: { items: TorrentActivityRow[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-[--muted]">No torrents in the engine.</p>;
  }
  return (
    <div className="overflow-x-auto -mx-4 px-4 page-lg:mx-0 page-lg:px-0">
      <table className="w-full text-sm min-w-[760px]">
        <thead className="text-[--muted] text-xs uppercase">
          <tr
            className="text-left border-b border-[--border]"
            title="Downloaded torrents count all time; the rest count from when the engine started"
          >
            <th className="py-2 pr-3">Torrent</th>
            <th className="py-2 px-3 text-right">Down</th>
            <th className="py-2 px-3 text-right">Up</th>
            <th className="py-2 px-3 text-right">Downloaded</th>
            <th className="py-2 px-3 text-right">Uploaded</th>
            <th className="py-2 px-3 text-right">Ratio</th>
            <th className="py-2 px-3 text-right">Peers</th>
            <th className="py-2 pl-3 text-right">State</th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.hash} className="border-b border-white/5">
              <td className="py-2 pr-3 max-w-[22rem]">
                <div className="truncate font-medium" title={t.name}>
                  {t.name}
                </div>
                {t.size !== null && (
                  <div className="text-xs text-[--muted]">
                    {formatBytes(t.size)}
                  </div>
                )}
              </td>
              <td className="py-2 px-3 text-right tabular-nums">
                {t.downRate ? formatSpeed(t.downRate) : '—'}
              </td>
              <td className="py-2 px-3 text-right tabular-nums">
                {t.upRate ? formatSpeed(t.upRate) : '—'}
              </td>
              <td className="py-2 px-3 text-right tabular-nums">
                {formatBytes(t.downloaded)}
              </td>
              <td className="py-2 px-3 text-right tabular-nums">
                {formatBytes(t.uploaded)}
              </td>
              <td className="py-2 px-3 text-right tabular-nums">
                {ratio(t.uploaded, t.downloaded)}
              </td>
              <td className="py-2 px-3 text-right tabular-nums">
                {t.connected}
                <span className="text-[--muted]"> · {t.seeds} seeds</span>
              </td>
              <td className="py-2 pl-3 text-right text-[--muted]">
                {stateOf(t)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TorrentActivityView({ window }: { window: UsenetWindow }) {
  const live = useTorrentLive();
  const activity = useTorrentActivity(window);
  return (
    <div className="space-y-6">
      {live.data === null && (
        <Alert intent="info" description="The torrent engine isn't running." />
      )}
      {live.data && <LivePanel live={live.data} />}
      <DashboardQueryBoundary
        query={activity}
        errorTitle="Failed to load torrent activity"
      >
        {(d) => <StatsSection data={d} />}
      </DashboardQueryBoundary>
      {live.data && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold mb-3">Torrents</h3>
          <TorrentTable items={live.data.items} />
        </Card>
      )}
    </div>
  );
}
