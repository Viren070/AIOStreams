import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { cn } from '@aiostreams/ui/core/styling';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { Skeleton } from '@aiostreams/ui/skeleton';
import { LuffyError } from '@aiostreams/ui/shared/luffy-error';
import { useLiveTvView } from '@/lib/jellyfin/queries';
import {
  ALL,
  FAVOURITES,
  RECENT,
  airingAt,
  endOf,
  lastGroup,
  lastChannelId,
  lastView,
  rememberChannel,
  rememberGroup,
  rememberView,
  setLineup,
  startOf,
  caughtUp,
  useChannelByNumber,
  useChannelGroups,
  useGuideRange,
  useReminders,
  useChannelPages,
  useNow,
  type ChannelGroup,
  type LiveView,
} from '@/features/live-tv/live-tv';
import { currentHost } from '@/lib/hosts';
import { usePageShown } from '@/lib/page-shown';
import { airTime, dayLabel } from '@/lib/format';
import { toast } from 'sonner';
import { lastVersions } from '@/lib/playback/sources';
import {
  canPreview,
  expandPlayback,
  playDocked,
  titleOf,
  usePlayback,
} from '@/lib/playback/session';
import { navigate, to } from '@/lib/paths';
import {
  focusOn,
  isTextField,
  move,
  moveTo,
  navSide,
  pickOnFocus,
  useAction,
  type Direction,
} from '@/lib/input';
import { NumberEntry, useNumberEntry } from '@/features/live-tv/channel-number';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { PAGE_TOP, PageHeader, PageMessage } from '@/components/shell/page';
import { fitsAsPills, PillTabs } from '@/components/pill-tabs';
import { Combobox } from '@aiostreams/ui/combobox';
import { Select } from '@aiostreams/ui/select';
import { useVersionPicker } from '@/features/versions/version-picker';
import {
  BATCH,
  ChannelList,
  useRowSchedules,
} from '@/features/live-tv/channel-list';
import {
  ChannelDetails,
  Preview,
  ProgrammeDetails,
} from './_components/channel-details';
import { Guide, GuidePlaceholder, programmeAt } from './_components/guide';

const WIDE = '(min-width: 1024px)';
// Both panels share the available width throughout the transition. The inner
// sidebar keeps its full width so the group names do not wrap as it slides.
const GROUP_LAYOUT =
  '[container-type:inline-size] [--group-width:min(22vw,16rem)] supports-[width:1cqw]:[--group-width:min(22cqw,16rem)]';
const OWN_GROUPS = new Set([FAVOURITES, RECENT, ALL]);
/** How many more pages a typed number, or a return, loads to find its channel. */
const NUMBER_PAGES = 20;
const DAY_MS = 86_400_000;
/** The days ahead the guide offers, as far as servers keep programmes. */
const GUIDE_DAYS = 7;
/** Moving through the list waits this long before the details follow. */
const DETAILS_DELAY_MS = 150;

/** The window less the bars around the page, so only the list scrolls. */
const PAGE_HEIGHT =
  'h-[calc(100dvh-var(--nav-bar)-var(--mini-bar,0px)-var(--top-bar,0px))]';
const PAGE = cn(
  'relative z-[1] flex flex-col gap-4 px-4 lg:ps-0 lg:pe-10',
  PAGE_TOP,
  PAGE_HEIGHT
);

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);

function dayName(offset: number, dayStart: number): string {
  if (offset === 0) return t`Today`;
  if (offset === 1) return t`Tomorrow`;
  if (offset === -1) return t`Yesterday`;
  return dayLabel(new Date(dayStart).toISOString());
}

/** Days from today the guide covers, by the server's range where it has one. */
function dayOffsets(
  today: number,
  range: { from: number; to: number } | undefined
): number[] {
  const count = (from: number, to: number) => Math.round((to - from) / DAY_MS);
  const back =
    range && range.from < today ? count(midnight(range.from), today) : 0;
  const ahead = range && range.to > today ? count(today, range.to) : GUIDE_DAYS;
  return Array.from({ length: back + ahead }, (_, i) => i - back);
}

function DayPicker({
  days,
  value,
  onChange,
}: {
  days: { value: number; label: string }[];
  value: number;
  onChange(offset: number): void;
}) {
  return (
    <div className="w-44">
      <Select
        data-ui="live-day-picker"
        aria-label={t`Day`}
        className="rounded-full"
        options={days.map((d) => ({ value: String(d.value), label: d.label }))}
        value={String(value)}
        onValueChange={(next) => next && onChange(Number(next))}
      />
    </div>
  );
}

/** On TV, moving through the groups does not pick one until Select is pressed. */
function GroupSidebar({
  groups,
  selected,
  open,
  onSelect,
}: {
  groups: ChannelGroup[];
  open: boolean;
  selected: string;
  onSelect(id: string): void;
}) {
  const start = React.useRef<HTMLButtonElement>(null);
  const shown = usePageShown();
  const entry = groups.some((g) => g.id === selected)
    ? selected
    : groups[0]?.id;
  React.useLayoutEffect(() => {
    if (open && shown && start.current) focusOn(start.current);
    // Only opening the sidebar takes focus, not refreshing its groups.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <div
      data-ui="live-groups-panel"
      data-open={open}
      inert={!open}
      aria-hidden={!open || undefined}
      className={cn(
        'flex min-h-0 flex-none justify-end overflow-hidden transition-[width,margin-inline-end] duration-300 ease-in-out motion-reduce:transition-none',
        open ? 'me-[var(--group-gap,1rem)] w-[var(--group-width)]' : 'me-0 w-0'
      )}
    >
      <aside
        data-ui="live-groups"
        aria-label={t`Groups`}
        data-nav-enter="[aria-current=true]"
        className="w-[var(--group-width)] flex-none space-y-1 overflow-y-auto overscroll-contain rounded-xl bg-[--background] p-2 [scrollbar-width:thin]"
      >
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            ref={g.id === entry ? start : undefined}
            data-ui="live-group"
            data-nav-start={(open && g.id === entry) || undefined}
            aria-current={g.id === selected || undefined}
            className={cn(
              'block w-full rounded-lg px-3 py-2.5 text-start text-sm font-semibold [overflow-wrap:anywhere]',
              g.id === selected ? 'bg-white/20 text-white' : 'hover:bg-white/10'
            )}
            onClick={() => onSelect(g.id)}
          >
            {g.name}
          </button>
        ))}
      </aside>
    </div>
  );
}

export function LiveTvPage({
  group: requested,
  view: requestedView,
}: {
  group?: string;
  view?: string;
}) {
  const view = useLiveTvView();
  const { groups, isLoading: groupsLoading } = useChannelGroups();
  const wanted = requested ?? lastGroup();
  const group = groups.some((g) => g.id === wanted)
    ? wanted
    : groupsLoading
      ? wanted
      : ALL;
  // The picker's last group, which it picks again as the keys come back to it.
  const [addonGroup, setAddonGroup] = React.useState<string>();
  if (
    group !== addonGroup &&
    !OWN_GROUPS.has(group) &&
    groups.some((g) => g.id === group)
  )
    setAddonGroup(group);
  const wide = useMediaQuery(WIDE);
  const tvGroups = !!currentHost().tv && wide;
  const pages = useChannelPages(group, {
    enabled: !!view.data,
    keepPrevious: tvGroups,
  });
  // While a new group loads, the previous rows remain visible but cannot be
  // played or navigated. This also keeps the guide mounted during the slide.
  const switchingGroup = pages.isPlaceholderData;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
  const channels = React.useMemo(
    () => pages.data?.pages.flatMap((p) => p.Items ?? []) ?? [],
    [pages.data]
  );
  const total = pages.data?.pages.at(-1)?.TotalRecordCount ?? channels.length;
  React.useEffect(() => {
    if (!switchingGroup) setLineup(channels);
  }, [channels, switchingGroup]);
  const now = useNow();
  const playback = titleOf(usePlayback());
  const docked = !!playback?.mini;
  const playingId = docked ? playback.itemId : undefined;
  const [groupsOpen, setGroupsOpen] = React.useState(true);
  const shownPage = usePageShown();
  const loading =
    pages.isLoading || view.isLoading || (switchingGroup && !channels.length);
  const pendingFocus = React.useRef<string | null>(null);
  const picker = useVersionPicker();

  // The grid wants a wide screen, and is a TV's only once measured on one.
  const shownView: LiveView =
    requestedView === 'guide' || requestedView === 'list'
      ? requestedView
      : (lastView() ?? 'guide');
  // Without a guide every row would be empty. A guide catalog marks the view, and
  // programmes from channels' own metas show on the lineup's first page.
  const lineupStart = useChannelPages(ALL, { enabled: !!view.data });
  const hasGuide =
    (view.data as { aiostreams?: { guide?: boolean } } | null | undefined)
      ?.aiostreams?.guide === true ||
    !!lineupStart.data?.pages[0]?.Items?.some((c) => c.CurrentProgram);
  const guide = wide && shownView === 'guide' && hasGuide;
  const guideRange = useGuideRange().data;
  const reminders = useReminders();
  const reminded = React.useMemo(
    () => new Set(reminders.list.map((r) => r.id)),
    [reminders.list]
  );
  const [dayOffset, setDayOffset] = React.useState(0);
  const today = midnight(now);
  const dayStart = new Date(today).setDate(
    new Date(today).getDate() + dayOffset
  );
  const [at, setAt] = React.useState(now);

  const [active, setActive] = React.useState(0);
  // The guide and the list move the keys themselves, and the page follows
  // once they rest, so a press redraws only them.
  const following = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(following.current), []);
  // The page puts the keys somewhere on opening, on a typed number and on
  // another day; a view opens where the page last followed them to.
  const [jumps, setJumps] = React.useState(0);
  const place = (row: number, time = at) => {
    clearTimeout(following.current);
    setActive(row);
    setAt(time);
    setJumps((n) => n + 1);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only a jump or another view moves the keys
  const focusFrom = React.useMemo(() => ({ row: active, at }), [jumps, guide]);
  const follow = (row: number, time = at) => {
    rememberChannel(channels[row]?.Id);
    clearTimeout(following.current);
    following.current = setTimeout(() => {
      setActive(row);
      setAt(time);
    }, DETAILS_DELAY_MS);
  };

  /** The channel's index, loading on to it with `pages` left to read. */
  const indexOf = async (match: (c: BaseItemDto) => boolean, pages = 0) => {
    let list = channels;
    let more = hasNextPage;
    let index = list.findIndex(match);
    for (let page = 0; index < 0 && more && page < pages; page++) {
      const next = await fetchNextPage();
      list = next.data?.pages.flatMap((p) => p.Items ?? []) ?? list;
      more = next.hasNextPage;
      index = list.findIndex(match);
    }
    return index;
  };
  // A page kept for Back can be another Live TV.
  const root = React.useRef<HTMLDivElement>(null);
  const find = (selector: string) =>
    root.current?.querySelector<HTMLElement>(selector) ?? null;
  const channelsBox = () => find('[data-ui=guide], [data-ui=channel-list]');
  const channelPane = () => find('[data-ui=live-channel-pane]');
  const focusChannels = () => {
    const grid =
      (!switchingGroup && channelsBox()) || (tvGroups ? channelPane() : null);
    if (grid) focusOn(grid);
  };
  // A group change replaces the page's search and may load a new lineup. Keep
  // a focusable destination even for an empty or still-loading group.
  React.useLayoutEffect(() => {
    if (!shownPage || !tvGroups || groupsOpen) return;
    if (pendingFocus.current === group) {
      pendingFocus.current = null;
      focusChannels();
    } else if (
      !switchingGroup &&
      document.activeElement === channelPane() &&
      channelsBox()
    ) {
      focusChannels();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus after a group or its content renders
  }, [
    shownPage,
    tvGroups,
    groupsOpen,
    group,
    loading,
    switchingGroup,
    guide,
    channels.length,
  ]);

  // The player covers rather than remounts this page. Its drawer can leave
  // focus on the body when the player closes; put it back on the guide.
  const wasShown = React.useRef(shownPage);
  React.useEffect(() => {
    const returned = shownPage && !wasShown.current;
    wasShown.current = shownPage;
    if (!tvGroups || !returned || groupsOpen) return;
    const frame = requestAnimationFrame(() => {
      const focused = document.activeElement;
      if (!focused || focused === document.body || focused.closest('[inert]'))
        focusChannels();
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a return to the page
  }, [shownPage, tvGroups, groupsOpen]);

  useAction(
    'back',
    () => {
      const focused = document.activeElement;
      if (!channelsBox()?.contains(focused) && focused !== channelPane())
        return false;
      if (groupsOpen) {
        const selected = find('[data-ui=live-groups] [data-nav-start]');
        if (!selected) return false;
        focusOn(selected);
      } else setGroupsOpen(true);
    },
    tvGroups
  );
  // Back from the player, the page opens on the channel it was left on, loading
  // on to it; another group looks among what it has, unless a number sent it there.
  const placed = React.useRef<string | null>(null);
  const seeking = React.useRef(false);
  React.useEffect(() => {
    if (!pages.data || switchingGroup || placed.current === group) return;
    const far = placed.current === null || seeking.current;
    const typed = seeking.current;
    placed.current = group;
    seeking.current = false;
    const id = lastChannelId() ?? playingId;
    void indexOf((c) => c.Id === id, id && far ? NUMBER_PAGES : 0).then(
      (index) => {
        place(Math.max(0, index));
        if (typed) focusChannels();
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per group
  }, [pages.data, group, switchingGroup]);

  const { schedules, onRange, range } = useRowSchedules(channels, {
    ...(guide && { from: dayStart, to: dayStart + DAY_MS }),
    pinned: active,
  });
  React.useEffect(() => {
    if (
      !switchingGroup &&
      hasNextPage &&
      !isFetchingNextPage &&
      Math.max(range.last, active) >= channels.length - BATCH
    )
      void fetchNextPage();
  }, [
    switchingGroup,
    range.last,
    active,
    channels.length,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  ]);

  const shown = channels[active] as BaseItemDto | undefined;
  const shownProgrammes = shown ? schedules.get(shown.Id!) : undefined;

  const play = (channel: BaseItemDto) => {
    if (canPreview())
      playDocked({
        itemId: channel.Id!,
        sourceId: lastVersions.get(channel.Id!)?.id ?? '',
        startMs: 0,
      });
    else picker.play(channel);
  };
  const watch = (channel: BaseItemDto) => {
    if (docked && playingId === channel.Id) expandPlayback();
    else play(channel);
  };
  // Up from the channels lands on the group they are from, which a pill
  // focused on the way would pick instead.
  const leaveUp = () => {
    const target =
      find('[data-name=live-group] [aria-selected=true]') ??
      find('[data-ui=live-group-picker]');
    if (target) focusOn(target);
    else if (tvGroups) {
      const view = find('[data-name=live-view] [aria-selected=true]');
      if (view) focusOn(view);
      else move('up');
    }
  };
  // The guide has the programme's details above it, where the list has the groups.
  const leaveGuideUp = () => {
    const target =
      (tvGroups &&
        find(
          '[data-ui=live-top] [data-ui=live-watch], [data-ui=live-top] [data-ui=live-remind]'
        )) ||
      find('[data-ui=live-top] button');
    if (target) focusOn(target);
    else leaveUp();
  };
  // Down from the picker skips the pills, which would pick another group.
  useAction('nav.down', () => {
    if (document.activeElement !== find('[data-ui=live-group-picker]'))
      return false;
    const grid = channelsBox();
    if (grid) focusOn(grid);
    else return pages.isLoading;
  });
  // Toward the pills, the picker goes to the app's own groups.
  const pillsFrom = (side: Direction) => () => {
    const picker = find('[data-ui=live-group-picker]');
    if (
      !picker ||
      side !== navSide('start') ||
      document.activeElement !== picker
    )
      return false;
    const target =
      find('[data-name=live-group] [aria-selected=true]') ??
      find('[data-name=live-group] [data-ui=pill-tab]:last-child');
    if (!target) return false;
    // Narrow windows put the picker on its own line, at the start.
    const at = target.getBoundingClientRect();
    const from = picker.getBoundingClientRect();
    if (side === 'left' ? at.right > from.left : at.left < from.right)
      return false;
    moveTo(target, side);
  };
  useAction('nav.left', pillsFrom('left'));
  useAction('nav.right', pillsFrom('right'));
  // A remote's digits go to the channel with that number, loading on to it.
  // Numbers run through the whole lineup, so one outside the group opens All
  // channels on it.
  const byNumber = useChannelByNumber();
  const goToNumber = async (number: string) => {
    const index = await indexOf(
      (c) => c.ChannelNumber === number,
      NUMBER_PAGES
    );
    if (index >= 0) {
      rememberChannel(channels[index]?.Id);
      place(index);
      if (tvGroups && groupsOpen) {
        pendingFocus.current = group;
        setGroupsOpen(false);
      } else focusChannels();
      return true;
    }
    if (group === ALL) return false;
    const channel = await byNumber(number);
    if (!channel) return false;
    rememberChannel(channel.Id);
    seeking.current = true;
    chooseGroup(ALL);
    if (tvGroups) {
      pendingFocus.current = ALL;
      setGroupsOpen(false);
    }
    return true;
  };
  const numbers = useNumberEntry(
    goToNumber,
    (text) => toast(text),
    loading || switchingGroup
  );
  useAction('player.jump', (digit) => {
    if (isTextField(document.activeElement)) return false;
    numbers.type(digit);
  });
  // The guide and the list keep their keys from the actions, digits with them.
  const onDigit = (e: React.KeyboardEvent) => {
    const keyed = (e.target as Element).closest('[role=grid], [role=listbox]');
    if (!keyed || !/^[0-9]$/.test(e.key)) return;
    e.preventDefault();
    numbers.type(e.key);
  };
  const fromStart = (programme: BaseItemDto) => {
    if (canPreview())
      playDocked({ itemId: programme.Id!, sourceId: '', startMs: 0 });
    else picker.play(programme);
  };
  const remind = (programme: BaseItemDto) => {
    const time = (programme.StartDate && airTime(programme.StartDate)) ?? '';
    if (reminders.toggle(programme))
      toast.success(t`You'll be reminded at ${time}`);
    else toast(t`Reminder removed`);
  };
  // One on now plays its channel, an earlier one from its start where the
  // channel keeps it, and a later one sets a reminder.
  const playFromGuide = (channel: BaseItemDto, programme?: BaseItemDto) => {
    if (!programme || (startOf(programme) <= now && now < endOf(programme)))
      watch(channel);
    else if (startOf(programme) > now) remind(programme);
    else if (caughtUp(programme)) fromStart(programme);
  };

  if (view.isError)
    return (
      <PageMessage>
        <LuffyError title={t`Could not load Live TV`} />
      </PageMessage>
    );
  if (!view.isLoading && !view.data)
    return (
      <PageMessage>
        <LuffyError title={t`No live TV here`} className="mt-0">
          <p className="text-sm text-[--muted]">
            <Trans>
              Channels show here once your setup has an addon with live TV.
            </Trans>
          </p>
        </LuffyError>
      </PageMessage>
    );

  const days = dayOffsets(today, guideRange).map((offset) => ({
    value: offset,
    label: dayName(
      offset,
      new Date(today).setDate(new Date(today).getDate() + offset)
    ),
  }));
  const ownGroups = groups.filter((g) => OWN_GROUPS.has(g.id));
  const addonGroups = groups.filter((g) => !OWN_GROUPS.has(g.id));
  // Many groups go in a searchable picker, after the app's own.
  const picked = !fitsAsPills(addonGroups.map((g) => g.name));
  const chooseGroup = (next: string) => {
    rememberGroup(next);
    navigate(to.live({ group: next, view: requestedView }), {
      replace: true,
    });
  };
  const sidebar = tvGroups && (
    <GroupSidebar
      groups={groups}
      selected={group}
      open={groupsOpen}
      onSelect={(next) => {
        pendingFocus.current = next;
        setGroupsOpen(false);
        chooseGroup(next);
      }}
    />
  );
  const empty = !loading && !channels.length && (
    <p className="p-4 text-[--muted]">
      <Trans>No channels in this group.</Trans>
    </p>
  );
  const emptyPane = loading || switchingGroup || !channels.length;
  // Keep the pane programmatically focusable while loading turns into a grid.
  const paneTabIndex = tvGroups ? (emptyPane ? 0 : -1) : undefined;
  const paneStart = tvGroups && !groupsOpen && emptyPane;
  const contentStart = (!tvGroups || !groupsOpen) && !emptyPane;
  const groupLoading = switchingGroup && (
    <div
      role="status"
      className="pointer-events-none absolute end-3 top-2 z-10 rounded-full bg-[--background] px-3 py-1 text-sm"
    >
      <Trans>Loading…</Trans>
    </div>
  );
  const numberShown = numbers.typed && (
    <NumberEntry typed={numbers.typed} className="fixed z-50" />
  );
  const header = (
    <header className="flex flex-none flex-col gap-6">
      <PageHeader
        title={<Trans>Live TV</Trans>}
        actions={
          ((!tvGroups && picked) || guide) && (
            <>
              {!tvGroups && picked && (
                <Combobox
                  data-ui="live-group-picker"
                  aria-label={t`Group`}
                  placeholder={t`Groups`}
                  emptyMessage={t`Nothing matches.`}
                  keepOpenOnSelect={false}
                  className="rounded-full"
                  fieldClass="sm:w-64"
                  options={addonGroups.map((g) => ({
                    value: g.id,
                    label: g.name,
                    textValue: g.name,
                  }))}
                  value={addonGroups.some((g) => g.id === group) ? [group] : []}
                  onValueChange={(next) => next[0] && chooseGroup(next[0])}
                  {...pickOnFocus(
                    addonGroup && addonGroup !== group
                      ? () => chooseGroup(addonGroup)
                      : undefined
                  )}
                />
              )}
              {guide && (
                <DayPicker
                  days={days}
                  value={dayOffset}
                  onChange={(offset) => {
                    setDayOffset(offset);
                    // Another day opens at the same time of day.
                    place(
                      active,
                      new Date(now).setDate(new Date(now).getDate() + offset)
                    );
                  }}
                />
              )}
            </>
          )
        }
      />
      <div
        data-ui="live-controls"
        className={cn(
          'flex flex-col gap-3',
          tvGroups && 'items-end',
          // Keep the 2rem view row so the preview and guide do not move.
          tvGroups && guide && 'h-8'
        )}
      >
        {!tvGroups && (
          <PillTabs
            name="live-group"
            options={(picked ? ownGroups : groups).map((g) => ({
              value: g.id,
              label: g.name,
            }))}
            value={group}
            onChange={chooseGroup}
          />
        )}
        {wide && hasGuide && (
          <PillTabs
            name="live-view"
            options={[
              { value: 'guide' as const, label: t`Guide` },
              { value: 'list' as const, label: t`Channels` },
            ]}
            value={shownView}
            onChange={(next) => {
              rememberView(next);
              navigate(to.live({ group: requested, view: next }), {
                replace: true,
              });
            }}
          />
        )}
      </div>
    </header>
  );

  if (guide) {
    const programme = programmeAt(shownProgrammes, at);
    return (
      <div
        ref={root}
        data-ui="live-tv"
        data-view="guide"
        className={PAGE}
        onKeyDown={onDigit}
      >
        {numberShown}
        {header}
        <div
          className={
            tvGroups
              ? cn('flex min-h-0 min-w-0 flex-1', GROUP_LAYOUT)
              : 'contents'
          }
        >
          {sidebar}
          <div
            className={
              tvGroups
                ? 'flex min-h-0 min-w-0 flex-1 flex-col gap-4'
                : 'contents'
            }
          >
            <div
              data-ui="live-top"
              inert={switchingGroup}
              className={cn(
                'flex h-[min(34%,20rem)] flex-none',
                tvGroups ? 'gap-2' : 'gap-6'
              )}
            >
              {shown ? (
                <ProgrammeDetails
                  // Reclaim the view row (2rem) and the page gap (1rem).
                  className={cn('flex-1', tvGroups && '-mt-12')}
                  tvLayout={tvGroups}
                  channel={shown}
                  programme={programme}
                  now={now}
                  playing={docked && playingId === shown.Id}
                  onWatch={() => watch(shown)}
                  onFromStart={() => programme && fromStart(programme)}
                  reminded={reminders.has(programme?.Id)}
                  onRemind={() => programme && remind(programme)}
                />
              ) : (
                <div className="flex-1" />
              )}
              <Preview
                channel={shown}
                programme={programme}
                playing={docked}
                onPress={() =>
                  docked ? expandPlayback() : shown && watch(shown)
                }
                className="h-full w-auto flex-none"
              />
            </div>
            <div
              data-ui="live-channel-pane"
              aria-busy={switchingGroup || undefined}
              data-nav-start={paneStart || undefined}
              tabIndex={paneTabIndex}
              className={
                tvGroups
                  ? 'relative flex min-h-0 min-w-0 flex-1 flex-col'
                  : 'contents'
              }
            >
              {groupLoading}
              {loading ? (
                <GuidePlaceholder className="min-h-0 flex-1" />
              ) : (
                empty || (
                  <div
                    data-nav-start={contentStart || undefined}
                    inert={switchingGroup}
                    className="flex min-h-0 min-w-0 flex-1 flex-col pb-4"
                  >
                    <Guide
                      className="min-h-0 flex-1"
                      channels={channels}
                      total={Math.max(total, channels.length)}
                      schedules={schedules}
                      dayStart={dayStart}
                      now={now}
                      placed={focusFrom}
                      playingId={playingId}
                      onFocus={(next) => follow(next.row, next.at)}
                      onPlay={playFromGuide}
                      onRange={onRange}
                      onLeaveUp={leaveGuideUp}
                      reminded={reminded}
                    />
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const list = loading ? (
    <div className="space-y-2 p-1">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-[68px] w-full rounded-xl" />
      ))}
    </div>
  ) : (
    empty || (
      <ChannelList
        className="min-h-0 flex-1"
        channels={channels}
        total={Math.max(total, channels.length)}
        schedules={schedules}
        now={now}
        placed={focusFrom}
        playingId={playingId}
        onActive={follow}
        onLeaveUp={leaveUp}
        onPlay={watch}
        onRange={onRange}
      />
    )
  );

  return (
    <div
      ref={root}
      data-ui="live-tv"
      data-view="list"
      className={PAGE}
      onKeyDown={onDigit}
    >
      {numberShown}
      {header}
      {!wide && docked && (
        <Preview playing onPress={expandPlayback} className="flex-none" />
      )}
      <div
        className={cn(
          'flex min-h-0 flex-1',
          tvGroups ? [GROUP_LAYOUT, '[--group-gap:2rem]'] : 'gap-8'
        )}
      >
        {sidebar}
        <div
          data-ui="live-channel-pane"
          aria-busy={switchingGroup || undefined}
          data-nav-start={!tvGroups || paneStart || undefined}
          tabIndex={paneTabIndex}
          className="relative flex min-h-0 min-w-0 flex-1 flex-col lg:max-w-md xl:max-w-xl"
        >
          {groupLoading}
          <div
            className="contents"
            inert={switchingGroup}
            data-nav-start={(tvGroups && contentStart) || undefined}
          >
            {list}
          </div>
        </div>
        {wide && (
          <aside
            data-ui="live-side"
            inert={switchingGroup}
            className={cn(
              'flex min-h-0 min-w-0 flex-1 flex-col gap-5 pb-6',
              tvGroups && 'ms-8'
            )}
          >
            <Preview
              channel={shown}
              programme={
                shownProgrammes ? airingAt(shownProgrammes, now) : undefined
              }
              playing={docked}
              onPress={() =>
                docked ? expandPlayback() : shown && watch(shown)
              }
              // A short window keeps room for the programme under it.
              className="w-[min(100%,64dvh)] flex-none"
            />
            {shown && (
              <ChannelDetails
                channel={shown}
                programmes={shownProgrammes}
                now={now}
                playing={docked && playingId === shown.Id}
                onWatch={() => watch(shown)}
              />
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
