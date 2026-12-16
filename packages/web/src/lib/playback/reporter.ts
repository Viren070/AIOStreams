import React from 'react';
import { ConnectionError, type JellyfinClient } from '@/lib/jellyfin/client';
import { useReachable } from '@/lib/jellyfin/connection';
import { TICKS_PER_MS } from '@/lib/format';
import { useRefreshWatchState } from '@/lib/jellyfin/watch-state';
import { useSession } from '@/lib/jellyfin/session';
import { storage } from '@/lib/storage';
import { restorePoint } from './restore';

const PROGRESS_EVERY_MS = 10_000;
const PENDING_KEY = 'aiostreams-web-pending-progress';

/** A stop the server never heard, as from a download played offline. */
interface PendingStop {
  base: string;
  userId?: string;
  itemId: string;
  positionTicks: number;
  runtimeTicks?: number;
  at: number;
}

const pendingStops = () => storage.get<PendingStop[]>(PENDING_KEY) ?? [];

/**
 * Reports a playback the way a Jellyfin client does, so it shows as playing,
 * resumes later and reaches the trackers.
 */
export class PlaybackReporter {
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private finished = false;

  constructor(
    private readonly client: JellyfinClient,
    private readonly info: {
      itemId: string;
      mediaSourceId: string;
      playSessionId?: string | null;
      userId?: string;
      live?: boolean;
      /** Set while the server's conversion plays; the server closes it with the session. */
      transcode?: { liveStreamId?: string };
    },
    private readonly position: () => {
      ms: number;
      paused: boolean;
      durationMs?: number;
      /** Stream indexes in the version's list, where the player's tracks map to one. */
      audio?: number;
      subtitle?: number;
    }
  ) {}

  private body(extra: Record<string, unknown> = {}) {
    const { ms, paused, durationMs = 0, audio, subtitle } = this.position();
    const measured =
      !this.info.live && Number.isFinite(durationMs) && durationMs > 0;
    const positionMs = this.finished && measured ? durationMs : ms;
    return {
      ItemId: this.info.itemId,
      MediaSourceId: this.info.mediaSourceId,
      PlaySessionId: this.info.playSessionId ?? undefined,
      PositionTicks: Math.round(positionMs) * TICKS_PER_MS,
      RunTimeTicks: measured
        ? Math.round(durationMs) * TICKS_PER_MS
        : undefined,
      IsPaused: paused,
      AudioStreamIndex: audio,
      SubtitleStreamIndex: subtitle,
      CanSeek: true,
      PlayMethod: this.info.transcode ? 'Transcode' : 'DirectPlay',
      LiveStreamId: this.info.transcode?.liveStreamId,
      ...extra,
    };
  }

  /** Where the file stands, for putting it back after Android ends the app for memory. */
  private note(): void {
    // Live has no point to put back, and an older file's isn't this one.
    if (this.info.live) return restorePoint.clear();
    const { ms, paused, audio, subtitle } = this.position();
    restorePoint.note({
      base: this.client.base,
      userId: this.info.userId,
      itemId: this.info.itemId,
      sourceId: this.info.mediaSourceId,
      positionMs: ms,
      paused,
      audio,
      subtitle,
    });
  }

  start(): void {
    this.note();
    void this.client.post('/Sessions/Playing', this.body()).catch(() => {});
    this.timer = setInterval(
      () => this.progress('TimeUpdate'),
      PROGRESS_EVERY_MS
    );
  }

  progress(
    event:
      | 'TimeUpdate'
      | 'Pause'
      | 'Unpause'
      | 'AudioTrackChange'
      | 'SubtitleTrackChange'
  ): void {
    if (this.stopped) return;
    this.note();
    void this.client
      .post('/Sessions/Playing/Progress', this.body({ EventName: event }))
      .catch(() => {});
  }

  /** Reports the end as the position from now on. */
  finish(): void {
    this.finished = true;
  }

  stop(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    // Closed as usual: nothing to put back.
    restorePoint.clear();
    // keepalive lets the report leave while the page is closing.
    return this.client
      .request('POST', '/Sessions/Playing/Stopped', {
        body: this.body(),
        keepalive: true,
      })
      .then(
        () => {},
        (error: unknown) => {
          // Sent later it would save a position, which a live stream has none of.
          if (!(error instanceof ConnectionError) || this.info.live) return;
          const { PositionTicks, RunTimeTicks } = this.body();
          storage.set(PENDING_KEY, [
            ...pendingStops(),
            {
              base: this.client.base,
              userId: this.info.userId,
              itemId: this.info.itemId,
              positionTicks: PositionTicks,
              runtimeTicks: RunTimeTicks,
              at: Date.now(),
            },
          ]);
        }
      );
  }
}

/**
 * Sends this user's stops that never reached the server once it answers,
 * dated when they happened so a later play elsewhere still wins.
 */
export function usePendingStops(): void {
  const { client, user } = useSession();
  const reachable = useReachable();
  const refresh = useRefreshWatchState();
  const latest = React.useRef(refresh);
  latest.current = refresh;
  React.useEffect(() => {
    if (!reachable) return;
    const mine = (p: PendingStop) =>
      p.base === client.base && (!p.userId || p.userId === user.Id);
    const waiting = pendingStops().filter(mine);
    if (!waiting.length) return;
    void (async () => {
      const sent = new Set<PendingStop>();
      for (const stop of waiting) {
        try {
          await client.post(
            `/UserItems/${stop.itemId}/UserData`,
            {
              PlaybackPositionTicks: stop.positionTicks,
              RunTimeTicks: stop.runtimeTicks,
              LastPlayedDate: new Date(stop.at).toISOString(),
            },
            { userId: user.Id }
          );
          sent.add(stop);
        } catch (error) {
          if (error instanceof ConnectionError) break;
          // The server refused it for good, such as an item it no longer has.
          sent.add(stop);
        }
      }
      if (!sent.size) return;
      const done = (p: PendingStop) =>
        [...sent].some((s) => s.itemId === p.itemId && s.at === p.at);
      storage.set(
        PENDING_KEY,
        pendingStops().filter((p) => !done(p))
      );
      latest.current();
    })();
  }, [reachable, client, user.Id]);
}
