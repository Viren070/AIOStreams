import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { cn } from '@aiostreams/ui/core/styling';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { Skeleton } from '@aiostreams/ui/skeleton';
import { LuffyError } from '@aiostreams/ui/shared/luffy-error';
import { tvLayout } from '@/lib/device';
import { useUnfolded } from '@/lib/fold';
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
  type LiveView,
} from '@/features/live-tv/live-tv';
import { airTime, dayLabel } from '@/lib/format';
import { toast } from '@/lib/toast';
import { lastVersions } from '@/lib/playback/sources';
import {
  canPreview,
  expandPlayback,
  playDocked,
  titleOf,
  usePlayback,
} from '@/lib/playback/session';
import { navigate, to } from '@/lib/paths';
import { focusOn, isTextField, move, useAction } from '@/lib/input';
import { NumberEntry, useNumberEntry } from '@/features/live-tv/channel-number';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import {
  FIT_WINDOW,
  PAGE_TOP,
  PageHeader,
  PageMessage,
} from '@/components/shell/page';
import { FilterChip } from '@/components/filter-bar';
import { PillTabs } from '@/components/pill-tabs';
import type { MenuSection } from '@/components/option-menu';
import { TitlePicker } from '@/components/shell/title-picker';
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
const OWN_GROUPS = new Set([FAVOURITES, RECENT, ALL]);
/** How many more pages a typed number, or a return, loads to find its channel. */
const NUMBER_PAGES = 20;
const DAY_MS = 86_400_000;
/** The days ahead the guide offers, as far as servers keep programmes. */
const GUIDE_DAYS = 7;
/** Moving through the list waits this long before the details follow. */
const DETAILS_DELAY_MS = 150;

const PAGE = cn(
  'relative z-[1] flex flex-col gap-4 px-4 lg:ps-0 lg:pe-10',
  PAGE_TOP,
  FIT_WINDOW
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
  const pages = useChannelPages(group, { enabled: !!view.data });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
  const channels = React.useMemo(
    () => pages.data?.pages.flatMap((p) => p.Items ?? []) ?? [],
    [pages.data]
  );
  const total = pages.data?.pages.at(-1)?.TotalRecordCount ?? channels.length;
  React.useEffect(() => setLineup(channels), [channels]);
  const now = useNow();
  const playback = titleOf(usePlayback());
  const docked = !!playback?.mini;
  const playingId = docked ? playback.itemId : undefined;
  const split = useUnfolded(640);
  const wide = useMediaQuery(WIDE) || split;
  const picker = useVersionPicker();

  // The grid wants a wide screen, and is a TV's only once measured on one. A
  // phone unfolds from the list, so it keeps it until the guide is picked.
  const shownView: LiveView =
    requestedView === 'guide' || requestedView === 'list'
      ? requestedView
      : (lastView() ?? (tvLayout() || split ? 'list' : 'guide'));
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
  const focusChannels = () => {
    const grid = channelsBox();
    if (grid) focusOn(grid);
  };
  // Back from the player, the page opens on the channel it was left on, loading
  // on to it; another group looks among what it has, unless a number sent it there.
  const placed = React.useRef<string | null>(null);
  const seeking = React.useRef(false);
  React.useEffect(() => {
    if (!pages.data || placed.current === group) return;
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
  }, [pages.data, group]);

  const { schedules, onRange, range } = useRowSchedules(channels, {
    ...(guide && { from: dayStart, to: dayStart + DAY_MS }),
    pinned: active,
  });
  React.useEffect(() => {
    if (
      hasNextPage &&
      !isFetchingNextPage &&
      Math.max(range.last, active) >= channels.length - BATCH
    )
      void fetchNextPage();
  }, [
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
  // The guide and the list keep their keys, so they hand Up on themselves.
  const leaveUp = () => {
    const target =
      find('[data-ui=programme-details] button') ??
      find('[data-ui=filter-bar] [aria-checked=true]') ??
      find('[data-ui=filter-bar] button') ??
      find('[data-ui=title-picker]');
    if (target) focusOn(target);
    else move('up');
  };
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
      focusChannels();
      return true;
    }
    if (group === ALL) return false;
    const channel = await byNumber(number);
    if (!channel) return false;
    rememberChannel(channel.Id);
    seeking.current = true;
    chooseGroup(ALL);
    return true;
  };
  const numbers = useNumberEntry(goToNumber, (text) => toast(text));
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

  const loading = pages.isLoading || view.isLoading;
  const days = dayOffsets(today, guideRange).map((offset) => ({
    value: offset,
    label: dayName(
      offset,
      new Date(today).setDate(new Date(today).getDate() + offset)
    ),
  }));
  const option = (g: { id: string; name: string }) => ({
    value: g.id,
    label: g.name,
  });
  const addonGroups = groups.filter((g) => !OWN_GROUPS.has(g.id));
  const groupSections: MenuSection<string>[] = [
    { options: groups.filter((g) => OWN_GROUPS.has(g.id)).map(option) },
    ...(addonGroups.length
      ? [{ title: t`Groups`, options: addonGroups.map(option) }]
      : []),
  ];
  const groupName = groups.find((g) => g.id === group)?.name;
  const chooseGroup = (next: string) => {
    rememberGroup(next);
    navigate(to.live({ group: next, view: requestedView }), {
      replace: true,
    });
  };
  const empty = !loading && !channels.length && (
    <p className="p-4 text-[--muted]">
      <Trans>No channels in this group.</Trans>
    </p>
  );
  const numberShown = numbers.typed && (
    <NumberEntry typed={numbers.typed} className="fixed z-50" />
  );
  // Another day opens at the same time of day.
  const nowOn = (offset: number) =>
    new Date(now).setDate(new Date(now).getDate() + offset);
  const viewSwitch = wide && hasGuide && (
    <PillTabs
      pick="press"
      name="live-view"
      options={[
        { value: 'guide' as const, label: t`Guide` },
        { value: 'list' as const, label: t`Channels` },
      ]}
      value={shownView}
      onChange={(next) => {
        const playingRow = channels.findIndex((c) => c.Id === playingId);
        if (playingRow >= 0) place(playingRow, nowOn(dayOffset));
        rememberView(next);
        navigate(to.live({ group: requested, view: next }), {
          replace: true,
        });
      }}
    />
  );
  const header = (
    <PageHeader
      title={
        groups.length > 1 ? (
          <TitlePicker
            title={groupName ?? t`Live TV`}
            label={t`Group`}
            sections={groupSections}
            value={group}
            onChange={chooseGroup}
          />
        ) : (
          t`Live TV`
        )
      }
      beside={
        groupName && (
          <span className="text-[--muted]">
            <Trans>Live TV</Trans>
          </span>
        )
      }
      bar={
        (viewSwitch || guide) && (
          <>
            {viewSwitch}
            {guide && (
              <FilterChip
                name="day"
                label={t`Day`}
                bare
                sections={[{ options: days }]}
                value={dayOffset}
                onChange={(offset) => {
                  setDayOffset(offset);
                  place(active, nowOn(offset));
                }}
              />
            )}
          </>
        )
      }
    />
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
        <div
          data-ui="live-top"
          // Never less than the header and a programme's details with their buttons take.
          className={cn(
            'flex h-[max(min(40%,22rem),17rem)] flex-none gap-6',
            split && 'live-top'
          )}
        >
          <div className="live-top-details flex min-w-0 flex-1 flex-col gap-5">
            {header}
            {shown && (
              <ProgrammeDetails
                className="min-h-0 flex-1"
                channel={shown}
                programme={programme}
                now={now}
                playing={docked && playingId === shown.Id}
                onWatch={() => watch(shown)}
                onFromStart={() => programme && fromStart(programme)}
                reminded={reminders.has(programme?.Id)}
                onRemind={() => programme && remind(programme)}
              />
            )}
          </div>
          <Preview
            channel={shown}
            programme={programme}
            playing={docked}
            onPress={() => (docked ? expandPlayback() : shown && watch(shown))}
            className={cn('h-full w-auto flex-none', split && 'live-top-video')}
          />
        </div>
        {loading ? (
          <GuidePlaceholder className="min-h-0 flex-1" />
        ) : (
          empty || (
            <div data-nav-start className="flex min-h-0 flex-1 flex-col pb-4">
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
                onLeaveUp={leaveUp}
                reminded={reminded}
              />
            </div>
          )
        )}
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
          split ? 'gap-[--pane-gap]' : 'gap-8'
        )}
      >
        <div
          data-nav-start
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col lg:max-w-md xl:max-w-xl',
            split && 'live-list'
          )}
        >
          {list}
        </div>
        {wide && (
          <aside
            data-ui="live-side"
            className={cn(
              'flex min-h-0 min-w-0 flex-1 flex-col gap-5 pb-6',
              split && 'live-side'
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
