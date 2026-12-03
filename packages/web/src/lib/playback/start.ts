import React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { usePlaybackInfoOptions } from '@/lib/jellyfin/playback-info';
import { currentHost } from '@/lib/hosts';
import type { JellyfinClient } from '@/lib/jellyfin/client';
import type { SourceInfo } from '@/lib/jellyfin/types';
import { settings } from '@/lib/settings';
import {
  engineSource,
  waitingText,
  type EngineStream,
  type FileChoice,
  type StreamStats,
} from '@/lib/streams';
import { appLog } from '@/lib/hosts/shell/bridge';
import { nextVersions, noteFailed } from './failover';
import { playableSources } from './sources';
import { directUrl, requiredHeaders } from './stream';

/** How long versions have to start before none is played. */
const MAX_WAIT_MS = 90_000;

/** A version ready to play: where the player reads it, and the engine serving it. */
export interface Opened {
  source: SourceInfo;
  url: string;
  stream?: EngineStream;
}

interface Attempt {
  index: number;
  source: SourceInfo;
  ready: Promise<string>;
  stream?: EngineStream;
  done: boolean;
}

export const streamsFromEngine = (source: SourceInfo) => {
  const streams = currentHost().streams;
  return (
    (!!source.aiostreams?.torrent && !!streams?.torrent) ||
    (!!source.aiostreams?.usenet && !!streams?.usenet)
  );
};

/** Opens the torrent or usenet release of a version the app's engine streams. */
export function openFromEngine(
  client: JellyfinClient,
  itemId: string,
  source: SourceInfo
): EngineStream | null {
  const from = engineSource(source);
  const streams = currentHost().streams;
  if (!from || !streams) return null;
  return streams.open(from, {
    bitrate: source.Bitrate ? Math.round(source.Bitrate / 8) : undefined,
    choose: (files) => chooseFile(client, itemId, source, files),
  });
}

async function chooseFile(
  client: JellyfinClient,
  itemId: string,
  source: SourceInfo,
  files: FileChoice[]
): Promise<string> {
  const answer = await client
    .post<{ Index: number | null }>(`/Items/${itemId}/ChooseFile`, {
      MediaSourceId: source.Id,
      Files: files.map((f) => ({ Name: f.name, Size: f.size })),
    })
    .catch(() => null);
  const index = answer?.Index;
  const chosen =
    (index != null ? files[index] : undefined) ??
    files.reduce((a, b) => (b.size > a.size ? b : a));
  return chosen.selector;
}

function attempt(
  client: JellyfinClient,
  itemId: string,
  source: SourceInfo,
  index: number
): Attempt {
  const stream = openFromEngine(client, itemId, source);
  const ready = stream
    ? stream.ready
    : served(directUrl(client, itemId, source), source);
  return { index, source, ready, stream: stream ?? undefined, done: false };
}

/** A link's address once it serves the version's file. */
async function served(url: string, source: SourceInfo): Promise<string> {
  const streams = currentHost().streams;
  if (!streams) return url;
  const probed = await streams.probe(url, requiredHeaders(source));
  if (probed.error) throw new Error(probed.error);
  if (!probed.status || probed.status >= 400)
    throw new Error(`the link answered ${probed.status}`);
  // An addon's error clip is a few MB beside the file it stands in for.
  if (probed.size && source.Size && probed.size < source.Size / 4)
    throw new Error('the link served something other than the file');
  return url;
}
/**
 * Starts `first`, then the versions after it as the failover settings say, and
 * settles on the earliest that gets ready, an earlier one given a grace period
 * over a later one already ready. The rest are closed.
 */
function race(
  client: JellyfinClient,
  itemId: string,
  first: SourceInfo,
  rest: () => Promise<SourceInfo[]>,
  onStats: (stats: StreamStats | null) => void,
  /** Slots the player already takes up with a version of its own. */
  taken = 0
): { done: Promise<Opened | null>; cancel(): void } {
  const on = settings.failover.enabled.read();
  const candidates = [first];
  let listing: Promise<void> | undefined;
  const more = () =>
    (listing ??= rest().then(
      (list) => void candidates.push(...list),
      () => undefined
    ));
  const parallel = on ? settings.failover.parallel.read() - taken : 1;
  const staggerMs = settings.failover.stagger.read() * 1000;
  const graceMs = settings.failover.grace.read() * 1000;
  const attempts: Attempt[] = [];
  let best: Opened | null = null;
  let bestAt = Infinity;
  let settled = false;
  let finish: (opened: Opened | null) => void = () => undefined;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (run: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };
  let unlisten = () => {};
  // The loading screen follows the earliest version still starting.
  const follow = () => {
    unlisten();
    const lead = attempts.find((a) => !a.done && a.stream);
    unlisten = lead?.stream?.stats(onStats) ?? (() => {});
    if (!lead) onStats(null);
  };
  const pending = () => attempts.filter((a) => !a.done).length;
  const decide = () => {
    if (settled || !best) return;
    if (!attempts.some((a) => !a.done && a.index < bestAt)) finish(best);
  };
  const launch = () => {
    if (settled) return;
    if (attempts.length < candidates.length) return launchNext();
    if (!on) return giveUp();
    void more().then(() => {
      if (settled || best || pending() >= parallel) return;
      if (attempts.length < candidates.length) launchNext();
      else giveUp();
    });
  };
  const giveUp = () => {
    if (!settled && !best && !pending()) finish(null);
  };
  const launchNext = () => {
    const next = attempt(
      client,
      itemId,
      candidates[attempts.length],
      attempts.length
    );
    attempts.push(next);
    follow();
    next.ready.then(
      (url) => {
        next.done = true;
        if (settled) return next.stream?.close();
        if (next.index < bestAt) {
          best = { source: next.source, url, stream: next.stream };
          bestAt = next.index;
        }
        decide();
        if (!settled) later(() => finish(best), graceMs);
      },
      (e: Error) => {
        next.done = true;
        if (settled) return;
        appLog('info', `start: version ${next.index + 1} failed: ${e.message}`);
        noteFailed(itemId, next.source);
        next.stream?.close();
        follow();
        decide();
        if (!settled && !best && pending() < parallel) launch();
      }
    );
    if (on && pending() < parallel)
      later(() => {
        if (!best && pending() < parallel) launch();
      }, staggerMs);
  };
  const done = new Promise<Opened | null>((resolve) => {
    finish = (opened) => {
      if (settled) return;
      settled = true;
      timers.forEach(clearTimeout);
      unlisten();
      for (const a of attempts)
        if (a.stream && a.stream !== opened?.stream) a.stream.close();
      if (opened && opened.source !== first)
        appLog(
          'info',
          `start: playing version ${candidates.indexOf(opened.source) + 1} instead`
        );
      resolve(opened);
    };
    later(() => finish(best), MAX_WAIT_MS);
    launch();
  });
  return { done, cancel: () => finish(null) };
}

/**
 * Starts a version the app's engine streams, failing over to the versions after
 * it; `status` is what the first one still starting waits for.
 */
export function useEngineStart(
  client: JellyfinClient,
  itemId: string,
  source: SourceInfo | undefined,
  enabled: boolean
): { opened: Opened | null; status?: string; failed: boolean } {
  const queryClient = useQueryClient();
  const infoOptions = usePlaybackInfoOptions();
  const [state, setState] = React.useState<{
    for?: string;
    opened: Opened | null;
    failed: boolean;
  }>({ opened: null, failed: false });
  const [stats, setStats] = React.useState<StreamStats | null>(null);
  const latest = React.useRef({ source, infoOptions });
  latest.current = { source, infoOptions };
  const id = enabled ? source?.Id : undefined;
  React.useEffect(() => {
    const { source, infoOptions } = latest.current;
    if (!id || !source) return;
    const rest = () =>
      queryClient
        .fetchQuery(infoOptions(itemId))
        .then((info) => nextVersions(itemId, playableSources(info), source));
    const run = race(client, itemId, source, rest, setStats);
    void run.done.then((opened) =>
      setState({ for: id, opened, failed: !opened })
    );
    return run.cancel;
  }, [client, queryClient, itemId, id]);
  const current = state.for === id ? state : { opened: null, failed: false };
  return { ...current, status: waitingText(stats) };
}

/**
 * While the player is still opening a version from a link, starts the versions after it
 * as the failover settings say, and gives the first of them to get ready once the one
 * playing has had its grace too.
 */
export function useStandby(
  client: JellyfinClient,
  itemId: string,
  source: SourceInfo | undefined,
  opening: boolean
): Opened | null {
  const queryClient = useQueryClient();
  const infoOptions = usePlaybackInfoOptions();
  const [won, setWon] = React.useState<Opened | null>(null);
  const latest = React.useRef({ source, infoOptions });
  latest.current = { source, infoOptions };
  const id =
    opening && !!currentHost().streams && settings.failover.enabled.read()
      ? source?.Id
      : undefined;
  React.useEffect(() => {
    const { source, infoOptions } = latest.current;
    if (!id || !source || settings.failover.parallel.read() < 2) return;
    let over = false;
    let run: ReturnType<typeof race> | undefined;
    let ready: Opened | null = null;
    let timer = setTimeout(() => {
      void queryClient
        .fetchQuery(infoOptions(itemId))
        .then((info) => {
          const [first, ...rest] = nextVersions(
            itemId,
            playableSources(info),
            source
          );
          if (!first || over) return null;
          run = race(
            client,
            itemId,
            first,
            async () => rest,
            () => {},
            1
          );
          return run.done;
        })
        .then((opened) => {
          if (!opened) return;
          ready = opened;
          if (over) return void opened.stream?.close();
          timer = setTimeout(() => {
            ready = null;
            setWon(opened);
          }, settings.failover.grace.read() * 1000);
        })
        .catch(() => undefined);
    }, settings.failover.stagger.read() * 1000);
    return () => {
      over = true;
      clearTimeout(timer);
      run?.cancel();
      ready?.stream?.close();
    };
  }, [client, queryClient, itemId, id]);
  return won && won.source.Id !== source?.Id ? won : null;
}
