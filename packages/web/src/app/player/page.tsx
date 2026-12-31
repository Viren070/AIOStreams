import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import { createPortal } from 'react-dom';
import { toast } from '@/lib/toast';
import { useQueryClient } from '@tanstack/react-query';
import {
  BiArrowBack,
  BiChevronDown,
  BiChevronUp,
  BiCopy,
  BiLayer,
  BiRefresh,
} from 'react-icons/bi';
import { Button } from '@aiostreams/ui/button';
import { copyToClipboard } from '@aiostreams/ui/utils/clipboard';
import { cn } from '@aiostreams/ui/core/styling';
import { useSession } from '@/lib/jellyfin/session';
import { useItem, useListedItem } from '@/lib/jellyfin/queries';
import {
  useLaterSubtitles,
  useMaxBitrate,
  usePlaybackInfo,
  usePlaybackInfoOptions,
  useSegments,
} from '@/lib/jellyfin/playback-info';
import { useRefreshAll } from '@/lib/jellyfin/watch-state';
import {
  findVersion,
  lastVersionOf,
  lastVersions,
  playableSources,
} from '@/lib/playback/sources';
import { type Live, useLive } from '@/lib/live-value';
import { chosenPlayer } from '@/lib/playback/player-choice';
import {
  directUrl,
  requiredHeaders,
  useYouTubeStream,
} from '@/lib/playback/stream';
import { nextVersions, noteStarted, noteFailed } from '@/lib/playback/failover';
import {
  streamsFromEngine,
  useEngineStart,
  useStandby,
} from '@/lib/playback/start';
import type { EngineStream } from '@/lib/streams';
import { PlaybackReporter } from '@/lib/playback/reporter';
import { usePlaybackBrightness } from '@/lib/playback/brightness';
import { currentHost } from '@/lib/hosts';
import { appLog } from '@/lib/hosts/shell/bridge';
import { useFeature } from '@/lib/jellyfin/server-info';
import {
  leaveFullscreen,
  usePlayerFullscreen,
} from '@/lib/playback/fullscreen';
import { usePlayer } from '@/lib/playback/use-player';
import type { EngineFactory, StatsRow } from '@/lib/playback/engine';
import { videoEngine } from '@/lib/playback/video';
import { playsWithWebGpu } from '@/lib/playback/player-choice';
import { webGpuEngine } from '@/lib/playback/webgpu';
import {
  transcodes,
  transcodeServer,
  transcodingEngine,
} from '@/lib/playback/transcoding';
import { mayConvert } from '@/lib/playback/quality';
import { serverChapters, trickplayFeed } from '@/lib/playback/trickplay';
import { useNowPlaying } from '@/lib/playback/now-playing';
import { usePlayingAnime } from '@/lib/playback/upscaling';
import {
  useRememberedPicks,
  useRememberPicks,
  withRememberedPick,
} from '@/lib/playback/remembered-tracks';
import type {
  PlayerOptions,
  PlayerController,
} from '@/lib/playback/controller';
import {
  settings,
  useSetting,
  type SubtitleStyle,
  type VideoFit,
} from '@/lib/settings';
import {
  SUBTITLE_LIFT_EASE,
  SUBTITLE_LIFT_MS,
  subtitleCss,
  subtitleHeight,
  subtitleLine,
  subtitleScale,
} from '@/lib/subtitles/style';
import {
  usePlaybackPrefs,
  type PlaybackPrefs,
} from '@/lib/jellyfin/user-config';
import { fullTitle, ticksToMs } from '@/lib/format';
import { navigate, to, versionsPath } from '@/lib/paths';
import { playbackTitlePage } from '@/lib/title-history';
import {
  backFromTitlePlayback,
  canMinimise,
  closePlayback,
  minimisePlayback,
  playbackNow,
  playerBack,
  playOn,
  setLaunched,
  stopPlayback,
  titleOf,
  usePlayback,
} from '@/lib/playback/session';
import { leaveAppPip, useAppPip } from '@/lib/hosts/shell/pip';
import {
  canUseDocumentPip,
  closeDocumentPip,
  onDocumentPipLeave,
  openDocumentPip,
  useDocumentPip,
} from '@/lib/playback/document-pip';
import { PictureInPicture } from '@/features/player/picture-in-picture';
import { endOf, noteChannelPlayed } from '@/features/live-tv/live-tv';
import { useZap, type Zap } from '@/features/player/live';
import { useAction } from '@/lib/input';
import { MiniPlayer, type MiniVideoPlace } from '@/features/player/mini-player';
import { noteLastPlayed } from '@/lib/last-played';
import { PlayerControls } from '@/features/player/controls';
import { countPlayedOn, useUpNextPrompt } from '@/features/player/next-episode';
import { useSegmentSkip, type SegmentSkip } from '@/features/player/segments';
import {
  useVersionPicker,
  VersionPickerProvider,
} from '@/features/versions/version-picker';
import { chapterSegments, guessedSegments } from '@/lib/playback/chapters';
import type {
  BaseItemDto,
  MediaSegmentDto,
  MediaStream,
  SourceInfo,
} from '@/lib/jellyfin/types';
import { useDownloadOf, type Download } from '@/lib/downloads';
import { Cover } from '@/features/player/cover';
import { party, useParty } from '@/lib/party/party';
import {
  leavePartyPlayback,
  usePartyBinding,
  usePartyNeighbours,
} from '@/lib/party/follow';
import { usePlayForParty } from '@/lib/party/actions';
import { usePartyPlayer } from '@/lib/party/playback';
import { PartyLayer } from '@/features/party/party-layer';
import { useRemotePlayer } from '@/features/remote/remote-target';
import { indexForTrack } from '@/lib/remote/tracks';
import { useLatest } from '@/hooks/use-latest';
import { openPartySheet } from '@/features/party/sheet-state';
import { usePlaylistEdits, usePlaylistName } from '@/lib/playlists';

interface PlayerProps {
  mini: boolean;
  item: BaseItemDto;
  source: SourceInfo;
  playSessionId: string | null;
  startMs: number;
  prefs: PlaybackPrefs;
  launched?: PlayerOptions['launched'];
  local?: Download;
  /** A YouTube version's stream. */
  youTube?: string;
  /** A version the app's engine streams, where it serves it. */
  engine?: { url: string; stream?: EngineStream };
  /** Whether the cover still hides the player, until its first frame. */
  onCovered(covered: boolean): void;
  /** The playlist it was started from. */
  playlist?: string;
  onQuality?(bitrate: number, positionMs: number): void;
  /** Loads the version again from there. */
  onReload?(positionMs: number): void;
}

/**
 * The page keeps no scrollbar, or the space reserved for one, over the video,
 * and no backdrop (see PageBackground).
 */
export function usePlayerPage(enabled = true) {
  React.useLayoutEffect(() => {
    if (!enabled) return;
    const html = document.documentElement;
    const previous = [html.style.overflowY, html.style.scrollbarGutter];
    html.style.overflowY = 'hidden';
    html.style.scrollbarGutter = 'auto';
    html.classList.add('playing');
    return () => {
      [html.style.overflowY, html.style.scrollbarGutter] = previous;
      html.classList.remove('playing');
    };
  }, [enabled]);
}

export const OBJECT_FIT: Record<VideoFit, string> = {
  fit: 'object-contain',
  crop: 'object-cover',
  stretch: 'object-fill',
};

export function pageEngines(
  video: React.RefObject<HTMLVideoElement | null>
): EngineFactory[] {
  const own = videoEngine(video);
  return playsWithWebGpu() ? [webGpuEngine(video), own] : [own];
}

export function PlayerPage({
  itemId,
  sourceId,
  startMs,
  playlist,
  mini,
}: {
  itemId: string;
  sourceId: string;
  startMs: number;
  playlist?: string;
  mini: boolean;
}) {
  const download = useDownloadOf(itemId);
  // A finished download plays its own file, with or without the server.
  const local =
    download?.state === 'done' &&
    download.local &&
    download.source &&
    (!sourceId || sourceId === download.source.Id)
      ? download
      : undefined;
  const { client } = useSession();
  const fetched = useItem(itemId);
  const item = { ...fetched, data: fetched.data ?? local?.item };
  const titleBack = !mini && playerBack() === 'title';
  const listedForBack = useListedItem(itemId, titleBack && !item.data);
  const backItem = item.data ?? listedForBack;
  const listed = usePlaybackInfo(itemId, { enabled: !local && !sourceId });
  const [instead, setInstead] = React.useState<string>();
  const [autoPlay] = useSetting(settings.playback.autoPlayFirst);
  const named =
    instead || sourceId || playableSources(listed.data)[0]?.Id || undefined;
  const info = usePlaybackInfo(itemId, {
    sourceId: named,
    enabled: !local && !!named,
  });
  const playback = usePlaybackPrefs();
  const picks = useRememberedPicks();
  useSessionPage(mini);

  // Pinned once found: a refreshed version list must not restart playback.
  const [playing, setPlaying] = React.useState<Omit<
    PlayerProps,
    'startMs' | 'onCovered' | 'playlist' | 'mini' | 'onQuality'
  > | null>(null);
  const [restart, setRestart] = React.useState<{ at: number; n: number }>();
  const changeQuality = React.useCallback((bitrate: number, at: number) => {
    settings.player.quality.write(bitrate);
    setRestart((r) => ({ at, n: (r?.n ?? 0) + 1 }));
    setPlaying(null);
  }, []);
  const reload = React.useCallback(
    (at: number) => setRestart((r) => ({ at, n: (r?.n ?? 0) + 1 })),
    []
  );
  const [covered, setCovered] = React.useState(true);
  const sources = local ? [local.source!] : playableSources(info.data);
  const source = named ? sources.find((s) => s.Id === named) : sources[0];
  const channel = item.data?.Type === 'TvChannel';
  const gone =
    !playing &&
    !!item.data &&
    (info.data ? !source : !sourceId && !!listed.error);
  // A named version that is gone: its release from another addon, else the
  // first where the setting skips the list.
  let standIn: SourceInfo | undefined;
  if (gone && info.data && !instead && !channel) {
    const last = lastVersions.get(itemId);
    standIn =
      findVersion(sources, last?.id === named ? last : undefined) ??
      (autoPlay ? sources[0] : undefined);
    if (standIn) setInstead(standIn.Id!);
  }
  const missing = gone && !standIn;
  const zap = useZap(itemId, channel);
  const youTubeId = playing ? undefined : source?.aiostreams?.ytId;
  const youTube = useYouTubeStream(youTubeId);
  const fromEngine =
    !playing && !local && !!source && streamsFromEngine(source);
  const engine = useEngineStart(client, itemId, source, fromEngine);
  const engineStream = playing?.engine?.stream;
  React.useEffect(() => () => engineStream?.close(), [engineStream]);
  const opened = engine.opened;
  const won = opened && opened.source.Id !== source?.Id ? opened : null;
  const fromLink =
    playing &&
    !playing.engine &&
    !playing.launched &&
    !playing.local &&
    !playing.youTube &&
    !playing.source.IsInfiniteStream
      ? playing.source
      : undefined;
  const standby = useStandby(client, itemId, fromLink, covered);
  const winner = won ?? standby;
  // A later version that won plays under its own id, which switching versions goes by.
  React.useEffect(() => {
    if (!winner) return;
    winner.stream?.close();
    playOn({ itemId, sourceId: winner.source.Id!, startMs, playlist });
  }, [winner, itemId, startMs, playlist]);
  const miniNow = React.useRef(mini);
  miniNow.current = mini;
  React.useEffect(() => {
    if (!missing || !item.data) return;
    lastVersions.set(itemId, undefined);
    // In the mini player, a title moved on to has no page to list its versions on.
    if (miniNow.current) {
      closePlayback();
      if (channel) toast.error(t`Nothing plays on this channel right now.`);
    }
    // A channel stays in the player, which zaps on from it.
    else if (!channel)
      navigate(versionsPath(item.data, playlist), { replace: true });
  }, [missing, item.data, itemId, playlist, channel]);
  React.useEffect(() => {
    if (playing) noteLastPlayed(playing.item, playing.source);
  }, [playing]);
  if (
    !playing &&
    item.data &&
    source &&
    (!youTubeId || youTube.data) &&
    (!fromEngine || (opened && !won)) &&
    !playback.isLoading &&
    !picks.isLoading
  ) {
    const player = chosenPlayer();
    setPlaying({
      item: item.data,
      source,
      playSessionId: info.data?.PlaySessionId ?? null,
      prefs: withRememberedPick(playback.prefs, picks.data, item.data),
      launched: player.kind === 'launched' ? player : undefined,
      local,
      youTube: youTube.data ?? undefined,
      engine: opened ? { url: opened.url, stream: opened.stream } : undefined,
    });
  }

  const loading =
    (!item.data && item.isLoading) ||
    listed.isLoading ||
    info.isLoading ||
    playback.isLoading ||
    picks.isLoading ||
    youTube.isLoading ||
    (fromEngine && !engine.opened && !engine.failed) ||
    (missing && !channel);
  useFullWindowFor(mini || (!playing && !loading));
  const failed = missing
    ? t`Nothing plays on this channel right now.`
    : youTubeId && !youTube.data
      ? t`This video didn't load.`
      : engine.failed
        ? t`This version didn't start.`
        : t`This version is no longer available.`;
  if (mini && !playing)
    return <MiniPlayer item={item.data} error={loading ? undefined : failed} />;
  return (
    <>
      {!mini &&
        !playing &&
        loading &&
        currentHost().name === 'android-app' &&
        !playbackNow()?.docked && (
          <LoadingBack
            itemId={itemId}
            item={backItem}
            resolveItem={async () =>
              (await fetched.refetch({ cancelRefetch: false })).data
            }
          />
        )}
      {!mini && (
        <Cover
          item={item.data}
          hidden={!!playing && !covered}
          status={
            engine.status ??
            (!sourceId && !playing && loading
              ? t`Finding a version…`
              : undefined)
          }
        />
      )}
      {playing ? (
        <VersionPickerProvider>
          <Player
            key={restart?.n}
            {...playing}
            startMs={restart?.at ?? startMs}
            playlist={playlist}
            onCovered={setCovered}
            mini={mini}
            onQuality={changeQuality}
            onReload={reload}
          />
        </VersionPickerProvider>
      ) : loading ? null : (
        <Failure itemId={itemId} item={backItem} message={failed} zap={zap} />
      )}
    </>
  );
}

// The cover can show before there is a player to handle Back.
function LoadingBack({
  itemId,
  item,
  resolveItem,
}: {
  itemId: string;
  item?: BaseItemDto;
  resolveItem: () => Promise<BaseItemDto | undefined>;
}) {
  const pending = React.useRef(false);
  useAction('back', () => {
    if (pending.current) return;
    if (item || playerBack() !== 'title' || playbackTitlePage())
      return backFromTitlePlayback(itemId, item);
    // Wait for the existing query: an episode's ID alone doesn't identify its show.
    const playing = playbackNow();
    const key = window.history.state?.__TSR_key;
    pending.current = true;
    const finish = (resolved?: BaseItemDto) => {
      if (timer === undefined) return;
      window.clearTimeout(timer);
      timer = undefined;
      pending.current = false;
      if (playbackNow() === playing && window.history.state?.__TSR_key === key)
        backFromTitlePlayback(itemId, resolved);
    };
    // Back must still leave if the server never answers.
    let timer: number | undefined = window.setTimeout(finish, 1000);
    void resolveItem().then(finish);
  });
  return null;
}

/** The page of what the session plays, which the layout draws whether full or mini. */
export function useSessionPage(mini: boolean) {
  usePlayerPage(!mini);
  const host = currentHost();
  usePlayerFullscreen((!host.player || !!host.fullscreen) && !mini);
  const pip = useAppPip();
  usePlaybackBrightness(!mini && !pip);
  // Unless the next player's page took over.
  React.useEffect(
    () => () => {
      const open = playbackNow();
      if (!open || open.mini) leaveAppPip();
      if (!open) closeDocumentPip();
    },
    []
  );
}

/** The window shrunk to the video takes its size back for what it can't show. */
export function useFullWindowFor(needed: boolean) {
  React.useEffect(() => {
    if (needed) leaveAppPip();
  }, [needed]);
}

/**
 * The end of the file plays on or stops; a ref, since the player needs the
 * handler before the prompt that decides it exists. Stopping closes a player
 * in its own window, which playing on keeps.
 */
function useEnded(item: BaseItemDto, mini: boolean, close?: () => void) {
  const latestClose = React.useRef(close);
  latestClose.current = close;
  const small = React.useRef(mini);
  small.current = mini;
  const stop = React.useCallback(
    (fromBack = false) => {
      latestClose.current?.();
      if (small.current) closePlayback();
      else if (fromBack) backFromTitlePlayback(item.Id!, item);
      else stopPlayback(to.item(item.Id!));
    },
    [item]
  );
  const ended = React.useRef(stop);
  const onEnded = React.useCallback(() => ended.current(), []);
  const connect = (next: ReturnType<typeof useUpNextPrompt>) => {
    ended.current = () => {
      if (!next.autoplay || !next.next) return stop();
      void next.playOn().then((ok) => {
        if (!ok) stop();
      });
    };
  };
  return { stop, onEnded, connect };
}

function useSwitchVersion(
  item: BaseItemDto,
  source: SourceInfo,
  player: PlayerController,
  playlist?: string
) {
  const picker = useVersionPicker();
  return () =>
    picker.open(item, {
      startMs: player.playhead.positionMs,
      playing: source.Id ?? undefined,
      playlist,
    });
}

function useNextLiveVersion(
  item: BaseItemDto,
  source: SourceInfo,
  playlist?: string
) {
  const queryClient = useQueryClient();
  const infoOptions = usePlaybackInfoOptions();
  return async (): Promise<boolean> => {
    const info = await queryClient
      .fetchQuery(infoOptions(item.Id!))
      .catch(() => undefined);
    const versions = playableSources(info);
    const index = versions.findIndex((v) => v.Id === source.Id) + 1;
    const next = versions[index];
    if (!next) return false;
    appLog('info', `live: trying version ${index + 1} of ${versions.length}`);
    playOn({ itemId: item.Id!, sourceId: next.Id!, startMs: 0, playlist });
    return true;
  };
}

function useNextVersion(
  item: BaseItemDto,
  source: SourceInfo,
  playlist?: string
) {
  const queryClient = useQueryClient();
  const infoOptions = usePlaybackInfoOptions();
  return async (startMs: number): Promise<boolean> => {
    noteFailed(item.Id!, source);
    const info = await queryClient
      .fetchQuery(infoOptions(item.Id!))
      .catch(() => undefined);
    const playing = titleOf(playbackNow());
    if (
      !playing ||
      playing.itemId !== item.Id ||
      playing.sourceId !== source.Id
    )
      return true;
    const next = nextVersions(item.Id!, playableSources(info), source)[0];
    if (!next) return false;
    appLog('info', `failover: version ${source.Id} failed`);
    playOn({ itemId: item.Id!, sourceId: next.Id!, startMs, playlist });
    return true;
  };
}
/** Reports the playback the way a Jellyfin client does once it starts. */
function useReporting(
  player: PlayerController,
  {
    item,
    source,
    playSessionId,
  }: Pick<PlayerProps, 'item' | 'source' | 'playSessionId'>
) {
  const { client, user } = useSession();
  const state = React.useRef(player.state);
  state.current = player.state;
  const tracks = useLatest(() => {
    const streams = source.MediaStreams ?? [];
    return {
      audio: indexForTrack(
        streams,
        player.audioTracks,
        'audio',
        player.state.audio
      ),
      subtitle: indexForTrack(
        streams,
        player.subtitleTracks,
        'subtitle',
        player.state.subtitle
      ),
    };
  });
  const reporter = React.useRef<PlaybackReporter | null>(null);
  const refreshAll = useRefreshAll();
  const refresh = React.useRef(refreshAll);
  refresh.current = refreshAll;
  const { started, paused, stream } = player.state;
  const session = stream ? stream.playSessionId : playSessionId;
  const liveStreamId = stream?.liveStreamId;
  const transcoded = !!stream;
  // A server that sends the object without the feature numbers versions by position.
  const lasting = useFeature('versions') || !source.aiostreams;

  React.useEffect(() => {
    if (started && lasting) lastVersions.set(item.Id!, lastVersionOf(source));
  }, [started, lasting, item.Id, source]);
  React.useEffect(() => {
    if (started && item.Type === 'TvChannel')
      noteChannelPlayed(user.Id!, item.Id!);
  }, [started, user.Id, item.Type, item.Id]);

  const live = !!source.IsInfiniteStream;
  React.useEffect(() => {
    if (!started) return;
    const current = new PlaybackReporter(
      client,
      {
        itemId: item.Id!,
        mediaSourceId: source.Id!,
        playSessionId: session,
        userId: user.Id,
        live,
        transcode: transcoded ? { liveStreamId } : undefined,
      },
      () => ({
        ms: player.playhead.positionMs,
        paused: state.current.paused,
        durationMs: state.current.durationMs,
        ...tracks.current(),
      })
    );
    current.start();
    reporter.current = current;
    const onHide = () => void current.stop();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      // The position it leaves is what the pages behind offer to resume; live keeps none.
      void current.stop().then(() => {
        if (!live) refresh.current();
      });
      reporter.current = null;
    };
  }, [
    started,
    client,
    user.Id,
    item.Id,
    source.Id,
    session,
    live,
    transcoded,
    liveStreamId,
  ]);

  React.useEffect(() => {
    reporter.current?.progress(paused ? 'Pause' : 'Unpause');
  }, [paused]);

  const { audio, subtitle } = player.state;
  React.useEffect(() => {
    reporter.current?.progress('AudioTrackChange');
  }, [audio]);
  React.useEffect(() => {
    reporter.current?.progress('SubtitleTrackChange');
  }, [subtitle]);

  return React.useCallback(() => reporter.current?.finish(), []);
}

function Failure({
  itemId,
  message,
  item,
  source,
  onVersions,
  retry,
  zap,
}: {
  itemId: string;
  message: string;
  item?: BaseItemDto;
  source?: SourceInfo;
  onVersions?: () => void;
  retry?: { label: string; run(): void };
  zap?: Zap;
}) {
  const { client } = useSession();
  const step = zap?.step;
  const leave = () => backFromTitlePlayback(itemId, item);
  // A TV's Back would look for the navigation, which the player covers.
  useAction('back', leave);
  useAction('live.channelUp', () => step?.(1) ?? false, !!step);
  useAction('live.channelDown', () => step?.(-1) ?? false, !!step);
  const link =
    item && source && !currentHost().tv
      ? directUrl(client, item.Id!, source)
      : null;
  return (
    <div
      data-ui="player-error"
      className="fixed inset-0 z-20 flex items-center justify-center bg-black/90 p-6"
    >
      <div className="max-w-md space-y-4 text-center">
        <p className="text-lg font-semibold [overflow-wrap:anywhere]">
          {message}
        </p>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <Button
            intent="gray-outline"
            className="rounded-full"
            leftIcon={<BiArrowBack className="rtl:-scale-x-100" />}
            autoFocus={!onVersions && !retry && !step}
            onClick={leave}
          >
            <Trans>Back</Trans>
          </Button>
          {retry && (
            <Button
              intent="white"
              className="rounded-full"
              leftIcon={<BiRefresh />}
              autoFocus
              onClick={retry.run}
            >
              {retry.label}
            </Button>
          )}
          {onVersions && (
            <Button
              intent={retry ? 'gray-outline' : 'white'}
              className="rounded-full"
              leftIcon={<BiLayer />}
              autoFocus={!retry}
              onClick={onVersions}
            >
              <Trans>Other versions</Trans>
            </Button>
          )}
          {step && (
            <>
              <Button
                data-name="previous-channel"
                intent="gray-outline"
                className="rounded-full"
                leftIcon={<BiChevronUp />}
                onClick={() => step(-1)}
              >
                <Trans>Previous channel</Trans>
              </Button>
              <Button
                data-name="next-channel"
                intent={retry || onVersions ? 'gray-outline' : 'white'}
                className="rounded-full"
                leftIcon={<BiChevronDown />}
                autoFocus={!retry && !onVersions}
                onClick={() => step(1)}
              >
                <Trans>Next channel</Trans>
              </Button>
            </>
          )}
          {link && (
            <Button
              intent="gray-outline"
              className="rounded-full"
              leftIcon={<BiCopy />}
              onClick={() =>
                copyToClipboard(link, {
                  onSuccess: () => toast.success(t`Stream link copied`),
                  onError: () => toast.error(t`Could not copy the link`),
                })
              }
            >
              <Trans>Copy link</Trans>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function windowSize(source: SourceInfo): { width: number; height: number } {
  const video = source.MediaStreams?.find((s) => s.Type === 'Video');
  const ratio =
    video?.Width && video.Height ? video.Width / video.Height : 16 / 9;
  const area = 480 * 270;
  return {
    width: Math.round(Math.sqrt(area * ratio)),
    height: Math.round(Math.sqrt(area / ratio)),
  };
}

/** Sized from the video's height, as a cue is by default; Firefox reads a percentage against the page font. */
function cueCss(style: SubtitleStyle, brightness: number): string {
  const css = subtitleCss(style, brightness);
  return `video::cue {
    font-size: calc(${subtitleScale(style)} * 5vh);
    font-weight: ${css.fontWeight};
    color: ${css.color};
    background-color: ${css.backgroundColor};
    text-shadow: ${css.textShadow};
    ${css.fontFamily ? `font-family: ${css.fontFamily};` : ''}
  }`;
}

/** For a player that draws no subtitles, placed and sized as the page's own video draws cues. */
function SubtitleText({
  text,
  style,
  brightness,
  lift,
  framed,
}: {
  text: string;
  style: SubtitleStyle;
  brightness: number;
  lift: number;
  framed?: boolean;
}) {
  const { fontWeight, fontFamily, color, backgroundColor, textShadow } =
    subtitleCss(style, brightness);
  const raise = subtitleHeight(style, lift) - subtitleHeight(style);
  const unit = framed ? 'cqh' : 'vh';
  return (
    <div
      data-ui="player-subtitle"
      className={cn(
        'pointer-events-none inset-x-0 flex justify-center px-[5%] text-center transition-transform motion-reduce:transition-none',
        // Over the engine's canvas.
        framed ? 'absolute z-[2]' : 'fixed'
      )}
      style={{
        bottom: `${100 - subtitleLine(style)}%`,
        transform: `translateY(${-raise}${unit})`,
        transitionDuration: `${SUBTITLE_LIFT_MS}ms`,
        transitionTimingFunction: SUBTITLE_LIFT_EASE,
      }}
    >
      {/* Each line takes its own direction, as native cues do. */}
      <span
        className="whitespace-pre-line px-2 [unicode-bidi:plaintext]"
        style={{
          fontSize: `calc(${subtitleScale(style)} * 5${unit})`,
          fontWeight,
          fontFamily,
          color,
          backgroundColor,
          textShadow,
        }}
      >
        {text}
      </span>
    </div>
  );
}

/** What another device queues goes into the playlist this plays from: after this title, or at the end. */
function useQueue(item: BaseItemDto, playlist?: string) {
  const edits = usePlaylistEdits();
  const name = usePlaylistName(playlist) ?? '';
  if (!playlist) return undefined;
  return (itemIds: string[], soon: boolean) =>
    void edits.add(playlist, itemIds, soon ? item.Id! : undefined).then(
      (added) => added && toast.success(t`Added to ${name}`),
      () => toast.error(t`Could not add to ${name}`)
    );
}

export function useKeepAwake(player: PlayerController, own: boolean) {
  const awake = own && player.state.started && !player.state.paused;
  React.useEffect(() => {
    const { keepAwake } = currentHost();
    if (!awake || !keepAwake) return;
    keepAwake(true);
    return () => keepAwake(false);
  }, [awake]);
}

/**
 * The server's segments and the ones the file's chapters name: where both have
 * a kind, the chapters' when preferred, else the server's. Guesses from
 * chapter lengths fill the kinds neither has.
 */
function useShownSegments(
  item: BaseItemDto,
  segments: MediaSegmentDto[] | null | undefined,
  player: PlayerController
) {
  const { chapters } = player;
  const { durationMs } = player.state;
  const [preferChapters] = useSetting(settings.playback.chapterSkips);
  const episode = item.Type === 'Episode';
  return React.useMemo(() => {
    const named = chapterSegments(chapters ?? [], durationMs);
    const server = segments ?? [];
    const guessed = episode ? guessedSegments(chapters ?? [], durationMs) : [];
    const kinds = new Set<string>();
    return (
      preferChapters ? [named, server, guessed] : [server, named, guessed]
    ).flatMap((source) => {
      const added = source.filter((s) => !kinds.has(String(s.Type)));
      added.forEach((s) => kinds.add(String(s.Type)));
      return added;
    });
  }, [segments, chapters, durationMs, preferChapters, episode]);
}

/**
 * The host's player beneath the page, which stays transparent from the first
 * paint, or the page's own video. The page's cover hides the wait for the
 * first frame; a player in its own window keeps it behind the controls that
 * drive it.
 */
function Player({
  item,
  source,
  playSessionId,
  startMs,
  prefs,
  launched,
  local,
  youTube,
  engine,
  onCovered,
  playlist,
  mini,
  onQuality,
  onReload,
}: PlayerProps) {
  const { client, user } = useSession();
  const video = React.useRef<HTMLVideoElement>(null);
  const [hostPlayer] = React.useState(() => currentHost().player);
  const maxBitrate = useMaxBitrate();
  // A version the server converts plays its conversion; one the page's
  // engines can't read goes to it last.
  const [engines] = React.useState((): EngineFactory[] => {
    const page = () => videoEngine(video);
    if (local?.local || youTube || engine)
      return hostPlayer ? [hostPlayer] : pageEngines(video);
    const server = transcodeServer(client, user.Id!, item.Id!, maxBitrate);
    if (transcodes(source))
      return [transcodingEngine(hostPlayer ?? page(), server)];
    if (hostPlayer) return [hostPlayer];
    return [
      ...pageEngines(video),
      ...(source.SupportsTranscoding
        ? [transcodingEngine(page(), server)]
        : []),
    ];
  });
  usePlayingAnime(item);
  const close = React.useRef<() => void>(undefined);
  const ended = useEnded(item, mini, () => close.current?.());
  const { connect } = ended;
  const playlistItemId = usePartyBinding(item.Id!);
  // What the party plays opens paused, until the party starts it.
  const [startPaused] = React.useState(() => !!playlistItemId);
  const inParty = !!useParty();
  const playForParty = usePlayForParty();
  const queued = usePartyNeighbours(playlistItemId);
  const stopEnded = ended.stop;
  const leave = React.useCallback(
    (fromBack: boolean) => {
      if (playlistItemId) leavePartyPlayback();
      stopEnded(fromBack);
    },
    [playlistItemId, stopEnded]
  );
  const stop = React.useCallback(() => leave(false), [leave]);
  const minimise =
    canMinimise() && !launched
      ? () => minimisePlayback(to.item(item.Id!))
      : undefined;
  React.useEffect(() => {
    setLaunched(!!launched);
    return () => setLaunched(false);
  }, [launched]);
  const docked = !!usePlayback()?.docked;
  // A party's player stops, whatever the setting; a preview's goes back to it.
  const back = () => {
    if (docked && !playlistItemId && !launched) minimisePlayback(to.live());
    else if (minimise && !playlistItemId && playerBack() === 'minimise')
      minimise();
    else leave(true);
  };
  const openedAt = React.useMemo(() => Date.now(), [item.Id]);
  const onAir =
    item.Type === 'Program' && !!item.EndDate && openedAt < endOf(item);
  const onEnded = React.useCallback(() => {
    if (playlistItemId) {
      const state = party.state();
      const more = !!state && state.queue.length > state.playingIndex + 1;
      return party.request(
        more ? { type: 'NextItem', playlistItemId } : { type: 'Stop' }
      );
    }
    // A catch-up of a programme still on air ends where its channel is now.
    const channel = onAir && item.ChannelId;
    if (channel)
      return playOn({
        itemId: channel,
        sourceId: lastVersions.get(channel)?.id ?? '',
        startMs: 0,
      });
    ended.onEnded();
  }, [playlistItemId, ended, item, onAir]);
  const nextLiveVersion = useNextLiveVersion(item, source, playlist);
  const nextVersion = useNextVersion(item, source, playlist);
  const zap = useZap(item.Id!, item.Type === 'TvChannel');
  const [subtitleStyle] = useSetting(settings.subtitle.style);
  const localSubtitle = React.useCallback(
    (stream: MediaStream) => {
      const at = local?.subtitleStreams?.indexOf(stream.Index!) ?? -1;
      return at >= 0 ? (local?.local?.subtitles[at] ?? null) : null;
    },
    [local]
  );
  const [quality] = useSetting(settings.player.quality);
  const convertible =
    !!onQuality &&
    !!source.SupportsTranscoding &&
    mayConvert(user) &&
    !local?.local &&
    !youTube &&
    !engine &&
    !launched;
  // A download plays offline, and a YouTube video has none of these.
  const fromServer = React.useMemo(() => {
    if (local?.local || youTube) return {};
    const chapters = serverChapters(item);
    return {
      chapters: chapters.length ? chapters : undefined,
      pictures: trickplayFeed(client, item, source),
    };
  }, [local, youTube, client, item, source]);
  const laterSubtitles = useLaterSubtitles(item.Id!, source, !local?.local);
  const own = usePlayer(engines, {
    client,
    item,
    url: local?.local
      ? local.local.video
      : (youTube ?? engine?.url ?? directUrl(client, item.Id!, source)),
    headers: local?.local ? undefined : requiredHeaders(source),
    subtitleUrl: local ? localSubtitle : undefined,
    laterSubtitles,
    source,
    startMs,
    onEnded,
    // A catch-up still on air holds only what has aired.
    runtimeMs: onAir ? undefined : ticksToMs(item.RunTimeTicks),
    onClosed: stop,
    onAdvance: (next) => {
      countPlayedOn();
      playOn({
        itemId: next.itemId,
        sourceId: next.source.Id!,
        startMs: next.startMs,
        playlist: next.playlist,
      });
    },
    // A party plays one version for everyone.
    onLiveFailed: playlistItemId ? undefined : nextLiveVersion,
    onFailover: playlistItemId ? undefined : nextVersion,
    stream: engine?.stream,
    thumbnails: engine ? false : undefined,
    prefs,
    subtitleStyle,
    launched,
    startPaused,
    chapters: fromServer.chapters,
    pictures: fromServer.pictures,
  });
  const player = usePartyPlayer(own, playlistItemId);
  close.current = player.close;
  const position = useLatest(() => player.playhead.positionMs);
  React.useEffect(
    () => engine?.stream?.onCorrupt(() => onReload?.(position.current())),
    [engine, onReload, position]
  );
  const { started } = player.state;
  React.useEffect(() => {
    if (started) noteStarted(item.Id!);
  }, [started, item.Id]);
  const segments = useShownSegments(
    item,
    useSegments(item.Id!).data?.Items,
    player
  );
  const group = React.useMemo(
    () =>
      playlistItemId
        ? {
            queued,
            step: (direction: 'next' | 'previous') =>
              party.request({
                type: direction === 'next' ? 'NextItem' : 'PreviousItem',
                playlistItemId,
              }),
            play: (target: BaseItemDto, playlist?: string) =>
              void playForParty(target, null, 0, playlist),
          }
        : undefined,
    [playlistItemId, playForParty, queued]
  );
  const finish = useReporting(player, { item, source, playSessionId });
  const next = useUpNextPrompt({
    item,
    source,
    player,
    segments,
    onBack: () => leave(true),
    group,
    playlist,
    finish,
  });
  connect(next);
  const switchVersion = useSwitchVersion(item, source, player, next.playlist);
  const together = () =>
    openPartySheet(
      inParty
        ? {}
        : {
            play: {
              title: fullTitle(item),
              run: () => {
                own.setPaused(true);
                return playForParty(
                  item,
                  source,
                  own.playhead.positionMs,
                  next.playlist
                );
              },
            },
          }
    );
  const queue = useQueue(item, next.playlist);
  const controls = useRememberPicks(player, item, source);
  // Here rather than in a view, so it skips in picture-in-picture too.
  const skipping = useSegmentSkip({
    items: segments,
    player: controls,
    offeringNext: !!next.element,
  });
  const act = useNowPlaying(item, player, {
    onStop: stop,
    onNext: next.next ? next.playNext : undefined,
    onPrevious: next.previous ? next.playPrevious : undefined,
  });
  useRemotePlayer(controls, item, source, act, queue);
  useKeepAwake(player, !hostPlayer);
  const launchedName = launched?.name ?? '';
  const failure = player.state.error ?? '';
  const pip = useAppPip();
  const covered = !pip && (!player.state.started || !!launched);
  React.useLayoutEffect(() => onCovered(covered), [covered, onCovered]);
  return (
    <PlayerSurface
      video={hostPlayer ? undefined : video}
      player={player}
      controls={controls}
      item={item}
      source={source}
      mini={mini}
      needsPage={!!failure || next.asking || !!launched}
      skipping={skipping}
      onClose={stop}
    >
      {(shownControls) => (
        <>
          {launched && (
            <p
              data-ui="player-external"
              className="pointer-events-none fixed inset-x-0 top-1/4 text-center text-lg font-medium text-white/80"
            >
              <Trans>Playing in {launchedName}</Trans>
            </p>
          )}
          {player.state.error ? (
            <Failure
              itemId={item.Id!}
              item={item}
              source={source}
              message={t`Playback failed: ${failure}`}
              onVersions={switchVersion}
              retry={player.retry}
              zap={zap}
            />
          ) : (
            <>
              {!next.asking && (
                <PlayerControls
                  item={item}
                  player={shownControls}
                  skipping={skipping}
                  onBack={back}
                  onStop={
                    !docked && playerBack() === 'title' ? stop : undefined
                  }
                  onMinimise={minimise}
                  offeringNext={!!next.element}
                  onVersions={switchVersion}
                  onPrevious={next.previous ? next.playPrevious : undefined}
                  onNext={next.next ? next.playNext : undefined}
                  onEpisode={next.playEpisode}
                  loadingEpisode={next.loading}
                  steps={next.listed ? 'playlist' : undefined}
                  playlist={
                    next.playlist
                      ? { id: next.playlist, onPlay: next.playEntry }
                      : undefined
                  }
                  onParty={together}
                  release={source.aiostreams}
                  quality={
                    convertible
                      ? {
                          value: quality,
                          select: (bitrate) =>
                            onQuality(bitrate, player.playhead.positionMs),
                        }
                      : undefined
                  }
                  live={!!source.IsInfiniteStream}
                />
              )}
              {inParty && <PartyLayer />}
              {next.element}
            </>
          )}
        </>
      )}
    </PlayerSurface>
  );
}

interface PlayerSurfaceProps {
  /** The page's own video, where the host has no player of its own. */
  video?: React.RefObject<HTMLVideoElement | null>;
  player: PlayerController;
  /** What the small windows' controls drive. */
  controls: PlayerController;
  item: BaseItemDto;
  source: SourceInfo;
  mini: boolean;
  /** Something on the page that the small windows can't show. */
  needsPage: boolean;
  skipping?: SegmentSkip;
  onClose(): void;
  /** The full page's parts, given the controls whose picture-in-picture opens the player's window. */
  children(controls: PlayerController): React.ReactNode;
}

/** Where a player shows: the full page, the mini player, or a picture-in-picture window. */
export function PlayerSurface({
  video,
  player,
  controls,
  item,
  source,
  mini,
  needsPage,
  skipping,
  onClose,
  children,
}: PlayerSurfaceProps) {
  const [subtitleStyle] = useSetting(settings.subtitle.style);
  const [fit] = useSetting(settings.video.fit);
  const live = !!source.IsInfiniteStream;
  const brightness = source.MediaStreams?.some(
    (s) => s.Type === 'Video' && s.VideoRange === 'HDR'
  )
    ? subtitleStyle.hdrBrightness
    : 100;
  const pip = useAppPip();
  useFullWindowFor(needsPage);
  const [place, setPlace] = React.useState<MiniVideoPlace | null>(null);
  React.useEffect(() => {
    if (mini) leaveFullscreen();
  }, [mini]);

  const [pipWindow] = useSetting(settings.player.pictureInPicture);
  const windowed = !!video && canUseDocumentPip() && pipWindow === 'player';
  const pageWindow = useDocumentPip();
  const inWindow = windowed ? pageWindow : null;
  React.useEffect(() => {
    if (needsPage || !windowed) closeDocumentPip();
  }, [needsPage, windowed]);
  const [frameHost] = React.useState(() => {
    const host = document.createElement('div');
    host.className = 'contents';
    return host;
  });
  const slot = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    (inWindow?.document.body ?? slot.current)?.prepend(frameHost);
  }, [inWindow, frameHost]);
  React.useEffect(() => {
    const leave = onDocumentPipLeave(() => slot.current?.append(frameHost));
    return () => {
      leave();
      frameHost.remove();
    };
  }, [frameHost]);
  const followWindow = useLatest(controls.setPictureInPicture);
  React.useEffect(() => {
    followWindow.current?.(!!inWindow);
  }, [inWindow, followWindow]);
  const shownControls: PlayerController = windowed
    ? {
        ...controls,
        togglePictureInPicture: () =>
          inWindow
            ? closeDocumentPip()
            : void openDocumentPip(windowSize(source)),
        // The window's controls lift the subtitles instead.
        liftSubtitles: inWindow ? undefined : controls.liftSubtitles,
      }
    : controls;
  const elsewhere = !!inWindow || !!player.state.pictureInPicture;
  const { error } = player.state;

  if (pip)
    return (
      <div data-page="player" className="fixed inset-0">
        {currentHost().playerFeatures?.includes('pipControls') && (
          <PictureInPicture
            player={controls}
            skipping={skipping}
            live={live}
            onClose={onClose}
            onLeave={leaveAppPip}
            onDrag={() => currentHost().window?.drag()}
          />
        )}
      </div>
    );
  // The same element either way, as a new video would start the file again.
  return (
    <div data-page="player" className={mini ? 'contents' : 'fixed inset-0'}>
      {brightness < 100 && (
        <style>{`canvas[data-ui=subtitles] { filter: brightness(${brightness}%); }`}</style>
      )}
      {video && (
        <>
          <div ref={slot} className="contents" />
          {createPortal(
            <>
              <style>{cueCss(subtitleStyle, brightness)}</style>
              {/* The engine's canvas and the subtitle layers sit here with the video, and move with it. */}
              <div
                data-ui="video-frame"
                className={cn(
                  '[container-type:size]',
                  // Over the mini player's card, which comes after it.
                  mini && !inWindow
                    ? 'pointer-events-none fixed left-0 top-0 z-[41] h-full w-full overflow-hidden'
                    : 'absolute inset-0 isolate',
                  player.state.pictureInPicture && 'invisible'
                )}
                style={mini && place && !inWindow ? place : undefined}
              >
                <video
                  ref={video}
                  data-ui="video"
                  className={cn(
                    'h-full w-full bg-black transition-opacity duration-700 ease-out',
                    mini || inWindow ? 'object-contain' : OBJECT_FIT[fit],
                    !player.state.started && 'opacity-0'
                  )}
                  autoPlay
                  playsInline
                />
                <PageSubtitle
                  framed
                  text={player.subtitleText}
                  style={subtitleStyle}
                  brightness={brightness}
                  lift={mini ? undefined : player.subtitleLift}
                />
              </div>
            </>,
            frameHost
          )}
        </>
      )}
      {inWindow &&
        createPortal(
          <PictureInPicture
            player={controls}
            skipping={skipping}
            live={live}
            onClose={onClose}
            onLeave={closeDocumentPip}
          />,
          inWindow.document.body
        )}
      {mini && (
        <MiniPlayer
          item={item}
          player={player}
          error={error || undefined}
          onVideoPlace={video ? setPlace : undefined}
        />
      )}
      {!mini && (
        <>
          {!video && (
            <PageSubtitle
              text={player.subtitleText}
              style={subtitleStyle}
              brightness={brightness}
              lift={player.subtitleLift}
            />
          )}
          {player.stats && <PlayerStats rows={player.stats.rows} />}
          {elsewhere && (
            <p
              data-ui="player-elsewhere"
              className="pointer-events-none fixed inset-x-0 top-1/4 text-center text-lg font-medium text-white/80"
            >
              <Trans>Playing in picture-in-picture</Trans>
            </p>
          )}
          {children(shownControls)}
        </>
      )}
    </div>
  );
}

function PageSubtitle({
  text,
  lift,
  ...props
}: { text: Live<string | undefined>; lift?: Live<number> } & Omit<
  React.ComponentProps<typeof SubtitleText>,
  'text' | 'lift'
>) {
  const line = useLive(text);
  const shownLift = useLive(lift) ?? 0;
  return line ? <SubtitleText text={line} lift={shownLift} {...props} /> : null;
}

function PlayerStats({ rows }: { rows: Live<StatsRow[] | undefined> }) {
  const shown = useLive(rows);
  if (!shown?.length) return null;
  return (
    <dl
      data-ui="player-stats"
      className="pointer-events-none fixed start-[calc(1rem+env(safe-area-inset-left))] top-[calc(4.5rem+env(safe-area-inset-top))] grid max-w-[calc(100vw-2rem)] grid-cols-[auto_1fr] gap-x-3 rounded-lg bg-black/60 px-3 py-2 font-mono text-xs leading-relaxed text-white/90"
    >
      {shown.map(({ label, value }, i) => (
        <React.Fragment key={i}>
          <dt className="text-white/60">{label}</dt>
          <dd>{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
