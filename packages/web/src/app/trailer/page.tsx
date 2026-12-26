import { t } from '@lingui/core/macro';
import React from 'react';
import { BiLinkExternal } from 'react-icons/bi';
import { LuArrowLeft, LuSkipBack, LuSkipForward } from 'react-icons/lu';
import { IconButton } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { useSession } from '@/lib/jellyfin/session';
import { useItem } from '@/lib/jellyfin/queries';
import { currentHost } from '@/lib/hosts';
import { usePlayerFullscreen } from '@/lib/playback/fullscreen';
import { usePlayer } from '@/lib/playback/use-player';
import { videoEngine } from '@/lib/playback/video';
import { useAction } from '@/lib/input';
import { settings, useSetting } from '@/lib/settings';
import { useLatest } from '@/hooks/use-latest';
import {
  usePlaybackPrefs,
  type PlaybackPrefs,
} from '@/lib/jellyfin/user-config';
import { openLink } from '@/lib/links';
import { goBack, navigate, to } from '@/lib/paths';
import { closePlayback } from '@/lib/playback/session';
import {
  trailerSource,
  trailersOf,
  useRefreshTrailer,
  useTrailerPlayback,
  youTubeId,
  type Trailer,
} from '@/lib/playback/trailers';
import type { PlayerController } from '@/lib/playback/controller';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { PlayerControls } from '@/features/player/controls';
import { Cover } from '@/features/player/cover';
import { PlayerFailure } from '@/features/player/failure';
import { OBJECT_FIT, usePlayerPage } from '@/app/player/page';

interface TrailerProps {
  item: BaseItemDto;
  trailer: Trailer;
  onBack(): void;
  onPrevious?: () => void;
  onNext?: () => void;
  several: boolean;
}

export function TrailerPage({
  itemId,
  index,
}: {
  itemId: string;
  index: number;
}) {
  const item = useItem(itemId);
  usePlayerPage();
  const host = currentHost();
  usePlayerFullscreen(!host.player || !!host.fullscreen);
  // The one player can't play both.
  React.useEffect(closePlayback, []);
  const trailers = item.data ? trailersOf(item.data) : [];
  const trailer = trailers[index];
  const playback = useTrailerPlayback(trailer?.url);
  const prefs = usePlaybackPrefs();
  const back = () => goBack(to.item(itemId));
  const step = (by: number) =>
    navigate(to.trailer(itemId, index + by), { replace: true });

  if (!item.data || (trailer && !playback.data) || prefs.isLoading) {
    if (item.isError || playback.isError)
      return (
        <TrailerFailure message={t`This trailer didn't load.`} onBack={back} />
      );
    return <Cover item={item.data} />;
  }
  if (!trailer || !playback.data)
    return <TrailerFailure message={t`This trailer is gone.`} onBack={back} />;
  const props: TrailerProps = {
    item: item.data,
    trailer,
    onBack: back,
    onPrevious: index > 0 ? () => step(-1) : undefined,
    onNext: index < trailers.length - 1 ? () => step(1) : undefined,
    several: trailers.length > 1,
  };
  const found = playback.data;
  if (found.kind === 'external')
    return (
      <TrailerElsewhere
        key={found.url}
        item={item.data}
        message={t`This trailer can't play in the app.`}
        url={found.url}
        onBack={back}
      />
    );
  if (found.kind === 'embed')
    return <EmbeddedTrailer {...props} id={found.id} />;
  return (
    <PlayedTrailer
      key={trailer.url}
      {...props}
      url={found.url}
      originalLanguage={found.originalLanguage}
      prefs={prefs.prefs}
    />
  );
}

function Controls({
  item,
  trailer,
  player,
  onBack,
  onPrevious,
  onNext,
  several,
}: TrailerProps & { player: PlayerController }) {
  const failure = player.state.error ?? '';
  return player.state.error ? (
    <TrailerElsewhere
      key={trailer.url}
      item={item}
      message={t`This trailer didn't play: ${failure}`}
      url={trailer.url}
      onBack={onBack}
    />
  ) : (
    <PlayerControls
      item={item}
      player={player}
      onBack={onBack}
      caption={trailer.name}
      steps={several ? 'trailer' : undefined}
      onPrevious={onPrevious}
      onNext={onNext}
    />
  );
}

function PlayedTrailer({
  url: found,
  originalLanguage: foundLanguage,
  prefs,
  ...props
}: TrailerProps & {
  url: string;
  originalLanguage: string | undefined;
  prefs: PlaybackPrefs;
}) {
  const { client } = useSession();
  const video = React.useRef<HTMLVideoElement>(null);
  const [hostPlayer] = React.useState(() => currentHost().player);
  const [fit] = useSetting(settings.video.fit);
  const [subtitleStyle] = useSetting(settings.subtitle.style);
  const [{ url, originalLanguage, startMs }, setPlayed] = React.useState({
    url: found,
    originalLanguage: foundLanguage,
    startMs: 0,
  });
  const refresh = useRefreshTrailer();
  const refreshed = React.useRef(false);
  // YouTube can refuse the rest of a trailer it began to send, but not to new links.
  const withNewLinks = async (positionMs: number) => {
    if (refreshed.current || !youTubeId(props.trailer.url)) return false;
    refreshed.current = true;
    const next = await refresh(props.trailer.url).catch(() => null);
    if (next?.kind !== 'video' || next.url === url) return false;
    setPlayed({
      url: next.url,
      originalLanguage: next.originalLanguage,
      startMs: positionMs,
    });
    return true;
  };
  const source = React.useMemo(
    () => trailerSource(url, originalLanguage),
    [url, originalLanguage]
  );
  const player = usePlayer([hostPlayer ?? videoEngine(video)], {
    client,
    item: props.item,
    url,
    source,
    startMs,
    onEnded: props.onBack,
    onFailover: withNewLinks,
    prefs,
    subtitleStyle,
  });
  return (
    <div
      data-page="player"
      data-name="trailer"
      className={cn('fixed inset-0', !hostPlayer && 'bg-black')}
    >
      {hostPlayer ? (
        <Cover item={props.item} hidden={player.state.started} />
      ) : (
        <video
          ref={video}
          data-ui="video"
          className={cn('h-full w-full', OBJECT_FIT[fit])}
          autoPlay
          playsInline
        />
      )}
      <Controls {...props} player={player} />
    </div>
  );
}

/** The embed draws its own controls, so only a bar of the page's sits above it. */
function EmbeddedTrailer({
  item,
  trailer,
  id,
  onBack,
  onPrevious,
  onNext,
  several,
}: TrailerProps & { id: string }) {
  useAction('back', onBack);
  const button = (
    name: string,
    label: string,
    icon: React.ReactElement,
    onClick?: () => void
  ) => (
    <IconButton
      data-name={name}
      intent="gray-subtle"
      className="rounded-full"
      icon={icon}
      aria-label={label}
      disabled={!onClick}
      onClick={onClick}
    />
  );
  return (
    <div
      data-page="player"
      data-name="trailer"
      className="fixed inset-0 flex flex-col bg-black"
    >
      <div
        data-ui="trailer-bar"
        className="flex items-center gap-3 px-[max(1rem,env(safe-area-inset-left))] pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]"
      >
        {button(
          'exit',
          t`Back`,
          <LuArrowLeft className="rtl:-scale-x-100" />,
          onBack
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{item.Name}</p>
          <p className="truncate text-sm text-gray-300">{trailer.name}</p>
        </div>
        {several && (
          <>
            {button(
              'previous',
              t`Previous trailer`,
              <LuSkipBack />,
              onPrevious
            )}
            {button('next', t`Next trailer`, <LuSkipForward />, onNext)}
          </>
        )}
      </div>
      <iframe
        data-ui="trailer-embed"
        title={trailer.name}
        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="min-h-0 w-full flex-1 border-0"
      />
    </div>
  );
}

/** For a trailer that can't play here: the device's YouTube app where it opens it, or why. */
function TrailerElsewhere({
  item,
  message,
  url,
  onBack,
}: {
  item: BaseItemDto;
  message: string;
  url: string;
  onBack(): void;
}) {
  const id = youTubeId(url);
  const [opening, setOpening] = React.useState(
    () => !!id && !!currentHost().openYouTube
  );
  const back = useLatest(onBack);
  React.useEffect(() => {
    if (!opening || !id) return;
    let left = false;
    void currentHost()
      .openYouTube?.(id)
      .then((opened) => {
        if (left) return;
        if (opened) back.current();
        else setOpening(false);
      });
    return () => {
      left = true;
    };
  }, [opening, id, back]);
  if (opening) return <Cover item={item} />;
  return (
    <TrailerFailure
      message={message}
      external={id ? url : undefined}
      onBack={onBack}
    />
  );
}

function TrailerFailure({
  message,
  external,
  onBack,
}: {
  message: string;
  external?: string;
  onBack(): void;
}) {
  return (
    <PlayerFailure
      message={message}
      onBack={onBack}
      action={
        external
          ? {
              label: t`Open its page`,
              icon: <BiLinkExternal />,
              run: () => openLink(external),
            }
          : undefined
      }
    />
  );
}
