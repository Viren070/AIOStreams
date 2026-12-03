import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { BiArrowBack, BiCog, BiRefresh } from 'react-icons/bi';
import { Button } from '@aiostreams/ui/button';
import { formatBytes } from '@aiostreams/ui/core/format';
import { cn } from '@aiostreams/ui/core/styling';
import { useSession } from '@/lib/jellyfin/session';
import {
  usePlaybackPrefs,
  type PlaybackPrefs,
} from '@/lib/jellyfin/user-config';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';
import { currentHost } from '@/lib/hosts';
import { leaveAppPip, useAppPip } from '@/lib/hosts/shell/pip';
import { useAction } from '@/lib/input';
import { settings, useSetting } from '@/lib/settings';
import { goBack, navigate, to } from '@/lib/paths';
import { usePlayerFullscreen } from '@/lib/playback/fullscreen';
import { closePlayback } from '@/lib/playback/session';
import { useYouTubeStream } from '@/lib/playback/stream';
import { usePlayer } from '@/lib/playback/use-player';
import type { EngineFactory } from '@/lib/playback/engine';
import { linkProblem, parseLink } from '@/lib/playback/links';
import {
  waitingText,
  type EngineSource,
  type EngineStream,
  type FileChoice,
  type StreamStats,
} from '@/lib/streams';
import { useLatest } from '@/hooks/use-latest';
import { PlayerControls } from '@/features/player/controls';
import { Cover } from '@/features/player/cover';
import { PlayerFailure } from '@/features/player/failure';
import {
  AppPipPage,
  cueCss,
  OBJECT_FIT,
  PageSubtitle,
  pageEngines,
  PlayerStats,
  useFullWindowFor,
  useKeepAwake,
  usePlayerPage,
} from '@/app/player/page';

/** Plays a pasted link in the app's player, as any player would, outside any title. */
export function LinkPage({ text }: { text: string }) {
  const link = React.useMemo(() => parseLink(text), [text]);
  // Kept, as a new one would open the release again.
  const engineSource = React.useMemo(
    (): EngineSource | null =>
      link?.kind === 'torrent' ? { torrent: link.torrent } : null,
    [link]
  );
  usePlayerPage();
  const host = currentHost();
  usePlayerFullscreen(!host.player || !!host.fullscreen);
  // The one player can't play both.
  React.useEffect(closePlayback, []);
  React.useEffect(() => leaveAppPip, []);
  const back = () => goBack(to.search());
  const problem = linkProblem(link);
  if (link && !problem) {
    if (link.kind === 'url')
      return <LinkPlayer name={link.name} url={link.url} onBack={back} />;
    if (link.kind === 'youtube')
      return <YouTubeLink id={link.id} name={link.name} onBack={back} />;
    if (engineSource)
      return (
        <EngineLink source={engineSource} name={link.name} onBack={back} />
      );
  }
  return (
    <PlayerFailure
      message={problem?.reason ?? ''}
      onBack={back}
      action={
        problem?.inSettings
          ? {
              label: t`Open settings`,
              icon: <BiCog />,
              run: () => navigate(to.settings('player'), { replace: true }),
            }
          : undefined
      }
    />
  );
}

/** What stands in for a title in the player's parts. */
const linkItem = (name: string): BaseItemDto => ({
  Id: 'link',
  Name: name,
  Type: 'Video',
});

function Waiting({
  name,
  status,
  onBack,
}: {
  name: string;
  status?: string;
  onBack(): void;
}) {
  useAction('back', onBack);
  const item = React.useMemo(() => linkItem(name), [name]);
  return <Cover item={item} status={status} />;
}

function YouTubeLink({
  id,
  name,
  onBack,
}: {
  id: string;
  name: string;
  onBack(): void;
}) {
  const stream = useYouTubeStream(id);
  if (stream.isLoading) return <Waiting name={name} onBack={onBack} />;
  if (!stream.data)
    return (
      <PlayerFailure message={t`This video didn't load.`} onBack={onBack} />
    );
  return <LinkPlayer name={name} url={stream.data} onBack={onBack} />;
}

const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

/** Opens the release in the app's engine, asking which file where it holds several. */
function EngineLink({
  source,
  name,
  onBack,
}: {
  source: EngineSource;
  name: string;
  onBack(): void;
}) {
  const [opened, setOpened] = React.useState<{
    url: string;
    stream: EngineStream;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [stats, setStats] = React.useState<StreamStats | null>(null);
  const [asking, setAsking] = React.useState<{
    files: FileChoice[];
    pick(file: FileChoice): void;
  } | null>(null);
  const [picked, setPicked] = React.useState<FileChoice | null>(null);
  const [reload, setReload] = React.useState({ n: 0, at: 0 });
  const onReload = React.useCallback(
    (at: number) => setReload((r) => ({ n: r.n + 1, at })),
    []
  );
  React.useEffect(() => {
    let over = false;
    const stream = currentHost().streams!.open(source, {
      choose: (files) =>
        new Promise((resolve) => {
          if (over) return;
          setAsking({
            files,
            pick: (file) => {
              setAsking(null);
              setPicked(file);
              resolve(file.selector);
            },
          });
        }),
    });
    let unlisten = stream.stats(setStats);
    const stopStats = () => {
      unlisten();
      unlisten = () => {};
    };
    stream.ready.then(
      (url) => {
        stopStats();
        if (!over) setOpened({ url, stream });
      },
      (e: Error) => {
        stopStats();
        if (!over) setError(e.message);
      }
    );
    return () => {
      over = true;
      stopStats();
      stream.close();
    };
  }, [source]);
  const shown = picked ? fileName(picked.name) : name;
  if (error)
    return (
      <PlayerFailure
        message={t`This link didn't start: ${error}`}
        onBack={onBack}
      />
    );
  if (asking)
    return (
      <FileList files={asking.files} onPick={asking.pick} onBack={onBack} />
    );
  if (!opened)
    return <Waiting name={shown} status={waitingText(stats)} onBack={onBack} />;
  return (
    <LinkPlayer
      key={reload.n}
      name={shown}
      url={opened.url}
      stream={opened.stream}
      startMs={reload.at}
      onBack={onBack}
      onReload={onReload}
    />
  );
}

function FileList({
  files,
  onPick,
  onBack,
}: {
  files: FileChoice[];
  onPick(file: FileChoice): void;
  onBack(): void;
}) {
  useAction('back', onBack);
  const sorted = React.useMemo(
    () =>
      [...files].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true })
      ),
    [files]
  );
  return (
    <div
      data-ui="link-files"
      className="fixed inset-0 z-20 flex justify-center bg-black/90 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]"
    >
      <div className="flex min-h-0 w-full max-w-xl flex-col gap-4">
        <div className="flex items-center gap-3">
          <Button
            intent="gray-outline"
            className="rounded-full"
            leftIcon={<BiArrowBack className="rtl:-scale-x-100" />}
            onClick={onBack}
          >
            <Trans>Back</Trans>
          </Button>
          <h1 className="text-lg font-semibold">
            <Trans>Choose a file</Trans>
          </h1>
        </div>
        <ul className="-mx-2 min-h-0 overflow-y-auto">
          {sorted.map((file, i) => (
            <li key={file.selector}>
              <button
                type="button"
                data-focus="own"
                data-ui="link-file"
                autoFocus={i === 0}
                title={file.name}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors hover:bg-white/[0.04] focus-visible:bg-white/10 [[data-tv]_&]:py-3"
                onClick={() => onPick(file)}
              >
                <span className="min-w-0 flex-1 truncate">
                  {fileName(file.name)}
                </span>
                <span className="flex-none text-sm text-[--muted]">
                  {formatBytes(file.size)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

interface LinkPlayerProps {
  name: string;
  url: string;
  /** The app's engine serving it, whose stats get a page. */
  stream?: EngineStream;
  startMs?: number;
  onBack(): void;
  /** Loads it again from there. */
  onReload?(positionMs: number): void;
}

function LinkPlayer(props: LinkPlayerProps) {
  const prefs = usePlaybackPrefs();
  if (prefs.isLoading)
    return <Waiting name={props.name} onBack={props.onBack} />;
  return <PlayedLink {...props} prefs={prefs.prefs} />;
}

/** The host's player beneath the page, else the page's own video, behind the title until the first frame. */
function PlayedLink({
  name,
  url,
  stream,
  startMs = 0,
  onBack,
  onReload,
  prefs,
}: LinkPlayerProps & { prefs: PlaybackPrefs }) {
  const { client } = useSession();
  const video = React.useRef<HTMLVideoElement>(null);
  const [hostPlayer] = React.useState(() => currentHost().player);
  const [engines] = React.useState((): EngineFactory[] =>
    hostPlayer ? [hostPlayer] : pageEngines(video)
  );
  const [fit] = useSetting(settings.video.fit);
  const [subtitleStyle] = useSetting(settings.subtitle.style);
  const item = React.useMemo(() => linkItem(name), [name]);
  // No id, so nothing is kept for a link, such as a subtitle delay.
  const source = React.useMemo((): SourceInfo => ({ Name: name }), [name]);
  const player = usePlayer(engines, {
    client,
    item,
    source,
    url,
    startMs,
    onEnded: onBack,
    prefs,
    subtitleStyle,
    stream,
    // Reading ahead for pictures would fetch the release out of order.
    thumbnails: stream ? false : undefined,
  });
  const position = useLatest(() => player.playhead.positionMs);
  React.useEffect(
    () => stream?.onCorrupt(() => onReload?.(position.current())),
    [stream, onReload, position]
  );
  useKeepAwake(player, !hostPlayer);
  const { started, error, pictureInPicture } = player.state;
  const failure = error ?? '';
  const pip = useAppPip();
  useFullWindowFor(!!error);
  if (pip) return <AppPipPage player={player} live={false} onClose={onBack} />;
  return (
    <>
      <Cover item={item} hidden={started} />
      <div data-page="player" data-name="link" className="fixed inset-0">
        {!hostPlayer && (
          <>
            <style>{cueCss(subtitleStyle)}</style>
            <div
              data-ui="video-frame"
              className={cn(
                'absolute inset-0 isolate [container-type:size]',
                pictureInPicture && 'invisible'
              )}
            >
              <video
                ref={video}
                data-ui="video"
                className={cn(
                  'h-full w-full bg-black transition-opacity duration-700 ease-out',
                  OBJECT_FIT[fit],
                  !started && 'opacity-0'
                )}
                autoPlay
                playsInline
              />
              <PageSubtitle
                framed
                text={player.subtitleText}
                style={subtitleStyle}
                lift={player.subtitleLift}
              />
            </div>
          </>
        )}
        {hostPlayer && (
          <PageSubtitle
            text={player.subtitleText}
            style={subtitleStyle}
            lift={player.subtitleLift}
          />
        )}
        {player.stats && <PlayerStats rows={player.stats.rows} />}
        {error ? (
          <PlayerFailure
            message={t`Playback failed: ${failure}`}
            onBack={onBack}
            action={
              player.retry && {
                label: player.retry.label,
                icon: <BiRefresh />,
                run: player.retry.run,
              }
            }
          />
        ) : (
          <PlayerControls item={item} player={player} onBack={onBack} />
        )}
      </div>
    </>
  );
}
