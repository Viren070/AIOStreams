import type { ReactElement } from 'react';
import { toast } from 'sonner';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  BiArchiveIn,
  BiBlock,
  BiCheckShield,
  BiCopy,
  BiDotsVerticalRounded,
  BiDownload,
  BiExport,
  BiFirstAid,
  BiFolderOpen,
  BiInfoCircle,
  BiLock,
  BiLockOpen,
  BiPlay,
  BiRefresh,
  BiScan,
  BiTrash,
  BiWrench,
} from 'react-icons/bi';
import { Card } from '@aiostreams/ui/card';
import { Button, IconButton } from '@aiostreams/ui/button';
import { Tooltip } from '@aiostreams/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@aiostreams/ui/dropdown-menu';
import { cn } from '@aiostreams/ui/core/styling';
import { copyToClipboard } from '@aiostreams/ui/utils/clipboard';
import {
  formatBytes,
  formatPercent,
  formatSpeed,
} from '@aiostreams/ui/core/format';
import { useLibraryActions } from './actions';
import {
  sourceFileUrl,
  useArchiveUrl,
  useFileUrl,
  type EngineLibraryItem,
  type UsenetLibraryItem,
} from './queries';
import { keptProgress, STATE_LABEL, STATE_STYLE } from './item-state';

export type LibraryView = 'grid' | 'list';

/** Where an item's probed files are listed. */
function mediaInfoSearch(item: EngineLibraryItem) {
  return item.kind === 'usenet' ? { nzb: item.id } : { torrent: item.id };
}

function StatePill({ item }: { item: EngineLibraryItem }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium',
        STATE_STYLE[item.state]
      )}
    >
      {STATE_LABEL[item.state]}
    </span>
  );
}

/** How many files have probed tracks; links to them unless selecting. */
function ProbedBadge({
  item,
  linked,
}: {
  item: EngineLibraryItem;
  linked: boolean;
}) {
  const of = item.probeableFiles;
  const label =
    of > 1 ? `${Math.min(item.probedFiles, of)}/${of} probed` : 'probed';
  const content = (
    <>
      <BiScan className="shrink-0" />
      {label}
    </>
  );
  return (
    <Tooltip
      trigger={
        linked ? (
          <Link
            to="/dashboard/media-info"
            search={mediaInfoSearch(item)}
            className="inline-flex items-center gap-1 transition-colors hover:text-[--foreground]"
          >
            {content}
          </Link>
        ) : (
          <span className="inline-flex items-center gap-1">{content}</span>
        )
      }
    >
      Track details stored for {item.probedFiles} file
      {item.probedFiles === 1 ? '' : 's'}
    </Tooltip>
  );
}

/** A rebuild's progress, or why it failed; a finished one shows in the state. */
function RebuildState({ item }: { item: UsenetLibraryItem }) {
  const rebuild = item.usenet.rebuild;
  if (!rebuild) return null;
  if (rebuild.error) {
    return (
      <span className="text-red-400">Rebuild failed: {rebuild.error}</span>
    );
  }
  if (!rebuild.running) return null;
  const stage = rebuild.queued
    ? 'waiting'
    : rebuild.stage === 'checking'
      ? 'checking articles'
      : rebuild.stage === 'recovery'
        ? 'reading PAR2'
        : rebuild.stage === 'reading'
          ? `read ${Math.floor((100 * rebuild.done) / Math.max(1, rebuild.total))}%`
          : 'solving';
  return (
    <span className="inline-flex items-center gap-1">
      <BiFirstAid className="shrink-0" />
      Rebuilding from PAR2 · {stage}
    </span>
  );
}

function SwarmMeta({ item }: { item: EngineLibraryItem }) {
  if (item.kind !== 'torrent') return null;
  const swarm = item.torrent.swarm;
  const progress = keptProgress(swarm);
  return (
    <>
      {progress !== undefined ? (
        <span>downloading {formatPercent(progress)}</span>
      ) : item.torrent.kept ? (
        <span>{swarm?.kept?.completed ? 'downloaded' : 'kept'}</span>
      ) : null}
      {swarm && !swarm.parked && (swarm.downRate > 0 || swarm.upRate > 0) && (
        <span className="tabular-nums">
          ↓ {formatSpeed(swarm.downRate)} ↑ {formatSpeed(swarm.upRate)}
        </span>
      )}
    </>
  );
}

function ItemMeta({
  item,
  selecting,
}: {
  item: EngineLibraryItem;
  selecting: boolean;
}) {
  const waiting = item.kind === 'torrent' && item.state === 'active';
  return (
    <>
      <span className="font-medium">
        {item.kind === 'usenet' ? 'NZB' : 'Torrent'}
      </span>
      {waiting ? (
        <span>waiting for peers to send its details</span>
      ) : (
        <>
          <span>{item.size ? formatBytes(item.size) : '—'}</span>
          <span>
            {item.files} file{item.files === 1 ? '' : 's'}
          </span>
        </>
      )}
      {item.origin === 'arr' && (
        <span title="Added by a download client">
          {item.hidden ? 'client · imported' : 'client'}
        </span>
      )}
      <SwarmMeta item={item} />
      {item.protected && (
        <Tooltip
          trigger={
            <span className="inline-flex items-center gap-1">
              <BiLock className="shrink-0" />
              protected
            </span>
          }
        >
          Stays until you delete it
        </Tooltip>
      )}
      {item.probedFiles > 0 && <ProbedBadge item={item} linked={!selecting} />}
      {item.kind === 'usenet' && <RebuildState item={item} />}
    </>
  );
}

function download(href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * An item's controls: browse, play and delete on the row, the rest in a menu.
 * Degraded usenet entries play too, their known holes zero-filled.
 */
function ItemActions({ item }: { item: EngineLibraryItem }) {
  const actions = useLibraryActions();
  const fileUrl = useFileUrl();
  const archiveUrl = useArchiveUrl();
  const navigate = useNavigate();
  const playable = item.state === 'ready' || item.state === 'degraded';
  // With more than one, the browser picks the file.
  const playOne = playable && item.probeableFiles === 1;

  const open = (downloadIt: boolean) =>
    fileUrl
      .mutateAsync({ item, download: downloadIt })
      .then((res) => window.open(res.url, '_blank'))
      .catch((err: Error) => toast.error(err.message || 'No playable source'));
  const downloadAll = () =>
    archiveUrl
      .mutateAsync(item)
      .then((res) => download(res.url))
      .catch((err: Error) => toast.error(err.message || 'Download failed'));

  const iconAction = (
    label: string,
    icon: ReactElement,
    onClick: () => void,
    intent: 'primary-subtle' | 'gray-subtle'
  ) => (
    <Tooltip
      trigger={
        <IconButton
          size="sm"
          intent={intent}
          icon={icon}
          aria-label={label}
          disabled={!playOne}
          onClick={onClick}
        />
      }
    >
      {playable && !playOne ? 'Browse to pick a file' : label}
    </Tooltip>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        intent="gray-outline"
        leftIcon={<BiFolderOpen />}
        disabled={!playable}
        onClick={() => actions.browse(item)}
      >
        Browse
      </Button>
      <div className="ml-auto flex items-center gap-1">
        {iconAction('Preview', <BiPlay />, () => open(false), 'primary-subtle')}
        {iconAction(
          'Download',
          <BiDownload />,
          () => open(true),
          'gray-subtle'
        )}
        <DropdownMenu
          align="end"
          trigger={
            <IconButton
              size="sm"
              intent="gray-subtle"
              icon={<BiDotsVerticalRounded />}
              aria-label="More actions"
            />
          }
        >
          <DropdownMenuItem onSelect={() => actions.details(item)}>
            <BiInfoCircle />
            Details
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!item.probedFiles}
            onSelect={() =>
              navigate({
                to: '/dashboard/media-info',
                search: mediaInfoSearch(item),
              })
            }
          >
            <BiScan />
            {item.probedFiles ? 'Media info' : 'No media info yet'}
          </DropdownMenuItem>
          {playable && item.files > 1 && (
            <DropdownMenuItem onSelect={downloadAll}>
              <BiArchiveIn />
              Download all as .tar
            </DropdownMenuItem>
          )}
          {item.kind === 'usenet' ? (
            <>
              <DropdownMenuItem
                disabled={!item.usenet.nzbUrl}
                onSelect={() => actions.requeue([item])}
              >
                <BiRefresh />
                {item.usenet.nzbUrl
                  ? 'Import again'
                  : 'No source NZB to import again'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => download(sourceFileUrl(item))}>
                <BiExport />
                Export NZB
              </DropdownMenuItem>
            </>
          ) : (
            <>
              <DropdownMenuItem onSelect={() => actions.requeue([item])}>
                <BiRefresh />
                Import again
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={item.torrent.private || item.state === 'failed'}
                onSelect={() => actions.setKept(item, !item.torrent.kept)}
              >
                <BiDownload />
                {item.torrent.private
                  ? 'Private torrents download whole'
                  : item.torrent.kept
                    ? 'Stream only, deleting the download'
                    : 'Download whole and seed'}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  copyToClipboard(item.torrent.magnet, {
                    onSuccess: () => toast.success('Magnet copied'),
                    onError: () => toast.error('Copy failed'),
                  })
                }
              >
                <BiCopy />
                Copy magnet
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={item.state !== 'ready'}
                onSelect={() => download(sourceFileUrl(item))}
              >
                <BiExport />
                Export .torrent
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem
            onSelect={() => actions.setProtected(item, !item.protected)}
          >
            {item.protected ? <BiLockOpen /> : <BiLock />}
            {item.protected ? 'Unprotect' : 'Protect'}
          </DropdownMenuItem>
          {/* Only what a download client grabbed can be replaced through it;
              the repair is idempotent, so a finished one can run again. */}
          {item.arrLink && (
            <DropdownMenuItem onSelect={() => actions.repair(item)}>
              <BiWrench />
              {item.arrLink.repair?.state === 'failed'
                ? 'Retry replacement'
                : 'Replace release'}
            </DropdownMenuItem>
          )}
          {item.releaseKeys.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  item.blocked ? actions.unblock([item]) : actions.block([item])
                }
              >
                {item.blocked ? <BiCheckShield /> : <BiBlock />}
                {item.blocked ? 'Unblock release' : 'Block release'}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenu>
        <Tooltip
          trigger={
            <IconButton
              size="sm"
              intent="alert-subtle"
              icon={<BiTrash />}
              aria-label="Delete"
              onClick={() => actions.remove([item])}
            />
          }
        >
          Delete
        </Tooltip>
      </div>
    </div>
  );
}

/**
 * One library item: a card in the grid, a row in the list. In select mode the
 * whole card toggles its selection and the actions hide; a protected item
 * can't be selected, so no bulk action reaches it.
 */
export function ItemCard({
  item,
  view,
  selecting,
  selected,
  onToggle,
}: {
  item: EngineLibraryItem;
  view: LibraryView;
  selecting: boolean;
  selected: boolean;
  onToggle: (item: EngineLibraryItem, selected: boolean) => void;
}) {
  const failure = item.state === 'failed' && item.failReason && (
    <span
      className="text-red-400"
      title={item.kind === 'usenet' ? item.usenet.errorCode : undefined}
    >
      {item.failReason}
    </span>
  );
  const selectable = selecting && !item.protected;
  const cardClass = cn(
    // The ring is a box-shadow, which transition-colors alone wouldn't fade.
    'transition-[background-color,box-shadow,opacity] duration-200',
    selectable && 'cursor-pointer hover:bg-white/[0.018]',
    selecting && item.protected && 'opacity-50',
    // Inset so the grid's edges don't clip it.
    selected && 'ring-1 ring-inset ring-brand/60 bg-brand/[0.06]'
  );
  const onClick = selectable ? () => onToggle(item, !selected) : undefined;
  const meta = (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[--muted]">
      <ItemMeta item={item} selecting={selecting} />
      {view === 'list' && failure}
    </div>
  );

  if (view === 'list') {
    return (
      <Card className={cn(cardClass, 'p-3')} onClick={onClick}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <span className="block font-medium text-sm break-all line-clamp-1">
              {item.name}
            </span>
            {meta}
          </div>
          <StatePill item={item} />
          {!selecting && (
            <div className="shrink-0">
              <ItemActions item={item} />
            </div>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card
      className={cn(cardClass, 'flex flex-col h-full p-3 page-sm:p-4')}
      onClick={onClick}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-start gap-2">
          {/* The tooltip is portaled, so it never stretches the card. */}
          <Tooltip
            trigger={
              <span className="min-w-0 flex-1 font-medium text-sm break-all line-clamp-2">
                {item.name}
              </span>
            }
          >
            {item.name}
          </Tooltip>
          <StatePill item={item} />
        </div>
        {failure && <p className="text-xs">{failure}</p>}
        {meta}
      </div>
      {/* Pinned to the bottom so a neighbour's long error doesn't float them. */}
      {!selecting && (
        <div className="mt-auto pt-3">
          <ItemActions item={item} />
        </div>
      )}
    </Card>
  );
}
