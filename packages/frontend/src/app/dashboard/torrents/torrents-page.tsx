import React from 'react';
import { toast } from 'sonner';
import { Link } from '@tanstack/react-router';
import { BiTrash } from 'react-icons/bi';
import { PageWrapper } from '@/components/shared/page-wrapper';
import { DashboardQueryBoundary } from '@/components/shared/dashboard-query-boundary';
import { Card } from '@aiostreams/ui/card';
import { Button, IconButton } from '@aiostreams/ui/button';
import {
  ConfirmationDialog,
  useConfirmationDialog,
} from '@aiostreams/ui/shared/confirmation-dialog';
import {
  formatBytes,
  formatPercent,
  formatSpeed,
  relativeTime,
} from '@aiostreams/ui/core/format';
import {
  useRemoveTorrent,
  useTorrents,
  type LibraryTorrent,
  type TorrentOverview,
} from './queries';
import { TorrentInfoModal } from './_components/torrent-info-modal';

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

function route(data: TorrentOverview): string {
  if (data.proxy) return `Through ${data.proxy}`;
  if (data.bind) return `Bound to ${data.bind}`;
  return 'Direct';
}

function state(torrent: LibraryTorrent): string {
  const swarm = torrent.swarm;
  const kept = swarm?.kept;
  if (kept && !kept.completed) {
    return `Downloading ${formatPercent(kept.pieces ? kept.written / kept.pieces : 0)}`;
  }
  if (!swarm || swarm.parked) return 'Idle';
  return swarm.seeding ? 'Seeding' : 'Active';
}

export function TorrentsPage() {
  const query = useTorrents();
  const remove = useRemoveTorrent();
  const [pending, setPending] = React.useState<LibraryTorrent | null>(null);
  const [shown, setShown] = React.useState<string | null>(null);
  const confirm = useConfirmationDialog({
    title: 'Remove torrent',
    description:
      'It leaves the library, and what the engine downloaded of it is deleted.',
    actionText: 'Remove',
    actionIntent: 'alert-subtle',
    onConfirm: () => {
      if (!pending) return;
      remove.mutate(pending.hash, {
        onSuccess: () => toast.success('Torrent removed'),
        onError: (e) => toast.error(e.message || 'Remove failed'),
      });
    },
  });

  return (
    <PageWrapper className="p-4 sm:p-8 space-y-4">
      <div>
        <h2>Torrents</h2>
        <p className="text-[--muted]">The torrent engine and what it played</p>
      </div>

      <DashboardQueryBoundary
        query={query}
        errorTitle="Failed to load torrents"
      >
        {(data) =>
          !data.enabled ? (
            <Card className="p-4 space-y-3">
              <p className="text-sm">
                The torrent engine is off. Turn it on in Settings to stream
                torrents from their swarms.
              </p>
              <Link to="/dashboard/settings" search={{ tab: 'torrent' }}>
                <Button size="sm" intent="primary-subtle">
                  Open settings
                </Button>
              </Link>
            </Card>
          ) : (
            <>
              <Card className="p-4">
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                  <Metric
                    label="Engine"
                    value={data.status ? 'Running' : 'Not running'}
                  />
                  <Metric
                    label="Torrents"
                    value={
                      data.status
                        ? `${data.status.active} of ${data.status.torrents} active`
                        : '—'
                    }
                  />
                  <Metric
                    label="Streams"
                    value={String(data.status?.streams ?? 0)}
                  />
                  <Metric
                    label="Peers"
                    value={String(data.status?.connected ?? 0)}
                  />
                  <Metric
                    label="Download"
                    value={formatSpeed(data.status?.downRate ?? 0)}
                  />
                  <Metric
                    label="Upload"
                    value={formatSpeed(data.status?.upRate ?? 0)}
                  />
                  <Metric
                    label="Traffic"
                    value={`${route(data)}${data.listenPort ? `, port ${data.listenPort}` : ''}`}
                  />
                </dl>
              </Card>

              <Card className="p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-[--muted] text-xs uppercase bg-white/[0.024]">
                      <tr className="text-left">
                        <th className="p-3">Name</th>
                        <th className="p-3 text-right">Size</th>
                        <th className="p-3">State</th>
                        <th className="p-3 text-right">Down / Up</th>
                        <th className="p-3 text-right">Uploaded</th>
                        <th className="p-3">Added by</th>
                        <th className="p-3 text-right">Played</th>
                        <th className="p-3" />
                      </tr>
                    </thead>
                    <tbody>
                      {data.torrents.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="p-6 text-center text-[--muted]"
                          >
                            Nothing played yet
                          </td>
                        </tr>
                      )}
                      {data.torrents.map((torrent) => (
                        <tr
                          key={torrent.hash}
                          className="border-t border-white/5 hover:bg-white/[0.018]"
                        >
                          <td className="p-3 max-w-[28rem]">
                            <button
                              type="button"
                              className="block max-w-full truncate text-left hover:underline"
                              title={torrent.name}
                              onClick={() => setShown(torrent.hash)}
                            >
                              {torrent.name}
                            </button>
                            <div className="text-xs text-[--muted]">
                              {torrent.files}{' '}
                              {torrent.files === 1 ? 'file' : 'files'}
                              {torrent.private ? ' · private' : ''}
                            </div>
                          </td>
                          <td className="p-3 text-right tabular-nums">
                            {formatBytes(torrent.size)}
                          </td>
                          <td className="p-3">{state(torrent)}</td>
                          <td className="p-3 text-right tabular-nums">
                            {torrent.swarm && !torrent.swarm.parked
                              ? `${formatSpeed(torrent.swarm.downRate)} / ${formatSpeed(torrent.swarm.upRate)}`
                              : '—'}
                          </td>
                          <td className="p-3 text-right tabular-nums">
                            {torrent.swarm
                              ? formatBytes(torrent.swarm.uploaded)
                              : '—'}
                          </td>
                          <td className="p-3">{torrent.owner ?? '—'}</td>
                          <td className="p-3 text-right text-[--muted]">
                            {relativeTime(torrent.lastUsedAt)}
                          </td>
                          <td className="p-3">
                            <div className="flex justify-end">
                              <IconButton
                                size="sm"
                                intent="alert-subtle"
                                icon={<BiTrash />}
                                aria-label="Remove torrent"
                                loading={
                                  remove.isPending &&
                                  remove.variables === torrent.hash
                                }
                                onClick={() => {
                                  setPending(torrent);
                                  confirm.open();
                                }}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )
        }
      </DashboardQueryBoundary>

      <TorrentInfoModal hash={shown} onClose={() => setShown(null)} />
      <ConfirmationDialog {...confirm} />
    </PageWrapper>
  );
}
