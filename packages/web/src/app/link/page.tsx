import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { BiArrowBack, BiCog, BiRefresh } from 'react-icons/bi';
import { Button } from '@aiostreams/ui/button';
import { formatBytes } from '@aiostreams/ui/core/format';
import { useSession } from '@/lib/jellyfin/session';
import {
  usePlaybackPrefs,
  type PlaybackPrefs,
} from '@/lib/jellyfin/user-config';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';
import { currentHost } from '@/lib/hosts';
import { useAppPip } from '@/lib/hosts/shell/pip';
import { useAction } from '@/lib/input';
import { settings, useSetting } from '@/lib/settings';
import { navigate, to } from '@/lib/paths';
import { endNowPlaying } from '@/lib/playback/now-playing';
import {
  canMinimise,
  closePlayback,
  minimisePlayback,
  stopPlayback,
} from '@/lib/playback/session';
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
import { MiniPlayer } from '@/features/player/mini-player';
import {
  pageEngines,
  PlayerSurface,
  useFullWindowFor,
  useKeepAwake,
  useSessionPage,
} from '@/app/player/page';

interface LinkView {
  mini: boolean;
  back(): void;
  stop(): void;
  minimise?: () => void;
}

/** Plays a pasted link in the app's player, as any player would, outside any title. */
export function LinkPage({
  text,
  name,
  startMs,
  mini,
}: {
  text: string;
  name?: string;
  startMs?: number;
  mini: boolean;
}) {
  const link = React.useMemo(() => {
    const parsed = parseLink(text);
    return parsed && name ? { ...parsed, name } : parsed;
  }, [text, name]);
  // Kept, as a new one would open the release again.
  const engineSource = React.useMemo(
    (): EngineSource | null =>
      link?.kind === 'torrent' ? { torrent: link.torrent } : null,
    [link]
  );
  useSessionPage(mini);
  useFullWindowFor(mini);
  React.useEffect(() => endNowPlaying, []);
  const small = useLatest(mini);
  const stop = React.useCallback(() => {
    if (small.current) closePlayback();
    else stopPlayback(to.search());
  }, [small]);
  const minimise = canMinimise()
    ? () => minimisePlayback(to.search())
    : undefined;
  const view: LinkView = {
    mini,
    back: () =>
      minimise && settings.player.back.read() === 'minimise'
        ? minimise()
        : stop(),
    stop,
    minimise,
  };
  const problem = linkProblem(link);
  if (link && !problem) {
    if (link.kind === 'url' || link.kind === 'file')
      return (
        <LinkPlayer
          name={link.name}
          url={link.kind === 'url' ? link.url : link.path}
          startMs={startMs}
          view={view}
        />
      );
    if (link.kind === 'youtube')
      return <YouTubeLink id={link.id} name={link.name} view={view} />;
    if (engineSource)
      return <EngineLink source={engineSource} name={link.name} view={view} />;
  }
  const reason = problem?.reason ?? '';
  return (
    <Unplayed name={link?.name ?? text} error={reason} view={view}>
      <PlayerFailure
        message={reason}
        onBack={stop}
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
    </Unplayed>
  );
}

/** What stands in for a title in the player's parts. */
const linkItem = (name: string): BaseItemDto => ({
  Id: 'link',
  Name: name,
  Type: 'Video',
});

function Unplayed({
  name,
  error,
  view,
  children,
}: {
  name: string;
  error?: string;
  view: LinkView;
  children: React.ReactNode;
}) {
  const item = React.useMemo(() => linkItem(name), [name]);
  return view.mini ? <MiniPlayer item={item} error={error} /> : children;
}

function Waiting({
  name,
  status,
  view,
}: {
  name: string;
  status?: string;
  view: LinkView;
}) {
  return (
    <Unplayed name={name} view={view}>
      <WaitingCover name={name} status={status} onBack={view.stop} />
    </Unplayed>
  );
}

function WaitingCover({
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
  view,
}: {
  id: string;
  name: string;
  view: LinkView;
}) {
  const stream = useYouTubeStream(id);
  if (stream.isLoading) return <Waiting name={name} view={view} />;
  if (!stream.data) {
    const failed = t`This video didn't load.`;
    return (
      <Unplayed name={name} error={failed} view={view}>
        <PlayerFailure message={failed} onBack={view.stop} />
      </Unplayed>
    );
  }
  return <LinkPlayer name={name} url={stream.data} view={view} />;
}

const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

/** Opens the release in the app's engine, asking which file where it holds several. */
function EngineLink({
  source,
  name,
  view,
}: {
  source: EngineSource;
  name: string;
  view: LinkView;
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
  if (error) {
    const failed = t`This link didn't start: ${error}`;
    return (
      <Unplayed name={shown} error={failed} view={view}>
        <PlayerFailure message={failed} onBack={view.stop} />
      </Unplayed>
    );
  }
  if (asking)
    return (
      <Unplayed name={shown} view={view}>
        <FileList
          files={asking.files}
          onPick={asking.pick}
          onBack={view.stop}
        />
      </Unplayed>
    );
  if (!opened)
    return <Waiting name={shown} status={waitingText(stats)} view={view} />;
  return (
    <LinkPlayer
      key={reload.n}
      name={shown}
      url={opened.url}
      stream={opened.stream}
      startMs={reload.at}
      view={view}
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
  view: LinkView;
  /** Loads it again from there. */
  onReload?(positionMs: number): void;
}

function LinkPlayer(props: LinkPlayerProps) {
  const prefs = usePlaybackPrefs();
  if (prefs.isLoading) return <Waiting name={props.name} view={props.view} />;
  return <PlayedLink {...props} prefs={prefs.prefs} />;
}

/** The host's player beneath the page, else the page's own video, behind the title until the first frame. */
function PlayedLink({
  name,
  url,
  stream,
  startMs = 0,
  view,
  onReload,
  prefs,
}: LinkPlayerProps & { prefs: PlaybackPrefs }) {
  const { client } = useSession();
  const video = React.useRef<HTMLVideoElement>(null);
  const [hostPlayer] = React.useState(() => currentHost().player);
  const [engines] = React.useState((): EngineFactory[] =>
    hostPlayer ? [hostPlayer] : pageEngines(video)
  );
  const [subtitleStyle] = useSetting(settings.subtitle.style);
  const item = React.useMemo(() => linkItem(name), [name]);
  // No id, so nothing is kept for a link, such as a subtitle delay.
  const source = React.useMemo(
    (): SourceInfo => ({
      Name: name,
      Container: /\.(mkv|webm|mp4|m4v|mov)(?:[?#]|$)/i.exec(url)?.[1],
    }),
    [name, url]
  );
  const player = usePlayer(engines, {
    client,
    item,
    source,
    url,
    startMs,
    onEnded: view.stop,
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
  const { started, error } = player.state;
  const pip = useAppPip();
  const failure = error ?? '';
  return (
    <>
      {!view.mini && <Cover item={item} hidden={started || pip} />}
      <PlayerSurface
        video={hostPlayer ? undefined : video}
        player={player}
        controls={player}
        item={item}
        source={source}
        mini={view.mini}
        needsPage={!!error}
        onClose={view.stop}
      >
        {(controls) =>
          error ? (
            <PlayerFailure
              message={t`Playback failed: ${failure}`}
              onBack={view.stop}
              action={
                player.retry && {
                  label: player.retry.label,
                  icon: <BiRefresh />,
                  run: player.retry.run,
                }
              }
            />
          ) : (
            <PlayerControls
              item={item}
              player={controls}
              onBack={view.back}
              onMinimise={view.minimise}
            />
          )
        }
      </PlayerSurface>
    </>
  );
}
