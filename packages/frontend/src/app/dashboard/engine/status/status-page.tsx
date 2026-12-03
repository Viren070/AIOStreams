import type { ElementType, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  BiBarChartAlt2,
  BiChip,
  BiCloudDownload,
  BiCog,
  BiCopy,
  BiGlobe,
  BiLibrary,
  BiLoaderAlt,
  BiMagnet,
  BiPlug,
  BiTransferAlt,
} from 'react-icons/bi';
import { Card } from '@aiostreams/ui/card';
import { IconButton } from '@aiostreams/ui/button';
import { Popover } from '@aiostreams/ui/popover';
import { cn } from '@aiostreams/ui/core/styling';
import { copyToClipboard } from '@aiostreams/ui/utils/clipboard';
import {
  formatBytes,
  formatDuration,
  formatSpeed,
} from '@aiostreams/ui/core/format';
import { useUsenetLive } from '../usenet/queries';
import { timeAgo } from '../usenet/usenet-activity';
import { useArrInstances } from '@/app/dashboard/settings/queries';
import { useSystemStream } from '@/app/dashboard/system/use-system';
import { useConfigValue } from '@/app/dashboard/settings/_components/use-config-value';
import {
  useEngineStatus,
  useTorrentOverview,
  type EngineRoute,
  type EngineRouteFailure,
  type EngineRouteLive,
  type EngineRunState,
  type EngineStatus,
} from '../queries';
import { MountCard } from './mount-card';

const RUN_LABEL: Record<EngineRunState['state'], string> = {
  off: 'Off',
  stopped: 'Not running',
  running: 'Running',
  failed: 'Failed',
};

const RUN_TONE: Record<EngineRunState['state'], string> = {
  off: 'bg-[--subtle] text-[--muted]',
  stopped: 'bg-[--subtle] text-[--muted]',
  running: 'bg-emerald-500/15 text-emerald-500',
  failed: 'bg-red-400/15 text-red-400',
};

function Pill({
  state,
  className,
}: {
  state: EngineRunState['state'];
  className?: string;
}) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium',
        RUN_TONE[state],
        className
      )}
    >
      {RUN_LABEL[state]}
    </span>
  );
}

function Reading({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[10px] uppercase tracking-wide text-[--muted]">
        {label}
      </dt>
      <dd className="truncate text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function ProgramCard({ status }: { status: EngineStatus | undefined }) {
  const program = status?.program;
  const info = program?.info;
  const usage = useSystemStream().metrics?.engine;
  return (
    <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <div className="flex items-center gap-2">
        <BiChip className="text-[--muted]" />
        <span className="font-semibold">Engine program</span>
      </div>
      <Pill
        className="ml-auto page-sm:order-last page-sm:ml-0"
        state={
          program?.running ? 'running' : program?.error ? 'failed' : 'stopped'
        }
      />
      {program?.running ? (
        <dl className="grid w-full grid-cols-3 gap-3 page-sm:w-auto page-sm:min-w-0 page-sm:flex-1 page-sm:grid-cols-5">
          <Reading label="Version" value={info?.version ?? '—'} />
          <Reading
            label="Up"
            value={info ? formatDuration(info.uptimeMs / 1000) : '—'}
          />
          <Reading label="CPU" value={usage ? `${usage.cpu}%` : '—'} />
          <Reading
            label="Memory"
            value={usage ? formatBytes(usage.rss) : '—'}
          />
          <Reading label="Process" value={program.pid ?? '—'} />
        </dl>
      ) : (
        <p
          className={cn(
            'w-full text-sm break-words page-sm:w-auto page-sm:min-w-0 page-sm:flex-1',
            program?.error ? 'text-red-400' : 'text-[--muted]'
          )}
        >
          {program?.error
            ? `The program ${program.error}.`
            : 'It runs while usenet or torrents are on.'}
        </p>
      )}
    </Card>
  );
}

const CHIP_CLASS =
  'inline-flex h-7 items-center gap-1.5 rounded-full border border-[--border] bg-white/[0.03] px-3 ' +
  'text-xs font-medium text-[--muted] transition-colors hover:border-white/20 hover:text-[--foreground]';

function Fact({
  icon: Icon,
  children,
}: {
  icon: ElementType;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <Icon className="shrink-0" />
      {children}
    </span>
  );
}

type EngineState = EngineStatus['engines']['usenet'];

/** Until the status arrives. */
const STOPPED: EngineState = { state: 'stopped', route: { via: 'direct' } };

function routeLabel(route: EngineRoute): string {
  const via =
    route.via === 'wireguard'
      ? 'Through WireGuard'
      : route.via === 'proxy'
        ? `Through ${route.host}`
        : 'Direct';
  return route.bind ? `${via}, from ${route.bind}` : via;
}

/** A tunnel that has never connected is still trying for this long after it starts. */
const CONNECTING_MS = 15_000;

interface RouteHealth {
  cls: string;
  label: string;
  hint?: string;
  error?: EngineRouteFailure | null;
}

function routeHealth(live: EngineRouteLive): RouteHealth | undefined {
  const { bind, tunnel, proxy } = live;
  if (bind && !bind.address) {
    return {
      cls: 'bg-red-400',
      label: `${bind.name} is missing`,
      hint: 'Nothing leaves until it is back.',
    };
  }
  if (tunnel) {
    if (tunnel.up) return { cls: 'bg-emerald-500', label: 'Connected' };
    if (!tunnel.handshake && Date.now() - tunnel.since < CONNECTING_MS) {
      return { cls: 'bg-amber-500', label: 'Connecting' };
    }
    return {
      cls: 'bg-red-400',
      label: 'Not connected',
      hint: "No handshake with the endpoint has completed, so traffic waits. Check the WireGuard file's endpoint and keys.",
      error: tunnel.lastError,
    };
  }
  if (proxy) {
    if (proxy.lastError && proxy.lastError.at > (proxy.lastOk ?? 0)) {
      return {
        cls: 'bg-red-400',
        label: 'Last connection failed',
        hint: "Check the proxy's address, port and login.",
        error: proxy.lastError,
      };
    }
    return proxy.lastOk
      ? { cls: 'bg-emerald-500', label: 'Reachable' }
      : { cls: 'bg-[--muted]', label: 'No connections yet' };
  }
  if (bind) return { cls: 'bg-emerald-500', label: `${bind.name} is up` };
  return undefined;
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="text-[--muted]">{label}</span>
      <span className="truncate text-right tabular-nums">{value}</span>
    </div>
  );
}

function RouteFact({ route }: { route: EngineRoute }) {
  const health = route.live && routeHealth(route.live);
  if (!route.live || !health) {
    return <Fact icon={BiGlobe}>{routeLabel(route)}</Fact>;
  }
  const { bind, tunnel, proxy } = route.live;
  return (
    <Popover
      modal={false}
      align="start"
      className="w-80"
      trigger={
        <button
          type="button"
          aria-label={`${routeLabel(route)}: ${health.label}. Show details`}
          className="inline-flex items-center gap-1.5 tabular-nums transition-colors hover:text-[--foreground]"
        >
          <BiGlobe className="shrink-0" />
          {routeLabel(route)}
          <span className={cn('h-2 w-2 shrink-0 rounded-full', health.cls)} />
        </button>
      }
    >
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <span className={cn('h-2 w-2 shrink-0 rounded-full', health.cls)} />
          <span className="text-sm font-semibold">{health.label}</span>
        </div>
        {health.hint && <p className="text-xs text-[--muted]">{health.hint}</p>}
        {health.error && (
          <div className="space-y-1 rounded-[--radius] bg-[--subtle] p-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium">Last error</span>
              <span className="shrink-0 text-xs text-[--muted]">
                {timeAgo(health.error.at)}
              </span>
            </div>
            <p className="break-words text-xs text-[--muted]">
              {health.error.message}
            </p>
          </div>
        )}
        <div className="space-y-1">
          {tunnel && (
            <>
              <Detail label="Endpoint" value={tunnel.endpoint} />
              <Detail label="Address" value={tunnel.addresses.join(', ')} />
              <Detail
                label="Last handshake"
                value={
                  tunnel.handshake ? timeAgo(tunnel.handshake) : 'None yet'
                }
              />
              <Detail
                label="Traffic"
                value={`${formatBytes(tunnel.received)} in, ${formatBytes(tunnel.sent)} out`}
              />
            </>
          )}
          {proxy && (
            <>
              <Detail label="Proxy" value={proxy.address} />
              <Detail
                label="Last success"
                value={proxy.lastOk ? timeAgo(proxy.lastOk) : 'None yet'}
              />
            </>
          )}
          {bind && (
            <Detail
              label="Leaves from"
              value={
                bind.address ? `${bind.name} (${bind.address})` : bind.name
              }
            />
          )}
        </div>
      </div>
    </Popover>
  );
}

/**
 * One engine, laid out the same for both: where it stands, what it moves
 * now, how its traffic leaves, and links to its library, activity and settings.
 * `facts` is what else that engine has to say.
 */
function EngineCard({
  kind,
  title,
  icon: Icon,
  settingsTab,
  run,
  library,
  readings,
  facts,
}: {
  kind: 'usenet' | 'torrent';
  title: string;
  icon: ElementType;
  settingsTab: string;
  run: EngineState;
  library: { total: number; importing: number } | undefined;
  readings: { label: string; value: ReactNode }[];
  facts?: ReactNode;
}) {
  const total = library?.total ?? 0;
  const importing = library?.importing ?? 0;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <Icon className="text-[--muted]" />
        <span className="font-semibold">{title}</span>
        <span className="ml-auto" />
        <Pill state={run.state} />
      </div>
      {run.state === 'failed' && run.error && (
        <p className="text-xs text-red-400 break-words">{run.error}</p>
      )}
      {run.state === 'off' ? (
        <p className="text-sm text-[--muted]">Turned off.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-3 page-sm:grid-cols-4">
          {readings.map((r) => (
            <Reading key={r.label} label={r.label} value={r.value} />
          ))}
        </dl>
      )}
      <div className="mt-auto flex flex-col gap-3 page-sm:flex-row page-sm:flex-wrap page-sm:items-center page-sm:gap-x-4 page-sm:gap-y-2 page-sm:border-t page-sm:border-[--border] page-sm:pt-3">
        {run.state !== 'off' && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[--muted]">
            <RouteFact route={run.route} />
            {facts}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-[--border] pt-3 page-sm:ml-auto page-sm:border-0 page-sm:pt-0 [&>*]:flex-1 [&>*]:justify-center page-sm:[&>*]:flex-none">
          <Link
            to="/dashboard/engine/library"
            search={{ kind }}
            className={CHIP_CLASS}
          >
            <BiLibrary />
            Library
            <span className="tabular-nums text-[--foreground]">{total}</span>
          </Link>
          {importing > 0 && (
            <Link
              to="/dashboard/engine/library"
              search={{ kind, state: 'active' }}
              className={CHIP_CLASS}
            >
              <BiLoaderAlt className="animate-spin" />
              <span className="tabular-nums">{importing} importing</span>
            </Link>
          )}
          {run.state !== 'off' && (
            <Link
              to="/dashboard/engine/activity"
              search={{ engine: kind }}
              className={CHIP_CLASS}
            >
              <BiBarChartAlt2 />
              Activity
            </Link>
          )}
          <Link
            to="/dashboard/settings"
            search={{ tab: settingsTab }}
            className={CHIP_CLASS}
          >
            <BiCog />
            Settings
          </Link>
        </div>
      </div>
    </Card>
  );
}

function UsenetCard({ status }: { status: EngineStatus | undefined }) {
  const run = status?.engines.usenet ?? STOPPED;
  const stats = useUsenetLive().data;
  const live = stats?.live;
  const pool = stats?.pool;
  return (
    <EngineCard
      kind="usenet"
      title="Usenet"
      icon={BiCloudDownload}
      settingsTab="usenet"
      run={run}
      library={status?.library.usenet}
      readings={[
        { label: 'Speed', value: formatSpeed(live?.currentBytesPerSec ?? 0) },
        { label: 'Streams', value: live?.activeStreams ?? 0 },
        {
          label: 'Connections',
          value: pool
            ? `${pool.globalDownloadsInUse} / ${pool.globalDownloadMax}`
            : '—',
        },
        { label: 'Providers', value: pool?.providers.length ?? 0 },
      ]}
    />
  );
}

function TorrentCard({ status }: { status: EngineStatus | undefined }) {
  const run = status?.engines.torrent ?? STOPPED;
  const overview = useTorrentOverview().data;
  const engine = overview?.status;
  return (
    <EngineCard
      kind="torrent"
      title="Torrents"
      icon={BiMagnet}
      settingsTab="torrent"
      run={run}
      library={status?.library.torrent}
      readings={[
        {
          label: 'Speed',
          value: engine
            ? `${formatSpeed(engine.downRate)} ↓ ${formatSpeed(engine.upRate)} ↑`
            : formatSpeed(0),
        },
        { label: 'Streams', value: engine?.streams ?? 0 },
        { label: 'Peers', value: engine?.connected ?? 0 },
        {
          label: 'Seeding',
          value: overview
            ? `${overview.seeding} of ${overview.kept} kept`
            : '—',
        },
      ]}
      facts={
        overview && (
          <>
            <Fact icon={BiPlug}>
              {overview.listenPort
                ? `Listening on port ${overview.listenPort}`
                : 'Not listening'}
            </Fact>
            {engine && (
              <Fact icon={BiTransferAlt}>
                {formatBytes(engine.downloaded)} received,{' '}
                {formatBytes(engine.uploaded)} sent this run
              </Fact>
            )}
          </>
        )
      }
    />
  );
}

function DiskRow({
  title,
  run,
  parts,
}: {
  title: string;
  run: EngineRunState['state'];
  parts: [string, number][] | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="w-full shrink-0 page-sm:w-24">{title}</span>
      {parts ? (
        <dl className="grid min-w-0 flex-1 grid-cols-3 gap-3">
          {parts.map(([label, bytes]) => (
            <Reading key={label} label={label} value={formatBytes(bytes)} />
          ))}
        </dl>
      ) : (
        <span className="text-[--muted]">
          {run === 'running' ? '—' : RUN_LABEL[run]}
        </span>
      )}
    </div>
  );
}

function DiskCard({ status }: { status: EngineStatus | undefined }) {
  const usenet = status?.disk.usenet ?? null;
  const torrent = status?.disk.torrent ?? null;
  const total =
    (usenet ? usenet.cache + usenet.nzbs + usenet.rebuilt : 0) +
    (torrent ? torrent.cache + torrent.downloads + torrent.metadata : 0);
  return (
    <Card className="space-y-3 p-4">
      <div>
        <div className="flex items-baseline gap-2">
          <p className="font-semibold">On disk</p>
          <span className="ml-auto text-sm font-medium tabular-nums">
            {formatBytes(total)}
          </span>
        </div>
        <p className="text-sm text-[--muted]">
          The engines' caches, and what they keep for the library.
        </p>
      </div>
      <div className="space-y-2">
        <DiskRow
          title="Usenet"
          run={(status?.engines.usenet ?? STOPPED).state}
          parts={
            usenet && [
              ['Cache', usenet.cache],
              ['NZBs', usenet.nzbs],
              ['Rebuilt articles', usenet.rebuilt],
            ]
          }
        />
        <DiskRow
          title="Torrents"
          run={(status?.engines.torrent ?? STOPPED).state}
          parts={
            torrent && [
              ['Cache', torrent.cache],
              ['Downloads', torrent.downloads],
              ['Metadata', torrent.metadata],
            ]
          }
        />
      </div>
    </Card>
  );
}

function CopyRow({
  label,
  on,
  path,
}: {
  label: string;
  on: boolean;
  path: string;
}) {
  const url = `${window.location.origin}${path}`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="w-full shrink-0 page-sm:w-36">{label}</span>
      {on ? (
        <>
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-[--muted]">
            {url}
          </span>
          <IconButton
            size="xs"
            intent="gray-subtle"
            icon={<BiCopy />}
            aria-label={`Copy the ${label} address`}
            onClick={() =>
              copyToClipboard(url, {
                onSuccess: () => toast.success('Address copied'),
                onError: () => toast.error('Copy failed'),
              })
            }
          />
        </>
      ) : (
        <span className="text-[--muted]">Off</span>
      )}
    </div>
  );
}

/**
 * Where apps that manage downloads send NZBs and torrents, each as a
 * download client of the kind it speaks.
 */
function DownloadClientsCard() {
  const sabnzbd = useConfigValue('usenet.sabnzbdApiEnabled') === 'true';
  const qbittorrent =
    useConfigValue('torrent.qbittorrentApiEnabled') === 'true';
  const instances = useArrInstances().data?.instances ?? [];
  const linked = instances.filter((i) => i.enabled !== false).length;
  return (
    <Card className="space-y-3 p-4">
      <div>
        <p className="font-semibold">Download clients</p>
        <p className="text-sm text-[--muted]">
          Apps that manage downloads add NZBs and torrents here as if to a
          SABnzbd or qBittorrent client, with a dashboard login.
        </p>
      </div>
      <div className="space-y-2">
        <CopyRow label="SABnzbd API" on={sabnzbd} path="/api/v1/sabnzbd" />
        <CopyRow
          label="qBittorrent API"
          on={qbittorrent}
          path="/api/v1/qbittorrent"
        />
      </div>
      <p className="text-xs text-[--muted]">
        {linked === 0
          ? 'No apps are linked, so dead releases are not replaced through them.'
          : `${linked} linked app${linked === 1 ? '' : 's'} replace${linked === 1 ? 's' : ''} dead releases.`}{' '}
        <Link
          to="/dashboard/settings"
          search={{ tab: 'arr' }}
          className="underline underline-offset-2 hover:text-[--foreground]"
        >
          Settings
        </Link>
      </p>
    </Card>
  );
}

export function EngineStatusPage() {
  const status = useEngineStatus().data;
  return (
    <div className="space-y-4">
      <ProgramCard status={status} />
      <div className="grid grid-cols-1 gap-4 page-lg:grid-cols-2">
        <UsenetCard status={status} />
        <TorrentCard status={status} />
      </div>
      <div className="grid grid-cols-1 gap-4 page-lg:grid-cols-2">
        <DiskCard status={status} />
        <DownloadClientsCard />
        <MountCard className="page-lg:col-span-2" />
      </div>
    </div>
  );
}
