import { createHash } from 'node:crypto';
import { config as appConfig } from '../config/index.js';
import { createLogger } from '../logging/logger.js';
import {
  WatchSessionRepository,
  type PlayingTracks,
  type WatchSessionRow,
} from '../db/repositories/watch-sessions.js';
import { PlaybackHandoffRepository } from '../db/repositories/playback-handoff.js';
import { dispatchPlayback } from './handoff/dispatch.js';
import type { ResolvedPlaybackSink } from './handoff/resolve.js';
import type { PlaybackEventKind } from './handoff/capability.js';
import { getWatchStateProvider } from './index.js';
import { playedThrough } from './local-provider.js';
import { scopeOf, type ContentRef, type WatchScope } from './types.js';
import { watchIdentityFor } from './canonical.js';

const logger = createLogger('watch-sessions');

const SWEEP_BATCH = 200;
/** Long enough to absorb a stop that arrives after the sweep closed the row. */
const CLOSED_RETENTION_MS = 6 * 3600_000;

/** Hashed because both parts come from request headers. */
export function sessionKeyFor(client: {
  name?: string;
  deviceId?: string;
}): string {
  return createHash('sha1')
    .update(`${client.name ?? ''}|${client.deviceId ?? ''}`)
    .digest('hex')
    .slice(0, 24);
}

export interface SessionContext {
  scope: WatchScope;
  sessionKey: string;
  /** The signed-in profile, empty for the owner. */
  user?: string;
  client?: {
    name?: string;
    device?: string;
    deviceId?: string;
    version?: string;
  };
  playSessionId?: string;
}

export async function openWatchSession(
  ctx: SessionContext,
  ref: ContentRef,
  opts: {
    positionMs?: number;
    durationMs?: number;
    paused?: boolean;
    live?: boolean;
  } & PlayingTracks = {}
): Promise<WatchSessionRow | null> {
  const identity = await watchIdentityFor(ref);
  return WatchSessionRepository.open(ctx.scope, ctx.sessionKey, {
    mediaSourceId: opts.mediaSourceId,
    audioStreamIndex: opts.audioStreamIndex,
    subtitleStreamIndex: opts.subtitleStreamIndex,
    userProfile: ctx.user ?? null,
    itemKey: identity.itemKey,
    kind: identity.kind,
    mediaType: identity.mediaType,
    baseId: identity.baseId,
    season: identity.season,
    episode: identity.episode,
    videoId: identity.videoId,
    playSessionId: ctx.playSessionId ?? null,
    deviceId: ctx.client?.deviceId ?? null,
    client: ctx.client?.name ?? null,
    deviceName: ctx.client?.device ?? null,
    appVersion: ctx.client?.version ?? null,
    positionMs: opts.positionMs ?? 0,
    durationMs: opts.durationMs ?? 0,
    paused: opts.paused ?? false,
    live: opts.live ?? false,
  });
}

/**
 * The returned transition is set only on a pause edge, not on every tick.
 * `idle` is a tick that only says the player is still open: paused before, and
 * paused at the same position now.
 */
export async function checkInWatchSession(
  ctx: SessionContext,
  patch: {
    positionMs?: number;
    durationMs?: number;
    paused?: boolean;
  } & PlayingTracks
): Promise<{
  transition: 'pause' | 'start' | null;
  idle: boolean;
  row: WatchSessionRow | null;
}> {
  const existing = await WatchSessionRepository.get(ctx.scope, ctx.sessionKey);
  const at = Date.now();
  await WatchSessionRepository.checkIn(ctx.scope, ctx.sessionKey, at, patch);

  if (!existing || patch.paused == null) {
    return { transition: null, idle: false, row: existing };
  }
  // Also once its session was closed: a player can come back from sleep.
  const idle =
    existing.paused && patch.paused && isAt(existing, patch.positionMs);
  if (existing.endedAt != null || existing.paused === patch.paused)
    return { transition: null, idle, row: existing };
  return {
    transition: patch.paused ? 'pause' : 'start',
    idle: false,
    row: existing,
  };
}

function isAt(row: WatchSessionRow, positionMs: number | undefined): boolean {
  return positionMs == null || Math.round(positionMs) === row.positionMs;
}

/**
 * When a player closed without playing on was paused, so its stop does not
 * outrank what was watched elsewhere since. Reads a closed session too: some
 * clients report one stop twice.
 */
export async function pausedSince(
  ctx: SessionContext,
  itemKey: string,
  positionMs: number | undefined
): Promise<number | undefined> {
  const row = await WatchSessionRepository.get(ctx.scope, ctx.sessionKey);
  if (!row?.paused || row.itemKey !== itemKey || !isAt(row, positionMs)) return;
  return row.activeAt ?? undefined;
}

export async function closeWatchSession(
  ctx: SessionContext
): Promise<WatchSessionRow | null> {
  return WatchSessionRepository.close(ctx.scope, ctx.sessionKey, Date.now());
}

/** Rebuilds the routing a stop needs from the sink row, with no config in hand. */
function sinkFromRow(row: {
  addonInstanceId: string;
  addonName: string | null;
  baseUrl: string;
  query: string;
  events: string[];
  types: string[];
  idPrefixes: string[] | null;
  pullUrl: string | null;
}): ResolvedPlaybackSink {
  return {
    instanceId: row.addonInstanceId,
    name: row.addonName ?? row.addonInstanceId,
    baseUrl: row.baseUrl,
    query: row.query,
    events: row.events as PlaybackEventKind[],
    pullable: !!row.pullUrl,
    types: row.types,
    idPrefixes: row.idPrefixes ?? undefined,
  };
}

/**
 * Closes playbacks nothing has reported on for a while, at the last position the
 * client sent. A client that dies never sends a stop, so without this the title
 * never leaves Continue Watching and never scrobbles. Pausing is safe: clients
 * keep reporting progress while paused.
 */
export async function sweepIdleWatchSessions(): Promise<{
  closed: number;
  reported: number;
}> {
  const idleMs = appConfig.watchState.sessionIdleTimeout * 1000;
  const rows = await WatchSessionRepository.listIdle(
    Date.now() - idleMs,
    SWEEP_BATCH
  );
  let closed = 0;
  let reported = 0;

  for (const session of rows) {
    const at = Date.now();
    // Playback ended with the last report, not when the sweep noticed.
    const stoppedAt = session.activeAt ?? session.lastCheckinAt;
    const scope = scopeOf(session);
    try {
      // It may have come back while the sessions before it were handled.
      const now = await WatchSessionRepository.get(scope, session.sessionKey);
      if (now?.lastCheckinAt !== session.lastCheckinAt) continue;
      if (session.live) {
        // A channel's stop keeps no history, so neither does its going quiet.
        await WatchSessionRepository.close(scope, session.sessionKey, at);
        closed++;
        continue;
      }
      const ref: ContentRef = {
        kind: session.kind,
        type: session.mediaType,
        baseId: session.baseId,
        season: session.season,
        episode: session.episode,
        videoId: session.videoId,
      };
      const row = await getWatchStateProvider().record(scope, {
        type: 'stop',
        identity: await watchIdentityFor(ref),
        positionMs: session.positionMs,
        durationMs: session.durationMs || undefined,
        at: stoppedAt,
      });
      await WatchSessionRepository.close(scope, session.sessionKey, at);
      closed++;

      if (!appConfig.watchState.reportEnabled) continue;
      const sinks = await PlaybackHandoffRepository.listSinks(scope);
      if (!sinks.length) continue;
      await dispatchPlayback(scope, sinks.map(sinkFromRow), {
        kind: 'stop',
        type: session.mediaType,
        videoId: session.videoId || session.baseId,
        baseId: session.baseId,
        itemKey: session.itemKey,
        season: session.season,
        episode: session.episode,
        at: stoppedAt,
        positionMs: session.positionMs,
        durationMs: session.durationMs || undefined,
        played: playedThrough(
          session.positionMs,
          session.durationMs || row?.durationMs
        ),
        sessionStartedAt: session.startedAt,
      });
      reported++;
    } catch (error) {
      logger.warn(
        {
          uuid: session.uuid,
          profile: session.profile,
          itemKey: session.itemKey,
          err: error instanceof Error ? error.message : String(error),
        },
        'failed to close an idle playback'
      );
    }
  }

  await WatchSessionRepository.pruneClosed(Date.now() - CLOSED_RETENTION_MS);

  if (closed)
    logger.info(
      { closed, reported },
      'closed playbacks that stopped reporting'
    );
  return { closed, reported };
}
