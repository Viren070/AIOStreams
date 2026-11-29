import React from 'react';
import { toast } from 'sonner';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  BiBlock,
  BiCheckbox,
  BiCheckboxChecked,
  BiGridAlt,
  BiListUl,
  BiRefresh,
  BiSearch,
  BiSelectMultiple,
  BiSortDown,
  BiSortUp,
  BiTrash,
  BiX,
} from 'react-icons/bi';
import { Card } from '@aiostreams/ui/card';
import { IconButton } from '@aiostreams/ui/button';
import { TextInput } from '@aiostreams/ui/text-input';
import { Select } from '@aiostreams/ui/select';
import { Tooltip } from '@aiostreams/ui/tooltip';
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationTrigger,
  pageWindow,
} from '@aiostreams/ui/pagination';
import { cn } from '@aiostreams/ui/core/styling';
import { useDebounce } from '@aiostreams/ui/hooks/debounce';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import {
  ConfirmationDialog,
  useConfirmationDialog,
} from '@aiostreams/ui/shared/confirmation-dialog';
import { DashboardQueryBoundary } from '@/components/shared/dashboard-query-boundary';
import {
  canRequeue,
  LibraryActionsContext,
  type LibraryActions,
} from './actions';
import { store, stored } from '../storage';
import { AddCard } from './add-card';
import { ItemDetails } from './details';
import { FileBrowser } from './file-browser';
import { ItemCard, type LibraryView } from './item-card';
import { STATE_LABEL, plural } from './item-state';
import {
  itemKey,
  useBlockReleases,
  useClearLibrary,
  useDeleteItems,
  useEngineLibrary,
  useEngineLibraryStream,
  useRepair,
  useRequeue,
  useSetKept,
  useSetProtected,
  useUnblockReleases,
  type EngineLibraryItem,
  type EngineLibraryKind,
  type EngineLibrarySort,
  type EngineLibraryState,
} from './queries';

const KIND_OPTIONS: { value: EngineLibraryKind | 'all'; label: string }[] = [
  { value: 'all', label: 'Usenet & torrents' },
  { value: 'usenet', label: 'Usenet' },
  { value: 'torrent', label: 'Torrents' },
];

const STATE_OPTIONS: { value: EngineLibraryState | 'all'; label: string }[] = [
  { value: 'all', label: 'Every state' },
  ...(Object.keys(STATE_LABEL) as EngineLibraryState[]).map((value) => ({
    value,
    label: STATE_LABEL[value],
  })),
];

const SORT_OPTIONS: { value: EngineLibrarySort; label: string }[] = [
  { value: 'activity', label: 'Recent activity' },
  { value: 'added', label: 'Date added' },
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'Size' },
];

/** Each sort's natural direction: newest, largest, A to Z. */
const DEFAULT_DIR: Record<EngineLibrarySort, 'asc' | 'desc'> = {
  activity: 'desc',
  added: 'desc',
  name: 'asc',
  size: 'desc',
};

/** 15 fills the three and five column grids. */
const PAGE_SIZES = [15, 30, 50, 100] as const;
const PAGE_SIZE_OPTIONS = PAGE_SIZES.map((n) => ({
  value: String(n),
  label: `${n} / page`,
}));

const VIEW_KEY = 'engine.library.view';
const PAGE_SIZE_KEY = 'engine.library.pageSize';

function ViewToggle({
  value,
  onChange,
}: {
  value: LibraryView;
  onChange: (view: LibraryView) => void;
}) {
  const option = (view: LibraryView, icon: React.ReactNode, label: string) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={value === view}
      onClick={() => onChange(view)}
      className={cn(
        'flex h-9 w-9 items-center justify-center rounded text-lg transition-colors',
        value === view
          ? 'bg-brand/10 text-brand'
          : 'text-[--muted] hover:text-[--foreground]'
      )}
    >
      {icon}
    </button>
  );
  return (
    <div className="flex h-10 items-center gap-0.5 rounded-md border border-[--border] p-0.5">
      {option('grid', <BiGridAlt />, 'Grid view')}
      {option('list', <BiListUl />, 'List view')}
    </div>
  );
}

function ToolButton({
  label,
  icon,
  onClick,
  intent = 'gray-subtle',
  disabled,
  loading,
}: {
  label: string;
  icon: React.ReactElement;
  onClick: () => void;
  intent?: 'gray-subtle' | 'gray-outline' | 'alert-subtle';
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Tooltip
      trigger={
        <IconButton
          size="md"
          intent={intent}
          icon={icon}
          aria-label={label}
          disabled={disabled}
          loading={loading}
          onClick={onClick}
        />
      }
    >
      {label}
    </Tooltip>
  );
}

/**
 * Every usenet release and torrent the engine has, in one list: added here,
 * played, or handed over by a download client. It stays current through the
 * server's change stream rather than polling.
 */
export function EngineLibraryPage() {
  useEngineLibraryStream();
  // Kept in the URL, so a link can open the list on a slice of it.
  const filters = useSearch({ from: '/dashboard/engine/library' });
  const navigate = useNavigate({ from: '/dashboard/engine/library' });
  const kind: EngineLibraryKind | 'all' = filters.kind ?? 'all';
  const state: EngineLibraryState | 'all' = filters.state ?? 'all';
  const setKind = (value: EngineLibraryKind | 'all') =>
    navigate({
      search: (s) => ({ ...s, kind: value === 'all' ? undefined : value }),
    });
  const setState = (value: EngineLibraryState | 'all') =>
    navigate({
      search: (s) => ({ ...s, state: value === 'all' ? undefined : value }),
    });
  const [searchInput, setSearchInput] = React.useState('');
  const search = useDebounce(searchInput, 300);
  const [sort, setSort] = React.useState<EngineLibrarySort>('activity');
  const [dir, setDir] = React.useState<'asc' | 'desc'>('desc');
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState<number>(() =>
    stored(PAGE_SIZE_KEY, (raw) =>
      (PAGE_SIZES as readonly number[]).includes(Number(raw))
        ? Number(raw)
        : PAGE_SIZES[0]
    )
  );
  const [view, setView] = React.useState<LibraryView>(() =>
    stored(VIEW_KEY, (raw) => (raw === 'list' ? 'list' : 'grid'))
  );
  // Phones have no room for the list row, and the grid is one column there.
  const isDesktop = useMediaQuery('(min-width: 640px)');
  const shownView: LibraryView = isDesktop ? view : 'grid';
  const [browsing, setBrowsing] = React.useState<EngineLibraryItem | null>(
    null
  );
  const [inspecting, setInspecting] = React.useState<EngineLibraryItem | null>(
    null
  );
  const [selecting, setSelecting] = React.useState(false);
  // Items rather than keys: a selection spans pages, and blocking needs each
  // one's release keys.
  const [selected, setSelected] = React.useState<
    Map<string, EngineLibraryItem>
  >(new Map());

  // A changed filter starts from the first page, never past the last one.
  React.useEffect(() => setPage(1), [kind, state, search, sort, dir, pageSize]);

  const query = useEngineLibrary({
    kind: kind === 'all' ? undefined : kind,
    states: state === 'all' ? [] : [state],
    search,
    sort,
    dir,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  React.useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);

  const deleteItems = useDeleteItems();
  const clear = useClearLibrary();
  const block = useBlockReleases();
  const unblock = useUnblockReleases();
  const requeue = useRequeue();
  const repair = useRepair();
  const setKept = useSetKept();
  const setProtected = useSetProtected();

  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Map());
  };

  // The targets of whichever dialog is open.
  const [deleting, setDeleting] = React.useState<EngineLibraryItem[]>([]);
  const [blocking, setBlocking] = React.useState<{
    unblock: boolean;
    items: EngineLibraryItem[];
  }>({ unblock: false, items: [] });
  const [unkeeping, setUnkeeping] = React.useState<EngineLibraryItem | null>(
    null
  );

  const confirmDelete = useConfirmationDialog({
    title: deleting.length === 1 ? 'Delete from the library' : 'Delete items',
    description:
      deleting.length === 1
        ? `Remove "${deleting[0]?.name}"? Anything the engine downloaded of it is deleted too.`
        : `Remove ${deleting.length} items? Anything the engine downloaded of them is deleted too.`,
    actionText: 'Delete',
    actionIntent: 'alert-subtle',
    onConfirm: () => {
      const targets = deleting;
      deleteItems.mutateAsync(targets).then((failed) => {
        if (failed)
          toast.error(`${plural(failed, 'item', 'items')} failed to delete`);
        else
          toast.success(
            targets.length === 1 ? 'Deleted' : `${targets.length} deleted`
          );
        exitSelect();
      });
    },
  });

  const clearing =
    kind === 'usenet'
      ? 'every usenet release'
      : kind === 'torrent'
        ? 'every torrent'
        : 'every usenet release and torrent';
  const confirmClear = useConfirmationDialog({
    title: 'Delete everything',
    description: `Remove ${clearing} from the library, including ones still importing, and delete what the engine downloaded of them. Protected ones stay. This can't be undone.`,
    actionText: 'Delete all',
    actionIntent: 'alert-subtle',
    onConfirm: () => {
      clear
        .mutateAsync(kind === 'all' ? undefined : kind)
        .then(() => {
          toast.success('Library cleared');
          exitSelect();
        })
        .catch((e: Error) => toast.error(e.message || 'Failed to clear'));
    },
  });

  const blockCount = blocking.items.length;
  const blockName = blocking.items[0]?.name ?? '';
  const confirmBlock = useConfirmationDialog({
    title: `${blocking.unblock ? 'Unblock' : 'Block'} ${blockCount > 1 ? 'releases' : 'release'}`,
    description: blocking.unblock
      ? `Allow ${blockCount > 1 ? `${blockCount} releases` : `"${blockName}"`} again on this instance? Its local verdict goes, and remote lists stop filtering it.`
      : `Mark ${blockCount > 1 ? `${blockCount} releases` : `"${blockName}"`} dead on this instance's release blocklist? Their streams stop appearing in results; undo it from the Blocklists page.`,
    actionText: blocking.unblock ? 'Unblock' : 'Block',
    actionIntent: blocking.unblock ? 'primary-subtle' : 'alert-subtle',
    onConfirm: () => {
      const { unblock: undo, items: targets } = blocking;
      (undo ? unblock : block)
        .mutateAsync(targets)
        .then(() => {
          const verb = undo ? 'unblocked' : 'blocked';
          toast.success(
            targets.length === 1
              ? `Release ${verb}`
              : `${targets.length} releases ${verb}`
          );
          exitSelect();
        })
        .catch((e: Error) =>
          toast.error(e.message || 'Blocklist update failed')
        );
    },
  });

  const keep = (item: EngineLibraryItem, value: boolean) =>
    setKept
      .mutateAsync({ hash: item.id, keep: value })
      .then(() =>
        toast.success(
          value ? 'Downloading it whole' : 'Streaming it from the swarm'
        )
      )
      .catch((e: Error) => toast.error(e.message || 'Could not change it'));

  const confirmUnkeep = useConfirmationDialog({
    title: 'Stream only',
    description: `Stop keeping "${unkeeping?.name}"? What was downloaded of it is deleted, and it streams from its swarm when played.`,
    actionText: 'Stream only',
    actionIntent: 'alert-subtle',
    onConfirm: () => {
      if (unkeeping) void keep(unkeeping, false);
    },
  });

  const actions: LibraryActions = {
    browse: setBrowsing,
    details: setInspecting,
    block(targets) {
      setBlocking({ unblock: false, items: targets });
      confirmBlock.open();
    },
    unblock(targets) {
      setBlocking({ unblock: true, items: targets });
      confirmBlock.open();
    },
    requeue(targets) {
      const usable = targets.filter(canRequeue);
      const ids = {
        usenet: usable.filter((i) => i.kind === 'usenet').map((i) => i.id),
        torrent: usable.filter((i) => i.kind === 'torrent').map((i) => i.id),
      };
      if (ids.usenet.length + ids.torrent.length === 0) {
        toast.error('None of these can be imported again');
        return;
      }
      requeue
        .mutateAsync(ids)
        .then((res) => {
          if (!res.requeued) toast.error(res.error ?? 'Import failed');
          else if (res.failed) {
            toast.warning(
              `${res.requeued} queued, ${res.failed} failed: ${res.error ?? ''}`
            );
          } else {
            toast.success(
              plural(res.requeued, 'import queued', 'imports queued')
            );
          }
          exitSelect();
        })
        .catch((e: Error) => toast.error(e.message || 'Import failed'));
    },
    repair(item) {
      // Reported as they are: "deferred" and "not linked" are neither
      // success nor failure, and tell the person where to look.
      repair
        .mutateAsync(item)
        .then(({ outcome }) => {
          if (outcome === 'repaired') {
            toast.success('Marked failed; a replacement will be grabbed');
          } else if (outcome === 'already-handled') {
            toast.info('The download client had already failed it');
          } else if (outcome === 'not-linked') {
            toast.error('No configured app has a grab for this download');
          } else if (outcome === 'deferred') {
            toast.warning('Replacing is backing off after an earlier error');
          } else {
            toast.error('Replacing gave up; see the details');
          }
        })
        .catch((e: Error) => toast.error(e.message || 'Replacing failed'));
    },
    remove(targets) {
      setDeleting(targets);
      confirmDelete.open();
    },
    setKept(item, value) {
      if (value) void keep(item, true);
      else {
        setUnkeeping(item);
        confirmUnkeep.open();
      }
    },
    setProtected(item, value) {
      setProtected
        .mutateAsync({ item, protected: value })
        .then(() =>
          toast.success(
            value ? 'Protected until you delete it' : 'No longer protected'
          )
        )
        .catch((e: Error) => toast.error(e.message || 'Could not change it'));
    },
  };

  const toggle = (item: EngineLibraryItem, value: boolean) =>
    setSelected((current) => {
      const next = new Map(current);
      if (value) next.set(itemKey(item), item);
      else next.delete(itemKey(item));
      return next;
    });
  const selectable = items.filter((i) => !i.protected);
  const allSelected =
    selectable.length > 0 && selectable.every((i) => selected.has(itemKey(i)));
  const toggleAll = () =>
    setSelected((current) => {
      const next = new Map(current);
      for (const item of selectable) {
        if (allSelected) next.delete(itemKey(item));
        else next.set(itemKey(item), item);
      }
      return next;
    });
  const chosen = [...selected.values()];

  return (
    <LibraryActionsContext.Provider value={actions}>
      <div className="space-y-4 overflow-x-hidden">
        <AddCard />

        <div className="flex flex-col gap-2 page-xl:flex-row page-xl:items-center">
          <TextInput
            leftIcon={<BiSearch />}
            placeholder="Search by name…"
            value={searchInput}
            onValueChange={setSearchInput}
            fieldClass="page-xl:flex-1 page-xl:min-w-0"
          />
          <div className="flex flex-col gap-2 page-sm:flex-row page-sm:flex-wrap page-sm:items-center page-xl:shrink-0">
            <Select
              value={kind}
              options={KIND_OPTIONS}
              onValueChange={(v) => setKind(v as EngineLibraryKind | 'all')}
              fieldClass="page-sm:w-44 page-sm:flex-auto page-xl:flex-none"
            />
            <Select
              value={state}
              options={STATE_OPTIONS}
              onValueChange={(v) => setState(v as EngineLibraryState | 'all')}
              fieldClass="page-sm:w-36 page-sm:flex-auto page-xl:flex-none"
            />
            <div className="flex items-stretch gap-2 page-sm:flex-auto page-xl:flex-none">
              <Select
                value={sort}
                options={SORT_OPTIONS}
                onValueChange={(v) => {
                  setSort(v as EngineLibrarySort);
                  setDir(DEFAULT_DIR[v as EngineLibrarySort]);
                }}
                fieldClass="page-sm:w-40 page-sm:flex-auto page-xl:flex-none"
              />
              <ToolButton
                label={dir === 'asc' ? 'Ascending' : 'Descending'}
                icon={dir === 'asc' ? <BiSortUp /> : <BiSortDown />}
                intent="gray-outline"
                onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              />
            </div>
            <Select
              value={String(pageSize)}
              options={PAGE_SIZE_OPTIONS}
              onValueChange={(v) => {
                setPageSize(Number(v));
                store(PAGE_SIZE_KEY, v);
              }}
              fieldClass="page-sm:w-32 page-sm:flex-auto page-xl:flex-none"
            />
            <div className="flex items-center justify-between gap-2 page-sm:justify-start page-sm:shrink-0">
              <div className="hidden page-sm:block">
                <ViewToggle
                  value={view}
                  onChange={(v) => {
                    setView(v);
                    store(VIEW_KEY, v);
                  }}
                />
              </div>
              <div className="flex items-center gap-1.5">
                {selecting ? (
                  <>
                    <span className="text-xs text-[--muted] tabular-nums">
                      {selected.size} selected
                    </span>
                    <ToolButton
                      label={allSelected ? 'Clear selection' : 'Select all'}
                      icon={
                        allSelected ? <BiCheckbox /> : <BiCheckboxChecked />
                      }
                      disabled={selectable.length === 0}
                      onClick={toggleAll}
                    />
                    <ToolButton
                      label="Import selected again"
                      icon={<BiRefresh />}
                      loading={requeue.isPending}
                      disabled={!chosen.some(canRequeue)}
                      onClick={() => actions.requeue(chosen)}
                    />
                    <ToolButton
                      label="Block selected releases"
                      icon={<BiBlock />}
                      disabled={!chosen.some((i) => i.releaseKeys.length > 0)}
                      onClick={() =>
                        actions.block(
                          chosen.filter((i) => i.releaseKeys.length)
                        )
                      }
                    />
                    <ToolButton
                      label="Delete selected"
                      icon={<BiTrash />}
                      intent="alert-subtle"
                      disabled={chosen.length === 0}
                      onClick={() => actions.remove(chosen)}
                    />
                    <ToolButton
                      label="Done"
                      icon={<BiX />}
                      intent="gray-outline"
                      onClick={exitSelect}
                    />
                  </>
                ) : (
                  <>
                    <ToolButton
                      label="Delete all"
                      icon={<BiTrash />}
                      intent="alert-subtle"
                      loading={clear.isPending}
                      onClick={confirmClear.open}
                    />
                    <ToolButton
                      label="Select"
                      icon={<BiSelectMultiple />}
                      intent="gray-outline"
                      disabled={items.length === 0}
                      onClick={() => setSelecting(true)}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <DashboardQueryBoundary
          query={query}
          errorTitle="Failed to load the library"
        >
          {(data) =>
            data.items.length === 0 ? (
              <Card className="p-6 text-center text-sm text-[--muted]">
                {search.trim() || kind !== 'all' || state !== 'all'
                  ? 'Nothing matches these filters.'
                  : 'Nothing here yet. Add an NZB or a torrent above, or play one.'}
              </Card>
            ) : (
              <div
                className={cn(
                  shownView === 'grid'
                    ? 'grid gap-3 page-sm:grid-cols-2 page-xl:grid-cols-3 3xl:grid-cols-4 5xl:grid-cols-5'
                    : 'flex flex-col gap-2'
                )}
              >
                {data.items.map((item) => (
                  <ItemCard
                    key={itemKey(item)}
                    item={item}
                    view={shownView}
                    selecting={selecting}
                    selected={selected.has(itemKey(item))}
                    onToggle={toggle}
                  />
                ))}
              </div>
            )
          }
        </DashboardQueryBoundary>

        {pages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[--muted] tabular-nums">
              Showing {(page - 1) * pageSize + (items.length > 0 ? 1 : 0)}–
              {Math.min(page * pageSize, total)} of {total}
            </span>
            <Pagination>
              <PaginationTrigger
                direction="previous"
                isDisabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              />
              {pageWindow(page, pages).map((p, i) =>
                p === '…' ? (
                  <PaginationEllipsis key={`gap-${i}`} />
                ) : (
                  <PaginationItem
                    key={p}
                    value={p}
                    data-selected={p === page}
                    onClick={() => setPage(p)}
                  />
                )
              )}
              <PaginationTrigger
                direction="next"
                isDisabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
              />
            </Pagination>
          </div>
        )}

        <FileBrowser item={browsing} onClose={() => setBrowsing(null)} />
        <ItemDetails item={inspecting} onClose={() => setInspecting(null)} />
        <ConfirmationDialog {...confirmDelete} />
        <ConfirmationDialog {...confirmClear} />
        <ConfirmationDialog {...confirmBlock} />
        <ConfirmationDialog {...confirmUnkeep} />
      </div>
    </LibraryActionsContext.Provider>
  );
}
