import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { BiCalendar, BiHistory, BiTv } from 'react-icons/bi';
import { Button } from '@aiostreams/ui/button';
import { Badge } from '@aiostreams/ui/badge';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { cn } from '@aiostreams/ui/core/styling';
import { tvLayout } from '@/lib/device';
import { useSession } from '@/lib/jellyfin/session';
import {
  libraryTypes,
  needsGenre,
  mergeRows,
  NEWEST,
  useLibraryHeads,
  useNextUp,
  useResume,
  useUpcoming,
  useViews,
} from '@/lib/jellyfin/queries';
import { landscapeUrls } from '@/lib/artwork/urls';
import {
  dayLabel,
  libraryLabel,
  duration,
  itemSubtitle,
  itemTitle,
  progressOf,
  remainingMs,
  ticksToMs,
  untilLabel,
} from '@/lib/format';
import { href, itemPath, navigate, to, versionsPath } from '@/lib/paths';
import { settings, useSetting, type FeaturedSource } from '@/lib/settings';
import { shuffled } from '@/lib/shuffle';
import { useFeature, useServerInfo } from '@/lib/jellyfin/server-info';
import { FollowHero, Hero } from '@/components/media/hero';
import { CardPreviewHost } from '@/components/media/card-preview';
import { MediaRow } from '@/components/media/media-row';
import { ItemsRow, ROW_PAGE } from '@/components/media/items-row';
import { ChannelCard } from '@/features/live-tv/channel-card';
import {
  FAVOURITES,
  RECENT,
  useChannelPages,
  useLiveTvShown,
  useNow,
  useSchedules,
} from '@/features/live-tv/live-tv';
import { WideCard } from '@/components/media/cards';
import { ItemMenu } from '@/components/media/item-menu';
import {
  useStraightPlay,
  useVersionPicker,
} from '@/features/versions/version-picker';
import { NoCatalogs } from '@/components/media/no-catalogs';
import { useKeepPlace } from '@/hooks/use-keep-place';
import { FILL_WINDOW, PAGE_TOP } from '@/components/shell/page';
import type { BaseItemDto } from '@/lib/jellyfin/types';

const HERO_ITEMS = 8;
const HERO_MAX = 10;
const HOUR_MS = 3_600_000;

/** The first movie and series catalogs, or the first library without them. */
function autoSources(views: BaseItemDto[]): FeaturedSource[] {
  const ids = ['movies', 'tvshows']
    .map((kind) => views.find((v) => v.CollectionType === kind)?.Id)
    .filter((id): id is string => !!id);
  const fallback = views[0]?.Id;
  return (ids.length ? ids : fallback ? [fallback] : []).map(
    (id) => `view:${id}`
  );
}

function interleave(lists: BaseItemDto[][], max: number): BaseItemDto[] {
  const seen = new Set<string>();
  const out: BaseItemDto[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest && out.length < max; i++) {
    for (const list of lists) {
      const item = list[i];
      if (!item?.Id || seen.has(item.Id) || out.length >= max) continue;
      seen.add(item.Id);
      out.push(item);
    }
  }
  return out;
}

export function HomePage() {
  const rowsBox = React.useRef<HTMLDivElement>(null);
  useKeepPlace(rowsBox, ':scope > *');
  const resume = useResume();
  const nextUp = useNextUp();
  const views = useViews();
  const [featured] = useSetting(settings.interface.featured);
  const [mergeNextUp] = useSetting(settings.interface.mergeNextUp);
  const continueItems = React.useMemo(
    () =>
      mergeRows(resume.data?.Items, mergeNextUp ? nextUp.data?.Items : null),
    [resume.data, nextUp.data, mergeNextUp]
  );
  const continueLoading = resume.isLoading || (mergeNextUp && nextUp.isLoading);
  const nextUpIds = React.useMemo(
    () => new Set(nextUp.data?.Items?.map((item) => item.Id!)),
    [nextUp.data]
  );

  const all = views.data?.Items ?? [];
  const noCatalogs = views.isSuccess && !all.length;
  const genreRequired = useFeature('genreRequired');
  const onHome = genreRequired ? all.filter((v) => !needsGenre(v)) : all;
  // A removed catalog is skipped, and a list left without any is automatic.
  const live =
    featured === 'auto' || !views.data
      ? featured
      : featured.filter(
          (s) => !s.startsWith('view:') || all.some((v) => `view:${v.Id}` === s)
        );
  const sources =
    live === 'auto' || (!live.length && featured.length)
      ? autoSources(onHome)
      : live;
  const viewIds = sources
    .filter((s) => s.startsWith('view:'))
    .map((s) => s.slice(5));
  const heroViews = viewIds.flatMap((id) => all.find((v) => v.Id === id) ?? []);
  const heads = useLibraryHeads(heroViews, HERO_ITEMS);
  const headOf = new Map(heroViews.map((view, i) => [view.Id, heads[i]]));
  const [hour] = React.useState(() => Math.floor(Date.now() / HOUR_MS));
  const heroItems = shuffled(
    interleave(
      sources.map((s) =>
        s === 'resume'
          ? continueItems.slice(0, HERO_ITEMS)
          : s === 'next-up'
            ? (nextUp.data?.Items ?? []).slice(0, HERO_ITEMS)
            : (headOf.get(s.slice(5))?.data?.Items ?? [])
      ),
      HERO_MAX
    ),
    hour,
    (item) => item.Id ?? ''
  );
  const heroLoading =
    views.isLoading ||
    (sources.includes('resume') && continueLoading) ||
    (sources.includes('next-up') && nextUp.isLoading) ||
    heads.some((h) => h.isLoading);
  // Following needs a pointer or remote to rest on cards and room for rows under the hero.
  const [heroMode] = useSetting(settings.interface.heroMode);
  const pointer = useMediaQuery(
    '(min-width: 1024px) and (hover: hover) and (pointer: fine)'
  );
  const canFollow = pointer || tvLayout();
  const follow = heroMode !== 'rotate' && canFollow;

  const rows = (
    <>
      <EpisodeRow
        id="resume"
        title={t`Continue watching`}
        items={continueItems}
        loading={continueLoading}
        nextUp={nextUpIds}
        action={
          <Button
            size="sm"
            intent="gray-subtle"
            className="rounded-full"
            leftIcon={<BiHistory />}
            onClick={() => navigate(to.history)}
          >
            <Trans>Activity</Trans>
          </Button>
        }
      />
      {!mergeNextUp && (
        <EpisodeRow
          id="next-up"
          title={t`Next up`}
          items={nextUp.data?.Items}
          loading={nextUp.isLoading}
          nextUp={nextUpIds}
        />
      )}
      <LiveRow />
      <UpcomingRow />
      {noCatalogs ? (
        <div className="flex flex-1 flex-col justify-center">
          <NoCatalogs />
        </div>
      ) : (
        onHome.map((view, i) => (
          <LibraryRow key={view.Id} view={view} first={i === 0} />
        ))
      )}
    </>
  );

  // Without catalogs the pinned hero would stand empty over the message.
  if (follow && !noCatalogs)
    return (
      <FollowHero
        items={heroItems.length ? heroItems : continueItems}
        loading={heroLoading}
        corner={heroMode === 'corner'}
      >
        <div
          data-ui="home-rows"
          data-nav-start
          className="space-y-10 px-4 pb-16 pt-8 lg:ps-0 lg:pe-10"
        >
          {rows}
        </div>
      </FollowHero>
    );
  return (
    <div className={cn('pb-16', noCatalogs && ['flex flex-col', FILL_WINDOW])}>
      <Hero items={heroItems} loading={heroLoading} />
      <div
        ref={rowsBox}
        data-ui="home-rows"
        data-nav-start
        className={cn(
          heroItems.length || heroLoading
            ? 'relative z-[1] space-y-10 px-4 pt-2 lg:ps-0 lg:pe-10'
            : ['relative z-[1] space-y-10 px-4 lg:ps-0 lg:pe-10', PAGE_TOP],
          noCatalogs && 'flex flex-1 flex-col'
        )}
      >
        {/* A card rested on grows into a preview, as the hero doesn't follow it. */}
        <CardPreviewHost>{rows}</CardPreviewHost>
      </div>
    </div>
  );
}

/**
 * Resume points and next episodes play from the row, or list their versions
 * on their own page, which stays behind.
 */
function EpisodeRow({
  id,
  title,
  items,
  loading,
  nextUp,
  action,
}: {
  id: string;
  action?: React.ReactNode;
  title: string;
  items: BaseItemDto[] | null | undefined;
  loading: boolean;
  nextUp: ReadonlySet<string>;
}) {
  const { client } = useSession();
  const picker = useVersionPicker();
  const straight = useStraightPlay();
  return (
    <MediaRow
      id={id}
      title={title}
      shape="wide"
      loading={loading}
      action={action}
    >
      {items?.map((item) => {
        const progress = progressOf(item);
        const left = progress ? duration(remainingMs(item)) : '';
        return (
          <ItemMenu key={item.Id} item={item} offerDrop={nextUp.has(item.Id!)}>
            <WideCard
              onClick={() => {
                const startMs = ticksToMs(item.UserData?.PlaybackPositionTicks);
                if (straight(item, startMs)) picker.play(item, { startMs });
                else navigate(versionsPath(item));
              }}
              image={(width) =>
                landscapeUrls(client, item, { maxWidth: width })
              }
              title={itemTitle(item)}
              subtitle={itemSubtitle(item)}
              meta={left ? t`${left} left` : undefined}
              progress={progress}
            />
          </ItemMenu>
        );
      })}
    </MediaRow>
  );
}

/**
 * Episodes of shows in progress airing soon, grouped by day. They open their
 * show, having nothing to play yet.
 */
function UpcomingRow() {
  const { client } = useSession();
  const upcoming = useUpcoming();
  return (
    <MediaRow
      id="upcoming"
      title={t`Upcoming`}
      shape="wide"
      loading={upcoming.isLoading}
      action={
        <Button
          size="sm"
          intent="gray-subtle"
          className="rounded-full"
          leftIcon={<BiCalendar />}
          onClick={() => navigate(to.calendar())}
        >
          <Trans>Calendar</Trans>
        </Button>
      }
    >
      {upcoming.data?.Items?.map((item) => (
        <ItemMenu key={item.Id} item={item}>
          <WideCard
            href={href(itemPath(item))}
            unavailable
            image={(width) => landscapeUrls(client, item, { maxWidth: width })}
            title={itemTitle(item)}
            subtitle={itemSubtitle(item)}
            badge={
              item.PremiereDate ? (
                <Badge size="sm" intent="gray-solid">
                  {dayLabel(item.PremiereDate)}
                </Badge>
              ) : undefined
            }
            meta={item.PremiereDate ? untilLabel(item.PremiereDate) : undefined}
          />
        </ItemMenu>
      ))}
    </MediaRow>
  );
}

/** Favourite channels, then those played here lately, with what is on. */
function LiveRow() {
  const enabled = useLiveTvShown(true);
  const favourites = useChannelPages(FAVOURITES, {
    pageSize: ROW_PAGE,
    enabled,
  });
  const recent = useChannelPages(RECENT, { enabled });
  const channels = React.useMemo(() => {
    const seen = new Set<string>();
    return [favourites.data, recent.data]
      .flatMap((data) => data?.pages.flatMap((p) => p.Items ?? []) ?? [])
      .filter((c) => !seen.has(c.Id!) && !!seen.add(c.Id!))
      .slice(0, ROW_PAGE);
  }, [favourites.data, recent.data]);
  const schedules = useSchedules([channels.map((c) => c.Id!)]);
  const now = useNow();
  if (!enabled) return null;
  return (
    <MediaRow
      id="live"
      title={t`Live TV`}
      shape="wide"
      loading={favourites.isLoading || recent.isLoading}
      action={
        <Button
          size="sm"
          intent="gray-subtle"
          className="rounded-full"
          leftIcon={<BiTv />}
          onClick={() => navigate(to.live())}
        >
          <Trans>All channels</Trans>
        </Button>
      }
    >
      {channels.map((channel) => (
        <ChannelCard
          key={channel.Id}
          channel={channel}
          programmes={schedules.get(channel.Id!)}
          now={now}
        />
      ))}
    </MediaRow>
  );
}

function LibraryRow({ view, first }: { view: BaseItemDto; first: boolean }) {
  const { stock } = useServerInfo();
  const [length] = useSetting(settings.interface.rowLength);
  return (
    <ItemsRow
      id={`view:${view.Id}`}
      parentId={view.Id!}
      query={{
        types: libraryTypes(view),
        recursive: true,
        // A catalog's order is its own; a server's own files show newest first.
        ...(stock && { sortBy: NEWEST, descending: true }),
      }}
      title={view.Name ?? ''}
      label={libraryLabel(view)}
      link={to.discover(view.Id!)}
      first={first}
      limit={length === 'all' ? undefined : length}
    />
  );
}
