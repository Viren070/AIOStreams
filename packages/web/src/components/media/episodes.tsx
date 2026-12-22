import { t } from '@lingui/core/macro';
import React from 'react';
import {
  BiDotsVerticalRounded,
  BiInfoCircle,
  BiPlay,
  BiSolidStar,
} from 'react-icons/bi';
import { Badge } from '@aiostreams/ui/badge';
import { IconButton } from '@aiostreams/ui/button';
import { Skeleton } from '@aiostreams/ui/skeleton';
import { cn } from '@aiostreams/ui/core/styling';
import { tvLayout } from '@/lib/device';
import { useSession } from '@/lib/jellyfin/session';
import { landscapeUrls } from '@/lib/artwork/urls';
import {
  airedLabel,
  airsLater,
  duration,
  episodeMarks,
  episodeName,
  progressOf,
  remainingMs,
  ticksToMs,
  isUnaired,
  markLabel,
  pickable,
  unavailableKind,
  unavailableLabel,
} from '@/lib/format';
import { Artwork, OpenedPulse, ProgressBar, WatchedMark } from './cards';
import { OverviewInfo } from './overview';
import { ItemMenu } from './item-menu';
import { useVersionPicker } from '@/features/versions/version-picker';
import { DownloadButton } from '@/features/downloads/download-button';
import {
  ChoiceMark,
  type EpisodeMark,
  useEpisodeChoice,
} from '@/features/downloads/choose-episodes';
import { useDownloadOf } from '@/lib/downloads';
import { useHold } from '@/hooks/use-hold';
import { ScrollRoot } from '@/hooks/use-in-view';
import { fadeIn } from './fade-in';
import { NearCell, scrollParent } from './near-cell';
import type { BaseItemDto } from '@/lib/jellyfin/types';

function episodeNumber(episode: BaseItemDto): string | null {
  const from = episode.IndexNumber;
  const to = episode.IndexNumberEnd;
  if (from == null) return null;
  return to != null && to > from ? `${from}–${to}` : `${from}`;
}

/** `1. Pilot`, as a season's list shows it: the season is already picked. */
export function seasonEpisodeTitle(episode: BaseItemDto): string {
  const number = episodeNumber(episode);
  const name = episodeName(episode);
  if (number == null) return name ?? '';
  return name ? t`${number}. ${name}` : t`Episode ${number}`;
}

function lengthLabel(episode: BaseItemDto): string {
  const left = progressOf(episode) ? duration(remainingMs(episode)) : '';
  return left ? t`${left} left` : duration(ticksToMs(episode.RunTimeTicks));
}

/** When an episode aired or will, and how long it runs. */
export function episodeLine(episode: BaseItemDto): string {
  return [airedLabel(episode), lengthLabel(episode)]
    .filter(Boolean)
    .join(' · ');
}

export function upToIndex(episodes: BaseItemDto[]): number {
  const resume = episodes.findIndex(
    (e) => !e.UserData?.Played && !!progressOf(e)
  );
  if (resume >= 0) return resume;
  const next = episodes.findIndex((e) => !e.UserData?.Played && pickable(e));
  return Math.max(0, next);
}

/** Over art borrowed from the show, so episodes sharing it stay apart. */
function EpisodeNumber({
  episode,
  className,
}: {
  episode: BaseItemDto;
  className?: string;
}) {
  const number = episodeNumber(episode);
  if (number == null) return null;
  return (
    <div
      data-ui="episode-number"
      className="absolute inset-0 flex items-center justify-center bg-black/55"
    >
      <span
        className={cn(
          'font-bold tabular-nums text-white/90 drop-shadow-lg transition-opacity [@media(hover:hover)]:group-hover/episode:opacity-0',
          className
        )}
      >
        {number}
      </span>
    </div>
  );
}

function ownImages(episode: BaseItemDto): number {
  return episode.ImageTags?.Primary ? 1 : 0;
}

function usePress(
  episode: BaseItemDto
): ((opts?: { held?: boolean }) => void) | undefined {
  const picker = useVersionPicker();
  const choice = useEpisodeChoice();
  if (choice?.choosing)
    return pickable(episode)
      ? () => choice.pick({ season: episode.SeasonId!, episode: episode.Id! })
      : undefined;
  if (unavailableKind(episode)) return undefined;
  return (opts) =>
    picker.play(episode, {
      startMs: ticksToMs(episode.UserData?.PlaybackPositionTicks),
      held: opts?.held,
    });
}

function useEpisodeMark(episode: BaseItemDto): EpisodeMark | undefined {
  const choice = useEpisodeChoice();
  return choice?.choosing && pickable(episode)
    ? choice.episodeMark(episode.Id!)
    : undefined;
}

export function EpisodeThumb({
  episode,
  playable,
  watched,
  highlighted,
  mark,
  className,
  numberClass,
}: {
  episode: BaseItemDto;
  playable: boolean;
  watched?: boolean;
  highlighted?: boolean;
  mark?: EpisodeMark;
  className?: string;
  numberClass: string;
}) {
  const { client } = useSession();
  const unavailable = unavailableLabel(episode);
  const status = unavailable ?? (airsLater(episode) ? t`Unaired` : null);
  const labels = [
    ...(status ? [status] : []),
    ...episodeMarks(episode).map(markLabel),
  ];
  const progress = progressOf(episode);
  return (
    <div
      data-ui="episode-image"
      className={cn(
        'relative aspect-video overflow-hidden bg-gray-900 ring-1 ring-white/5',
        className
      )}
    >
      <Artwork
        src={(width) => landscapeUrls(client, episode, { maxWidth: width })}
        alt={seasonEpisodeTitle(episode)}
        own={ownImages(episode)}
        standIn={<EpisodeNumber episode={episode} className={numberClass} />}
        className={cn(
          playable && '[@media(hover:hover)]:group-hover/episode:scale-[1.03]',
          unavailable && 'opacity-40 grayscale'
        )}
      />
      {playable && !mark && (
        <div
          data-ui="episode-play"
          className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors [@media(hover:hover)]:group-hover/episode:bg-black/30"
        >
          <BiPlay className="text-4xl text-white opacity-0 drop-shadow transition-opacity [@media(hover:hover)]:group-hover/episode:opacity-90" />
        </div>
      )}
      {labels.length > 0 && (
        <div
          data-ui="episode-status"
          className="absolute start-1.5 top-1.5 flex gap-1"
        >
          {labels.map((label) => (
            <Badge key={label} size="sm" intent="gray-solid">
              {label}
            </Badge>
          ))}
        </div>
      )}
      {watched && !mark && <WatchedMark />}
      {progress != null && progress > 0 && <ProgressBar percent={progress} />}
      {highlighted && <OpenedPulse />}
      {mark && (
        <>
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute inset-0 rounded-[inherit] transition-colors',
              mark === 'picked' && 'ring-2 ring-inset ring-brand-500',
              mark === 'outside' && 'bg-black/55'
            )}
          />
          <ChoiceMark mark={mark} />
        </>
      )}
    </div>
  );
}

function EpisodeMeta({ episode }: { episode: BaseItemDto }) {
  const rating = episode.CommunityRating;
  const parts = (
    [
      ['aired', airedLabel(episode)],
      ['length', lengthLabel(episode)],
      [
        'rating',
        rating ? (
          <>
            <BiSolidStar className="-mt-0.5 inline text-yellow-400" />{' '}
            {rating.toFixed(1)}
          </>
        ) : null,
      ],
    ] as [string, React.ReactNode][]
  ).filter(([, part]) => part);
  return (
    <p
      data-ui="episode-meta"
      className="mt-0.5 truncate text-xs text-[--muted] sm:text-sm"
    >
      {parts.map(([name, part], i) => (
        <React.Fragment key={name}>
          {i > 0 && <span data-ui="meta-separator"> · </span>}
          <span data-name={name}>{part}</span>
        </React.Fragment>
      ))}
      {/* Keeps a row's cards level. */}
      {!parts.length && '\u00a0'}
    </p>
  );
}

/** A remote holds Select for a playable episode's menu; elsewhere this opens it. */
function EpisodeActions({
  episode,
  press,
}: {
  episode: BaseItemDto;
  press: (() => void) | undefined;
}) {
  const { client } = useSession();
  const download = useDownloadOf(episode.Id);
  const tv = tvLayout();
  if (tv && press) return null;
  return (
    <div
      data-ui="episode-actions"
      className="relative z-[1] -my-1 -me-1.5 flex flex-none items-center"
    >
      {tv ? (
        <OverviewInfo
          title={seasonEpisodeTitle(episode)}
          line={episodeLine(episode)}
          overview={episode.Overview}
          image={landscapeUrls(client, episode, { maxWidth: 480 })}
          trigger={
            <IconButton
              data-ui="episode-action"
              data-name="details"
              size="sm"
              intent="gray-subtle"
              className="size-8 rounded-full"
              icon={<BiInfoCircle />}
              aria-label={t`Episode details`}
              title={t`Episode details`}
            />
          }
        />
      ) : (
        <>
          {download && <DownloadButton item={episode} className="size-8" />}
          <IconButton
            data-ui="episode-action"
            data-name="menu"
            // A playable episode is one stop, and its menu has the rest.
            data-nav={press ? 'skip' : undefined}
            size="sm"
            intent="gray-basic"
            className="size-8 rounded-full text-xl text-white/70"
            icon={<BiDotsVerticalRounded />}
            aria-label={t`More`}
            title={t`More`}
            onClick={(e) => {
              const at = e.currentTarget.getBoundingClientRect();
              e.currentTarget.dispatchEvent(
                new MouseEvent('contextmenu', {
                  bubbles: true,
                  cancelable: true,
                  clientX: at.right,
                  clientY: at.bottom,
                })
              );
            }}
          />
        </>
      )}
    </div>
  );
}

function Head({
  episode,
  press,
  onHold,
  className,
  oneLine,
  thumbRing,
}: {
  episode: BaseItemDto;
  press: (() => void) | undefined;
  /** A mouse press held on the title; rows leave it out, since dragging them would set it off. */
  onHold?: () => void;
  className?: string;
  /** Keeps a row's cards level. */
  oneLine?: boolean;
  /** Focus rings a card's thumbnail, as other cards do; a list's row marks it itself. */
  thumbRing?: boolean;
}) {
  const hold = useHold(onHold, { menu: true });
  const title = seasonEpisodeTitle(episode);
  const clamp = oneLine ? 'line-clamp-1' : 'line-clamp-2';
  return (
    <div data-ui="episode-head" className={cn('min-w-0', className)}>
      <div className="flex items-start gap-2">
        {/* Its overlay makes the whole episode the play button. */}
        {press ? (
          <button
            type="button"
            data-ui="episode-title"
            onClick={() => press()}
            {...hold}
            data-focus="own"
            data-nav-card
            className={cn(
              "min-w-0 flex-1 text-start text-sm font-semibold after:absolute after:inset-0 after:rounded-xl after:content-[''] sm:text-base",
              thumbRing &&
                "before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:z-[1] before:aspect-video before:rounded-xl before:content-[''] focus-visible:before:ring-2 focus-visible:before:ring-inset focus-visible:before:ring-[--ring] [[data-tv]_&]:focus-visible:before:ring-[3px]"
            )}
          >
            <span className={clamp} title={oneLine ? title : undefined}>
              {title}
            </span>
          </button>
        ) : (
          <p
            data-ui="episode-title"
            className={cn(
              'min-w-0 flex-1 text-sm font-semibold sm:text-base',
              clamp
            )}
            title={oneLine ? title : undefined}
          >
            {title}
          </p>
        )}
        <EpisodeActions episode={episode} press={press} />
      </div>
      <EpisodeMeta episode={episode} />
    </div>
  );
}

function Synopsis({
  episode,
  className,
}: {
  episode: BaseItemDto;
  className?: string;
}) {
  if (!episode.Overview) return null;
  return (
    <p
      data-ui="episode-synopsis"
      className={cn(
        'whitespace-pre-line text-sm leading-snug text-white/60',
        className
      )}
    >
      {episode.Overview}
    </p>
  );
}

export function episodeState(episode: BaseItemDto) {
  return {
    'data-watched': episode.UserData?.Played || undefined,
    'data-in-progress': (progressOf(episode) ?? 0) > 0 || undefined,
    'data-unavailable': unavailableKind(episode) ?? undefined,
    'data-unaired': isUnaired(episode) || undefined,
  };
}

export function EpisodeCard({
  episode,
  highlighted,
}: {
  episode: BaseItemDto;
  highlighted?: boolean;
}) {
  const press = usePress(episode);
  const mark = useEpisodeMark(episode);
  const details = useDetails(episode);
  return (
    <>
      <ItemMenu item={episode} onPage onDetails={details.show}>
        <div
          ref={details.root}
          data-ui="episode-card"
          data-nav-box
          {...episodeState(episode)}
          data-highlighted={highlighted || undefined}
          className="group/episode relative space-y-2"
        >
          <EpisodeThumb
            episode={episode}
            playable={!!press}
            watched={!!episode.UserData?.Played}
            highlighted={highlighted}
            mark={mark}
            className="rounded-xl"
            numberClass="text-5xl"
          />
          <Head
            episode={episode}
            press={press}
            className="px-0.5 pt-2"
            oneLine
            thumbRing
          />
          <Synopsis episode={episode} className="line-clamp-3 px-0.5" />
        </div>
      </ItemMenu>
      {details.dialog}
    </>
  );
}

/** Its details opened from its menu, which hand focus back to the episode on closing. */
function useDetails(episode: BaseItemDto) {
  const root = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const close = () => {
    setOpen(false);
    // Once the dialog lets go of it, as the menu that opened it is gone.
    setTimeout(() =>
      root.current
        ?.querySelector<HTMLElement>('[data-ui=episode-title]')
        ?.focus()
    );
  };
  return {
    root,
    show: () => setOpen(true),
    dialog: open && <EpisodeDetails episode={episode} onClose={close} />,
  };
}

function EpisodeDetails({
  episode,
  onClose,
}: {
  episode: BaseItemDto;
  onClose: () => void;
}) {
  const { client } = useSession();
  return (
    <OverviewInfo
      title={seasonEpisodeTitle(episode)}
      line={episodeLine(episode)}
      overview={episode.Overview}
      image={landscapeUrls(client, episode, { maxWidth: 480 })}
      open
      onOpenChange={(open) => !open && onClose()}
    />
  );
}

function EpisodeListItem({
  episode,
  highlighted,
}: {
  episode: BaseItemDto;
  highlighted?: boolean;
}) {
  const press = usePress(episode);
  const mark = useEpisodeMark(episode);
  const details = useDetails(episode);
  return (
    <>
      <ItemMenu item={episode} onPage onDetails={details.show}>
        <div
          ref={details.root}
          data-ui="episode-list-item"
          data-nav-box
          {...episodeState(episode)}
          data-highlighted={highlighted || undefined}
          className="group/episode relative grid grid-cols-[40%_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-xl p-2 transition-colors sm:grid-cols-[13rem_minmax(0,1fr)] sm:grid-rows-[auto_1fr] sm:gap-x-4 sm:gap-y-1 [@media(hover:hover)]:hover:bg-white/[0.04] [html:not([data-pointer-focus])_&]:focus-within:bg-white/10"
        >
          {highlighted && <OpenedPulse />}
          <EpisodeThumb
            episode={episode}
            playable={!!press}
            watched={!!episode.UserData?.Played}
            mark={mark}
            className="rounded-lg sm:row-span-2"
            numberClass="text-3xl sm:text-4xl"
          />
          <Head
            episode={episode}
            press={press}
            onHold={press && (() => press({ held: true }))}
            className="self-start"
          />
          {/* Beside a phone's thumbnail it would get a few words a line. */}
          <Synopsis
            episode={episode}
            className="col-span-2 line-clamp-2 self-start sm:col-span-1 sm:col-start-2"
          />
        </div>
      </ItemMenu>
      {details.dialog}
    </>
  );
}

const LONG_LIST = 60;
const FIRST_EPISODES = 24;
const AROUND_ANCHOR = 12;

export function EpisodeList({
  episodes,
  highlightId,
  anchorId,
  anchorRef,
  columns,
}: {
  episodes: BaseItemDto[];
  highlightId?: string;
  /** The episode given `anchorRef`, to scroll to. */
  anchorId?: string;
  anchorRef?: React.Ref<HTMLDivElement>;
  /** Side by side on wide screens. */
  columns?: boolean;
}) {
  const long = episodes.length > LONG_LIST;
  const list = React.useRef<HTMLDivElement>(null);
  const height = React.useRef(0);
  const outer = React.useContext(ScrollRoot);
  // A dialog's scroller clips the list, so nearness is measured against it.
  const [root, setRoot] = React.useState(outer);
  React.useLayoutEffect(() => {
    if (long && list.current) setRoot(scrollParent(list.current) ?? outer);
  }, [long, outer]);
  const anchor = anchorId ? episodes.findIndex((e) => e.Id === anchorId) : -1;
  return (
    <ScrollRoot.Provider value={root}>
      <div
        ref={list}
        data-ui="episode-list"
        data-nav-group
        className={cn(
          '-mx-2 grid gap-x-6 gap-y-1',
          columns && 'xl:grid-cols-2 min-[1800px]:grid-cols-3'
        )}
      >
        {episodes.map((episode, i) => {
          const ref = episode.Id === anchorId ? anchorRef : undefined;
          const item = (
            <div {...fadeIn(i)}>
              <EpisodeListItem
                episode={episode}
                highlighted={episode.Id === highlightId}
              />
            </div>
          );
          return long ? (
            <NearCell
              key={episode.Id}
              ref={ref}
              first={
                i < FIRST_EPISODES ||
                (anchor >= 0 && Math.abs(i - anchor) <= AROUND_ANCHOR)
              }
              height={height}
              estimate="h-[8.5rem]"
            >
              {item}
            </NearCell>
          ) : (
            <div key={episode.Id} ref={ref}>
              {item}
            </div>
          );
        })}
      </div>
    </ScrollRoot.Provider>
  );
}

export function EpisodeListSkeleton({ columns }: { columns?: boolean }) {
  return (
    <div
      className={cn(
        '-mx-2 grid gap-x-6 gap-y-1',
        columns && 'xl:grid-cols-2 min-[1800px]:grid-cols-3'
      )}
    >
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="grid grid-cols-[40%_minmax(0,1fr)] gap-x-3 gap-y-2 p-2 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-x-4"
        >
          <Skeleton className="aspect-video h-auto w-full rounded-lg sm:row-span-2" />
          <div className="space-y-2 self-center sm:self-start sm:pt-1">
            <Skeleton className="h-4 w-3/4 rounded" />
            <Skeleton className="h-3 w-1/3 rounded" />
          </div>
          <Skeleton className="col-span-2 h-3 w-full rounded sm:col-span-1 sm:col-start-2" />
        </div>
      ))}
    </div>
  );
}
