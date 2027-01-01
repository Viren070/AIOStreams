import React from 'react';
import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { toast } from '@/lib/toast';
import {
  BiCheck,
  BiChevronDown,
  BiChevronUp,
  BiDotsVerticalRounded,
  BiDownload,
  BiGridAlt,
  BiListUl,
} from 'react-icons/bi';
import { Badge } from '@aiostreams/ui/badge';
import { Button, IconButton } from '@aiostreams/ui/button';
import { Checkbox } from '@aiostreams/ui/checkbox';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@aiostreams/ui/context-menu';
import { DropdownMenu, DropdownMenuItem } from '@aiostreams/ui/dropdown-menu';
import { Skeleton } from '@aiostreams/ui/skeleton';
import { LuffyError } from '@aiostreams/ui/shared/luffy-error';
import {
  ConfirmationDialog,
  useConfirmationDialog,
} from '@aiostreams/ui/shared/confirmation-dialog';
import { cn } from '@aiostreams/ui/core/styling';
import { useSession } from '@/lib/jellyfin/session';
import { useFeature } from '@/lib/jellyfin/server-info';
import {
  useActivity,
  useHistory,
  useOwnHistory,
  useOwnSessions,
  useOwnTotals,
} from '@/lib/jellyfin/history';
import { useClearHistory, useSetPlayed } from '@/lib/jellyfin/watch-state';
import { posterUrl, landscapeUrls } from '@/lib/artwork/urls';
import {
  clock,
  dateFormat,
  duration,
  episodeCode,
  hourCycle,
  relativeTime,
} from '@/lib/format';
import { href, itemPath, navigate, to } from '@/lib/paths';
import { currentHost, haptic } from '@/lib/hosts';
import { tvLayout } from '@/lib/device';
import { PageBody, PageHeader } from '@/components/shell/page';
import { SessionsRow } from './_components/sessions';
import { PillTabs } from '@/components/pill-tabs';
import { BarButton } from '@/components/filter-bar';
import { Artwork, type ArtworkSource } from '@/components/media/cards';
import { UserAvatar } from '@/components/user-avatar';
import type { HistoryEntry, WebUser } from '@/lib/jellyfin/types';
import { Anchor } from '@/components/anchor';
import { useInView } from '@/hooks/use-in-view';

type View = 'days' | 'table';

/* Null where the server gave no date, as for plays a tracker listed undated. */
const at = (e: HistoryEntry) => e.lastPlayedAt ?? (e.sortAt || null);

export function HistoryPage() {
  // Without the server's history, the signed-in user's own plays and sessions.
  const full = useFeature('history');
  const activity = useActivity(full);
  const ownSessions = useOwnSessions(!full);
  const users = activity.data?.users ?? [];
  const sessions = (full ? activity.data?.sessions : ownSessions.data) ?? [];
  const owners = users.filter((u) => u.counts);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [localOnly, setLocalOnly] = React.useState(false);
  const [view, setView] = React.useState<View>('days');
  const fullHistory = useHistory(userId, localOnly, full);
  const ownHistory = useOwnHistory(!full);
  const history = full ? fullHistory : ownHistory;
  const entries = React.useMemo(
    () => history.data?.pages.flatMap((p) => p.items) ?? [],
    [history.data]
  );
  // A server that ignores the played filter answers with its catalogs instead.
  const unlisted = !full && entries.some((e) => !e.played);
  const names = React.useMemo(
    () => new Map(users.map((u) => [u.user.Id!, u.user.Name ?? ''])),
    [users]
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = history;
  const sentinel = useInView<HTMLDivElement>(
    () => {
      if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
    },
    '600px',
    [hasNextPage, isFetchingNextPage, unlisted]
  );

  const selected = owners.find((u) => u.user.Id === userId);

  return (
    <PageBody>
      <PageHeader
        title={<Trans>Activity</Trans>}
        bar={
          <>
            <PillTabs<View>
              pick="press"
              name="history-view"
              options={[
                { value: 'days', label: t`Group by day`, icon: <BiGridAlt /> },
                { value: 'table', label: t`Table`, icon: <BiListUl /> },
              ]}
              value={view}
              onChange={setView}
            />
            {full && (
              <PillTabs
                pick="press"
                name="source"
                options={[
                  { value: false, label: t`Everything` },
                  { value: true, label: t`Played here` },
                ]}
                value={localOnly}
                onChange={setLocalOnly}
              />
            )}
            {full && <ExportButton />}
            {full && selected && <ResetButton owner={selected} />}
          </>
        }
      />
      {!full && !unlisted && <OwnTotals />}

      <SessionsRow sessions={sessions} />

      {owners.length > 1 && (
        <UserChips
          owners={owners}
          users={users}
          selected={userId}
          onSelect={setUserId}
        />
      )}

      {history.isError ? (
        <LuffyError title={t`Could not load the history`} />
      ) : history.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : unlisted ? (
        <p className="fold-lead text-[--muted]">
          <Trans>This server can&apos;t list what you&apos;ve watched.</Trans>
        </p>
      ) : !entries.length ? (
        <p className="text-[--muted]">
          <Trans>Nothing watched yet.</Trans>
        </p>
      ) : view === 'days' ? (
        <Days entries={entries} names={userId ? null : names} />
      ) : (
        <HistoryTable entries={entries} names={userId ? null : names} />
      )}
      {isFetchingNextPage && <Skeleton className="h-24 w-full rounded-xl" />}
      {!unlisted && <div ref={sentinel} />}
    </PageBody>
  );
}

function watchedLine(movieCount: number, episodeCount: number) {
  if (movieCount && episodeCount) {
    const movies = plural(movieCount, { one: '# movie', other: '# movies' });
    const episodes = plural(episodeCount, {
      one: '# episode',
      other: '# episodes',
    });
    return t`${movies} and ${episodes} watched`;
  }
  // Whole messages, as some languages make "watched" agree with the count.
  if (movieCount)
    return plural(movieCount, {
      one: '# movie watched',
      other: '# movies watched',
    });
  if (episodeCount)
    return plural(episodeCount, {
      one: '# episode watched',
      other: '# episodes watched',
    });
  return null;
}

function OwnTotals() {
  const totals = useOwnTotals(true);
  const { inProgress, favorites } = totals;
  const parts = [
    watchedLine(totals.movies ?? 0, totals.episodes ?? 0),
    inProgress
      ? plural(inProgress, { one: '# in progress', other: '# in progress' })
      : null,
    favorites
      ? plural(favorites, { one: '# favourite', other: '# favourites' })
      : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  return <p className="text-sm text-[--muted]">{parts.join(' · ')}</p>;
}

function UserChips({
  owners,
  users,
  selected,
  onSelect,
}: {
  owners: WebUser[];
  users: WebUser[];
  selected: string | null;
  onSelect: (userId: string | null) => void;
}) {
  if (owners.length < 2) return null;
  const sharing = (owner: WebUser) =>
    users
      .filter(
        (u) => u.historyOf === owner.user.Id && u.user.Id !== owner.user.Id
      )
      .map((u) => u.user.Name);
  return (
    <div data-ui="user-chips" className="flex flex-wrap gap-2">
      <Button
        size="sm"
        intent={selected === null ? 'white' : 'gray-outline'}
        className="rounded-full"
        onClick={() => onSelect(null)}
      >
        <Trans>Everyone</Trans>
      </Button>
      {owners.map((owner) => {
        const shared = sharing(owner);
        return (
          <Button
            key={owner.user.Id}
            size="sm"
            intent={selected === owner.user.Id ? 'white' : 'gray-outline'}
            className="rounded-full"
            leftIcon={
              <UserAvatar
                name={owner.user.Name}
                src={owner.avatar}
                className="size-5 text-[10px]"
              />
            }
            onClick={() => onSelect(owner.user.Id!)}
          >
            {owner.user.Name}
            {shared.length > 0 && (
              <span className="ms-1 text-[--muted]">+ {shared.join(', ')}</span>
            )}
            <span className="ms-2 tabular-nums text-[--muted]">
              {owner.counts?.played ?? 0}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

/** A day's plays, with a show's episodes folded into one tile. */
interface Tile {
  key: string;
  entries: HistoryEntry[];
  show: boolean;
}

interface Day {
  key: string;
  date: Date | null;
  tiles: Tile[];
  runtimeMs: number;
}

function groupByDay(entries: HistoryEntry[]): Day[] {
  const days = new Map<string, Day>();
  for (const entry of entries) {
    const when = at(entry);
    const date = when ? new Date(when) : null;
    const key = date?.toDateString() ?? 'undated';
    let day = days.get(key);
    if (!day) {
      day = { key, date, tiles: [], runtimeMs: 0 };
      days.set(key, day);
    }
    const show = entry.kind === 'episode' && !!entry.item.SeriesId;
    const tileKey = `${entry.userId}|${show ? entry.item.SeriesId : entry.itemKey}`;
    let tile = day.tiles.find((t) => t.key === tileKey);
    if (!tile) {
      tile = { key: tileKey, entries: [], show };
      day.tiles.push(tile);
    }
    tile.entries.push(entry);
    if (entry.played && date) day.runtimeMs += entry.durationMs;
  }
  const all = [...days.values()];
  return [...all.filter((d) => d.date), ...all.filter((d) => !d.date)];
}

function Days({
  entries,
  names,
}: {
  entries: HistoryEntry[];
  names: Map<string, string> | null;
}) {
  const days = React.useMemo(() => groupByDay(entries), [entries]);
  return (
    <div data-nav-start className="space-y-8">
      {days.map((day) => (
        <section key={day.key} data-ui="history-day" className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 data-ui="section-title" className="text-lg font-semibold">
              {(day.date &&
                dateFormat({
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }).format(day.date)) ??
                t`Date not known`}
            </h2>
            {day.runtimeMs > 0 && (
              <span className="text-sm text-[--muted]">
                <Watched ms={day.runtimeMs} />
              </span>
            )}
          </div>
          <div
            data-ui="history-tiles"
            className="fold-halves grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3"
          >
            {day.tiles.map((tile) => (
              <DayTile key={tile.key} tile={tile} names={names} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Watched({ ms }: { ms: number }) {
  const time = duration(ms);
  return <Trans>{time} watched</Trans>;
}

function DayTile({
  tile,
  names,
}: {
  tile: Tile;
  names: Map<string, string> | null;
}) {
  const { client } = useSession();
  const [open, setOpen] = React.useState(false);
  const first = tile.entries[0];
  const item = first.item;
  const sorted = [...tile.entries].sort(
    (a, b) =>
      (a.item.ParentIndexNumber ?? 0) - (b.item.ParentIndexNumber ?? 0) ||
      (a.item.IndexNumber ?? 0) - (b.item.IndexNumber ?? 0)
  );
  const episodeCount = sorted.length;
  const many = episodeCount > 1;
  const titlePath = to.item(
    tile.show && item.SeriesId ? item.SeriesId : item.Id!
  );
  const range = many
    ? `${episodeCode(sorted[0].item.ParentIndexNumber, sorted[0].item.IndexNumber)} – ${episodeCode(
        sorted[sorted.length - 1].item.ParentIndexNumber,
        sorted[sorted.length - 1].item.IndexNumber
      )}`
    : null;
  const tv = tvLayout();
  const name = tile.show ? item.SeriesName || item.Name : item.Name;
  const toggle = () => setOpen((v) => !v);
  const toggleLabel = open ? t`Hide episodes` : t`Show episodes`;
  const poster = (
    <Poster src={(width) => posterUrl(client, item, { maxWidth: width })} />
  );

  const box = (
    <div
      data-ui="history-tile"
      data-open={open || undefined}
      className={cn(
        'rounded-xl border border-white/5 bg-gray-950/60',
        open && 'md:col-span-2 fold-book:col-span-1 2xl:col-span-3'
      )}
    >
      <div
        data-nav-box={tv || undefined}
        className={cn('flex gap-3 p-3', tv && 'relative')}
      >
        {tv && many ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={toggleLabel}
            onClick={toggle}
            data-nav-card
            data-focus="own"
            className={cn('w-14 flex-none', ROW_LINK, 'after:rounded-xl')}
          >
            {poster}
          </button>
        ) : (
          <Anchor
            href={href(titlePath)}
            aria-label={name ?? undefined}
            data-nav-card={tv || undefined}
            data-focus={tv ? 'own' : undefined}
            className={cn(
              'w-14 flex-none',
              tv && [ROW_LINK, 'after:rounded-xl']
            )}
          >
            {poster}
          </Anchor>
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          {tv ? (
            <p className="truncate font-semibold">{name}</p>
          ) : (
            <Anchor
              href={href(titlePath)}
              className="block truncate font-semibold hover:underline"
            >
              {name}
            </Anchor>
          )}
          {names && (
            <p className="truncate text-xs text-[--muted]">
              {names.get(first.userId)}
            </p>
          )}
          {tile.show && many && (
            <p className="text-sm">
              <span className="font-medium text-brand-300">
                {plural(episodeCount, {
                  one: '# episode',
                  other: '# episodes',
                })}
              </span>{' '}
              <span className="text-[--muted]">{range}</span>
            </p>
          )}
          {!many && <EntryLine entry={first} showName={tile.show} />}
        </div>
        {(many || !tv) && (
          <div className="flex flex-none flex-col items-end justify-between">
            {!many ? (
              <EntryMenu entries={[first]} />
            ) : tv ? (
              <span className="flex size-6 items-center justify-center text-gray-300">
                {open ? <BiChevronUp /> : <BiChevronDown />}
              </span>
            ) : (
              <>
                <IconButton
                  size="xs"
                  intent="gray-basic"
                  icon={open ? <BiChevronUp /> : <BiChevronDown />}
                  aria-label={toggleLabel}
                  onClick={toggle}
                />
                <EntryMenu entries={sorted} />
              </>
            )}
          </div>
        )}
      </div>
      {open && (
        <div className="grid grid-cols-1 gap-2 border-t border-white/5 p-3 sm:grid-cols-2 fold-book:grid-cols-1 lg:grid-cols-3">
          {sorted.map((entry) => (
            <EntryRow key={entry.itemKey} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
  if (!tv) return box;
  return (
    <HeldEntryMenu
      entries={many ? sorted : [first]}
      onOpen={many ? () => navigate(titlePath) : undefined}
    >
      {box}
    </HeldEntryMenu>
  );
}

const ROW_LINK =
  "after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[--ring] [[data-tv]_&]:focus-visible:after:ring-[3px]";

function EntryRow({ entry }: { entry: HistoryEntry }) {
  const { client } = useSession();
  const tv = tvLayout();
  const row = (
    <div
      data-ui="history-entry"
      data-nav-box={tv || undefined}
      className={cn(
        'flex items-center gap-3 rounded-lg bg-gray-900/60 p-2',
        tv && 'relative'
      )}
    >
      <Anchor
        href={href(itemPath(entry.item))}
        data-nav-card={tv || undefined}
        data-focus={tv ? 'own' : undefined}
        className={cn('w-24 flex-none', tv && [ROW_LINK, 'after:rounded-lg'])}
      >
        <div className="relative aspect-video overflow-hidden rounded-md bg-gray-900">
          <Artwork
            src={(width) =>
              landscapeUrls(client, entry.item, { maxWidth: width })
            }
            alt=""
          />
        </div>
      </Anchor>
      <div className="min-w-0 flex-1">
        <EntryLine entry={entry} showName />
      </div>
      {!tv && <EntryMenu entries={[entry]} />}
    </div>
  );
  return tv ? <HeldEntryMenu entries={[entry]}>{row}</HeldEntryMenu> : row;
}

function EntryLine({
  entry,
  showName,
}: {
  entry: HistoryEntry;
  showName: boolean;
}) {
  const item = entry.item;
  const code = episodeCode(item.ParentIndexNumber, item.IndexNumber);
  return (
    <div className="min-w-0 space-y-0.5 text-sm">
      {showName && entry.kind === 'episode' && (
        <p className="truncate">
          <span className="font-medium text-brand-300">{code}</span> {item.Name}
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-[--muted]">
        {at(entry) && <span>{relativeTime(at(entry)!)}</span>}
        <Status entry={entry} />
        {entry.tracker && (
          <Badge size="sm" intent="gray">
            {entry.tracker}
          </Badge>
        )}
      </p>
    </div>
  );
}

function Status({ entry }: { entry: HistoryEntry }) {
  const { playCount } = entry;
  if (entry.played) {
    return (
      <span className="flex items-center gap-0.5 text-green-300">
        <BiCheck />
        {entry.playCount > 1 ? t`Watched ×${playCount}` : t`Watched`}
      </span>
    );
  }
  return (
    <span>
      {clock(entry.positionMs)}
      {entry.durationMs ? ` / ${clock(entry.durationMs)}` : ''}
    </span>
  );
}

function Poster({ src }: { src: ArtworkSource }) {
  return (
    <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-gray-900">
      <Artwork src={src} alt="" />
    </div>
  );
}

/** What can be done to one entry, or every episode in a folded tile. */
function useEntryActions(entries: HistoryEntry[], onOpen?: () => void) {
  const { user } = useSession();
  const full = useFeature('history');
  const activity = useActivity(full);
  const setPlayed = useSetPlayed();
  const clear = useClearHistory();
  const owner = entries[0].userId;
  // Marking plays as that user, which its PIN guards.
  const locked =
    owner !== user.Id &&
    !!activity.data?.users.find((u) => u.user.Id === owner)?.locked;
  const watched = locked ? [] : entries.filter((e) => e.played);

  const unmark = async () => {
    for (const e of watched) {
      await setPlayed.mutateAsync({
        itemId: e.item.Id!,
        played: false,
        userId: e.userId,
      });
    }
    toast.success(t`Marked unwatched`);
  };

  const remove = () =>
    clear.mutate(
      {
        userId: entries[0].userId,
        itemKeys: entries.map((e) => e.itemKey),
      },
      { onSuccess: () => toast.success(t`Removed from history`) }
    );

  const open =
    onOpen ??
    (entries.length === 1
      ? () => navigate(itemPath(entries[0].item))
      : undefined);
  return [
    open && { label: t`Open`, run: open, className: undefined },
    watched.length > 0 && {
      label: t`Mark unwatched`,
      run: () => void unmark(),
      className: undefined,
    },
    full && {
      label: t`Remove from history`,
      run: remove,
      className: 'text-red-300',
    },
  ].filter((a) => !!a);
}

function EntryMenu({ entries }: { entries: HistoryEntry[] }) {
  const actions = useEntryActions(entries);
  return (
    <DropdownMenu
      data-ui="history-entry-menu"
      align="end"
      trigger={
        <IconButton
          size="xs"
          intent="gray-basic"
          icon={<BiDotsVerticalRounded />}
          aria-label={t`Actions`}
        />
      }
    >
      {actions.map((a) => (
        <DropdownMenuItem key={a.label} onClick={a.run} className={a.className}>
          {a.label}
        </DropdownMenuItem>
      ))}
    </DropdownMenu>
  );
}

/** A remote can't reach a button inside a tile, so a held Select opens this. */
function HeldEntryMenu({
  entries,
  onOpen,
  children,
}: {
  entries: HistoryEntry[];
  onOpen?: () => void;
  children: React.ReactElement;
}) {
  const actions = useEntryActions(entries, onOpen);
  return (
    <ContextMenu modal={false} onOpenChange={(on) => on && haptic('impact')}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent data-ui="history-entry-menu">
        {actions.map((a) => (
          <ContextMenuItem
            key={a.label}
            onClick={a.run}
            className={a.className}
          >
            {a.label}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}

function ResetButton({ owner }: { owner: WebUser }) {
  const clear = useClearHistory();
  const name = owner.user.Name ?? '';
  const confirm = useConfirmationDialog({
    title: t`Reset ${name}'s history`,
    description: t`Watched marks and resume points are removed from this server. Favourites stay. Titles a tracker still lists come back when it next syncs.`,
    actionText: t`Reset history`,
    onConfirm: () =>
      clear.mutate(
        { userId: owner.user.Id! },
        {
          onSuccess: ({ cleared }) =>
            toast.success(
              plural(cleared, {
                one: 'Removed # title from the history',
                other: 'Removed # titles from the history',
              })
            ),
        }
      ),
  });
  return (
    <>
      <Button
        size="sm"
        intent="alert-subtle"
        className="flex-none rounded-full"
        loading={clear.isPending}
        onClick={confirm.open}
      >
        <Trans>Reset</Trans>
      </Button>
      <ConfirmationDialog {...confirm} />
    </>
  );
}

function ExportButton() {
  const { client } = useSession();
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const data = await client.get<unknown>('/AIOStreams/History/Export');
      const name = `watch-history-${new Date().toISOString().slice(0, 10)}.json`;
      const text = JSON.stringify(data, null, 2);
      const save = currentHost().saveFile;
      if (save) save(name, 'application/json', text);
      else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(
          new Blob([text], { type: 'application/json' })
        );
        link.download = name;
        link.click();
        URL.revokeObjectURL(link.href);
      }
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <BarButton icon={<BiDownload />} disabled={busy} onClick={run}>
      <Trans>Export</Trans>
    </BarButton>
  );
}

/** The table view, which removes entries in bulk. */
function HistoryTable({
  entries,
  names,
}: {
  entries: HistoryEntry[];
  names: Map<string, string> | null;
}) {
  const { client } = useSession();
  // Removing, and so selecting, needs the server's history.
  const full = useFeature('history');
  const clear = useClearHistory();
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const selected = picked.size;
  const keyOf = (e: HistoryEntry) => `${e.userId}|${e.itemKey}`;
  const toggle = (e: HistoryEntry) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(keyOf(e))) next.add(keyOf(e));
      return next;
    });
  const allPicked = entries.length > 0 && picked.size === entries.length;

  const removePicked = async () => {
    const byUser = new Map<string, string[]>();
    for (const e of entries) {
      if (!picked.has(keyOf(e))) continue;
      byUser.set(e.userId, [...(byUser.get(e.userId) ?? []), e.itemKey]);
    }
    let removed = 0;
    for (const [userId, itemKeys] of byUser) {
      removed += (await clear.mutateAsync({ userId, itemKeys })).cleared;
    }
    setPicked(new Set());
    toast.success(
      plural(removed, {
        one: 'Removed # from the history',
        other: 'Removed # from the history',
      })
    );
  };

  return (
    <div className="space-y-3">
      {picked.size > 0 && (
        <div
          data-sticky
          className="sticky top-[calc(0.5rem+env(safe-area-inset-top))] z-[5] flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-gray-950/95 p-3 backdrop-blur"
        >
          <span className="text-sm">
            {plural(selected, { one: '# selected', other: '# selected' })}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              intent="gray-outline"
              className="rounded-full"
              onClick={() => setPicked(new Set())}
            >
              <Trans>Clear selection</Trans>
            </Button>
            <Button
              size="sm"
              intent="alert-subtle"
              className="rounded-full"
              loading={clear.isPending}
              onClick={() => void removePicked()}
            >
              <Trans>Remove from history</Trans>
            </Button>
          </div>
        </div>
      )}
      <div
        data-ui="history-table"
        className="overflow-x-auto rounded-xl border border-white/5"
      >
        <table className="w-full text-sm">
          <thead className="bg-gray-900/60 text-start text-xs uppercase text-[--muted]">
            <tr>
              {full && (
                <th className="w-10 p-3">
                  <Checkbox
                    value={allPicked}
                    onValueChange={() =>
                      setPicked(
                        allPicked ? new Set() : new Set(entries.map(keyOf))
                      )
                    }
                    aria-label={t`Select all`}
                  />
                </th>
              )}
              <th className="p-3">
                <Trans>Title</Trans>
              </th>
              {names && (
                <th className="hidden p-3 sm:table-cell">
                  <Trans>Profile</Trans>
                </th>
              )}
              <th className="p-3">
                <Trans>Status</Trans>
              </th>
              <th className="hidden p-3 md:table-cell">
                <Trans>When</Trans>
              </th>
              {full && (
                <th className="hidden p-3 md:table-cell">
                  <Trans>Source</Trans>
                </th>
              )}
              <th className="w-10 p-3" />
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, i) => {
              const item = entry.item;
              return (
                <tr
                  key={keyOf(entry)}
                  className={cn(
                    'border-t border-white/5',
                    picked.has(keyOf(entry)) && 'bg-brand-500/5'
                  )}
                >
                  {full && (
                    <td className="p-3">
                      <Checkbox
                        value={picked.has(keyOf(entry))}
                        onValueChange={() => toggle(entry)}
                        aria-label={t`Select`}
                      />
                    </td>
                  )}
                  <td data-nav-start={i === 0 || undefined} className="p-3">
                    <Anchor
                      href={href(itemPath(item))}
                      className="flex items-center gap-3 hover:underline"
                    >
                      <span className="w-8 flex-none">
                        <Poster
                          src={(width) =>
                            posterUrl(client, item, { maxWidth: width })
                          }
                        />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {entry.kind === 'episode'
                            ? item.SeriesName || item.Name
                            : item.Name}
                        </span>
                        {entry.kind === 'episode' && (
                          <span className="block truncate text-xs text-[--muted]">
                            {episodeCode(
                              item.ParentIndexNumber,
                              item.IndexNumber
                            )}{' '}
                            {item.Name}
                          </span>
                        )}
                        {at(entry) && (
                          <span className="block text-xs text-[--muted] md:hidden">
                            {relativeTime(at(entry)!)}
                          </span>
                        )}
                      </span>
                    </Anchor>
                  </td>
                  {names && (
                    <td className="hidden p-3 text-[--muted] sm:table-cell">
                      {names.get(entry.userId)}
                    </td>
                  )}
                  <td className="whitespace-nowrap p-3 text-xs">
                    <Status entry={entry} />
                  </td>
                  <td className="hidden whitespace-nowrap p-3 text-xs text-[--muted] md:table-cell">
                    {at(entry)
                      ? dateFormat({
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          ...hourCycle(),
                        }).format(at(entry)!)
                      : '—'}
                  </td>
                  {full && (
                    <td className="hidden p-3 text-xs text-[--muted] md:table-cell">
                      {entry.tracker ??
                        (entry.origin === 'local' ? t`Here` : '')}
                    </td>
                  )}
                  <td className="p-3">
                    <EntryMenu entries={[entry]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
