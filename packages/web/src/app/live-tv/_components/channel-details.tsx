import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import {
  BiBell,
  BiExpand,
  BiHeart,
  BiPlay,
  BiReset,
  BiSolidBell,
  BiSolidHeart,
} from 'react-icons/bi';
import { Button, IconButton } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { useSession } from '@/lib/jellyfin/session';
import { posterUrl } from '@/lib/artwork/urls';
import { airTime, dayLabel, duration, episodeCode } from '@/lib/format';
import { useSetFavorite } from '@/lib/jellyfin/watch-state';
import { useDockRef } from '@/lib/playback/dock';
import {
  airedShare,
  airingAt,
  caughtUp,
  endOf,
  startOf,
} from '@/features/live-tv/live-tv';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { CachedImage } from '@/components/cached-image';

const LATER = 4;

function timeRange(p: BaseItemDto): string {
  const from = p.StartDate ? airTime(p.StartDate) : null;
  const to = p.EndDate ? airTime(p.EndDate) : null;
  return from && to ? `${from} – ${to}` : (from ?? '');
}

/**
 * Where the playing channel shows, which the mini player draws its video into.
 * Before anything plays, the channel's art stands in.
 */
export function Preview({
  channel,
  programme,
  playing,
  onPress,
  className,
}: {
  channel?: BaseItemDto;
  programme?: BaseItemDto;
  playing: boolean;
  onPress(): void;
  className?: string;
}) {
  const { client } = useSession();
  const dock = useDockRef();
  const art =
    (programme && posterUrl(client, programme, { maxWidth: 640 })) ??
    (channel && posterUrl(client, channel, { maxWidth: 320 }));
  return (
    <button
      ref={dock}
      type="button"
      data-ui="live-preview"
      data-playing={playing || undefined}
      aria-label={playing ? t`Full screen` : t`Watch`}
      className={cn(
        'relative aspect-video w-full overflow-hidden rounded-2xl bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
        className
      )}
      onClick={onPress}
    >
      {!playing && art && (
        <CachedImage
          src={art}
          alt=""
          className={cn(
            'absolute inset-0 h-full w-full',
            programme
              ? 'object-cover opacity-50'
              : 'object-contain p-10 opacity-60'
          )}
        />
      )}
      {!playing && (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-black/60 text-3xl">
            <BiPlay className="ms-1" />
          </span>
        </span>
      )}
    </button>
  );
}

export function ChannelDetails({
  channel,
  programmes,
  now,
  playing,
  onWatch,
}: {
  channel: BaseItemDto;
  programmes: BaseItemDto[] | undefined;
  now: number;
  playing: boolean;
  onWatch(): void;
}) {
  const setFavorite = useSetFavorite();
  const favorite = !!channel.UserData?.IsFavorite;
  const current =
    (programmes && airingAt(programmes, now)) ??
    (channel.CurrentProgram && airingAt([channel.CurrentProgram], now));
  const later = (programmes ?? [])
    .filter((p) => startOf(p) > now)
    .slice(0, LATER);
  const left = current ? duration(endOf(current) - now) : '';
  const code = current?.IsSeries
    ? episodeCode(current.ParentIndexNumber, current.IndexNumber)
    : '';
  return (
    <section data-ui="channel-details" className="flex min-h-0 flex-col gap-4">
      <div className="space-y-2">
        <p
          data-name="channel"
          className="truncate text-sm font-semibold text-[--muted]"
        >
          {channel.ChannelNumber && (
            <span className="tabular-nums">{channel.ChannelNumber} · </span>
          )}
          {channel.Name}
        </p>
        {current ? (
          <>
            <h2 data-name="now" className="line-clamp-2 text-2xl font-bold">
              {current.Name}
            </h2>
            <p className="text-sm text-gray-300">
              {[code, timeRange(current), left && t`${left} left`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className="h-1 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-white"
                style={{ width: `${airedShare(current, now) * 100}%` }}
              />
            </div>
            {current.Overview && (
              <p className="line-clamp-3 text-sm text-gray-300">
                {current.Overview}
              </p>
            )}
          </>
        ) : (
          <h2 className="text-2xl font-bold">{channel.Name}</h2>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button
          data-ui="live-watch"
          intent="white"
          className="rounded-full"
          leftIcon={playing ? <BiExpand /> : <BiPlay />}
          onClick={onWatch}
        >
          {playing ? <Trans>Full screen</Trans> : <Trans>Watch</Trans>}
        </Button>
        <IconButton
          data-ui="live-favourite"
          data-active={favorite || undefined}
          intent={favorite ? 'alert-subtle' : 'gray-subtle'}
          className="rounded-full"
          icon={favorite ? <BiSolidHeart /> : <BiHeart />}
          aria-label={favorite ? t`Remove favourite` : t`Add favourite`}
          title={favorite ? t`Remove favourite` : t`Add favourite`}
          loading={setFavorite.isPending}
          onClick={() =>
            setFavorite.mutate({ itemId: channel.Id!, favorite: !favorite })
          }
        />
      </div>
      {later.length > 0 && (
        <div
          data-ui="channel-later"
          className="min-h-0 space-y-1 overflow-hidden"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-[--muted]">
            <Trans>Later</Trans>
          </p>
          {later.map((p) => (
            <p key={p.Id} className="flex gap-3 truncate text-sm">
              <span className="w-14 flex-none tabular-nums text-[--muted]">
                {p.StartDate && airTime(p.StartDate)}
              </span>
              <span className="truncate">{p.Name}</span>
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

/** On TV the synopsis uses the whole lines that fit beside the anchored actions. */
function FittedOverview({ text }: { text: string }) {
  const box = React.useRef<HTMLDivElement>(null);
  const paragraph = React.useRef<HTMLParagraphElement>(null);
  React.useLayoutEffect(() => {
    const area = box.current;
    const el = paragraph.current;
    if (!area || !el) return;
    const fit = () => {
      const style = getComputedStyle(el);
      const lineHeight =
        parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.25;
      const lines = Math.floor(area.clientHeight / lineHeight);
      el.style.webkitLineClamp = String(Math.max(1, lines));
      el.style.visibility = lines ? 'visible' : 'hidden';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="min-h-0 min-w-0 flex-1 self-stretch overflow-hidden"
    >
      <p ref={paragraph} className="line-clamp-1 text-sm text-gray-300">
        {text}
      </p>
    </div>
  );
}

const sameDay = (a: number, b: number) =>
  new Date(a).toDateString() === new Date(b).toDateString();

/** The programme the guide is on, which may air later. */
export function ProgrammeDetails({
  channel,
  programme,
  now,
  playing,
  onWatch,
  onFromStart,
  reminded,
  onRemind,
  className,
  tvLayout = false,
}: {
  channel: BaseItemDto;
  programme: BaseItemDto | undefined;
  now: number;
  playing: boolean;
  onWatch(): void;
  /** Plays the programme from its start, where the channel keeps it. */
  onFromStart(): void;
  reminded: boolean;
  onRemind(): void;
  className?: string;
  tvLayout?: boolean;
}) {
  const airing =
    !programme || (startOf(programme) <= now && now < endOf(programme));
  const code = programme?.IsSeries
    ? episodeCode(programme.ParentIndexNumber, programme.IndexNumber)
    : '';
  const day =
    programme?.StartDate && !sameDay(startOf(programme), now)
      ? dayLabel(programme.StartDate)
      : '';
  const left = programme && airing ? duration(endOf(programme) - now) : '';
  const reminder = programme && startOf(programme) > now && (
    <Button
      data-ui="live-remind"
      data-active={reminded || undefined}
      intent={reminded ? 'white' : 'gray-subtle'}
      className="rounded-full"
      leftIcon={reminded ? <BiSolidBell /> : <BiBell />}
      onClick={onRemind}
    >
      {reminded ? <Trans>Reminder set</Trans> : <Trans>Remind me</Trans>}
    </Button>
  );
  const watch = airing && (
    <Button
      data-ui="live-watch"
      intent="white"
      className="rounded-full"
      leftIcon={playing ? <BiExpand /> : <BiPlay />}
      onClick={onWatch}
    >
      {playing ? <Trans>Full screen</Trans> : <Trans>Watch</Trans>}
    </Button>
  );
  const fromStart = caughtUp(programme) && (
    <Button
      data-ui="live-from-start"
      intent={airing ? 'gray-subtle' : 'white'}
      className="rounded-full"
      leftIcon={airing ? <BiReset /> : <BiPlay />}
      onClick={onFromStart}
    >
      {airing ? <Trans>From the start</Trans> : <Trans>Play</Trans>}
    </Button>
  );
  return (
    <section
      data-ui="programme-details"
      data-airing={airing || undefined}
      className={cn('flex min-h-0 min-w-0 flex-col gap-2', className)}
    >
      <p
        data-name="channel"
        className={cn(
          'truncate text-sm font-semibold text-[--muted]',
          tvLayout && 'shrink-0'
        )}
      >
        {channel.ChannelNumber && (
          <span className="tabular-nums">{channel.ChannelNumber} · </span>
        )}
        {channel.Name}
      </p>
      <h2
        data-name="programme"
        className={cn(
          'line-clamp-2 text-2xl font-bold',
          tvLayout && 'shrink-0'
        )}
      >
        {programme?.Name ?? channel.Name}
      </h2>
      {programme && (
        <p className={cn('text-sm text-gray-300', tvLayout && 'shrink-0')}>
          {[code, day, timeRange(programme), left && t`${left} left`]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {programme && airing && (
        <div
          className={cn(
            'h-1 max-w-md overflow-hidden rounded-full bg-white/10',
            tvLayout && 'shrink-0'
          )}
        >
          <div
            className="h-full bg-white"
            style={{ width: `${airedShare(programme, now) * 100}%` }}
          />
        </div>
      )}
      {tvLayout ? (
        <div className="flex min-h-0 flex-1 items-end gap-3">
          {programme?.Overview && <FittedOverview text={programme.Overview} />}
          {(reminder || watch || fromStart) && (
            <div
              data-ui="live-programme-actions"
              className="ms-auto flex max-w-full flex-none flex-wrap justify-end gap-2"
            >
              {fromStart}
              {watch}
              {reminder}
            </div>
          )}
        </div>
      ) : (
        <>
          {programme?.Overview && (
            <p className="line-clamp-3 max-w-2xl text-sm text-gray-300">
              {programme.Overview}
            </p>
          )}
          {reminder && <div className="mt-1">{reminder}</div>}
          {(watch || fromStart) && (
            <div className="mt-1 flex flex-wrap gap-2">
              {watch}
              {fromStart}
            </div>
          )}
        </>
      )}
    </section>
  );
}
