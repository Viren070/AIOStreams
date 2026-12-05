import { BiChip } from 'react-icons/bi';
import { formatSpeed } from '@aiostreams/ui/core/format';
import type { LiveStats } from '@/app/dashboard/engine/usenet/queries';
import type {
  EngineStatus,
  TorrentOverview,
} from '@/app/dashboard/engine/queries';
import { OverviewCard } from './overview-card';

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[10px] uppercase tracking-wide text-[--muted]">
        {label}
      </dt>
      <dd className="truncate text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * Both engines at a glance: what they move now and how many streams each
 * serves. Provider health is left out: a cold pool reports every provider as
 * offline, which would read as an outage on an instance that is just idle.
 */
export function EngineCard({
  status,
  usenet,
  torrents,
}: {
  status: EngineStatus;
  usenet: LiveStats | undefined;
  torrents: TorrentOverview | undefined;
}) {
  const usenetOn = status.engines.usenet.state !== 'off';
  const torrentsOn = status.engines.torrent.state !== 'off';
  const usenetRate = usenet?.live.currentBytesPerSec ?? 0;
  const torrentRate = torrents?.status?.downRate ?? 0;
  return (
    <OverviewCard
      to="/dashboard/engine/status"
      icon={BiChip}
      title="Engine"
      aside={status.program.running ? 'running' : 'not running'}
    >
      <div>
        <div className="text-2xl font-semibold tabular-nums">
          {formatSpeed(usenetRate + torrentRate)}
        </div>
        <div className="text-xs text-[--muted]">received now</div>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        {usenetOn && (
          <Metric
            label="Usenet"
            value={`${usenet?.live.activeStreams ?? 0} streams · ${formatSpeed(usenetRate)}`}
          />
        )}
        {torrentsOn && (
          <Metric
            label="Torrents"
            value={`${torrents?.status?.streams ?? 0} streams · ${formatSpeed(torrentRate)}`}
          />
        )}
      </dl>
    </OverviewCard>
  );
}
