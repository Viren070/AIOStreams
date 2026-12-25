import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, mock, test } from 'node:test';
// First, or the modules below load in an order their import cycles don't allow.
import '../index.js';
import { initialiseConfig } from '../config/index.js';
import { closeDb, getDb, initDb } from '../db/db.js';
import { raw, sql } from '../db/sql.js';
import { WatchSessionRepository } from '../db/repositories/watch-sessions.js';
import {
  WatchStateRepository,
  type WatchStateRow,
} from '../db/repositories/watch-state.js';
import { watchIdentityFor } from './canonical.js';
import { flushWatchState, getWatchStateProvider } from './index.js';
import {
  checkInWatchSession,
  closeWatchSession,
  openWatchSession,
  pausedSince,
  sweepIdleWatchSessions,
  type SessionContext,
} from './sessions.js';
import type { ContentRef } from './types.js';

const MIN = 60_000;
const DURATION = 25 * MIN;
const scope = { uuid: 'test-user', profile: '' };
const ref: ContentRef = {
  kind: 'episode',
  type: 'series',
  baseId: 'tt0000001',
  season: 1,
  episode: 1,
  videoId: 'tt0000001:1:1',
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

/** One client, reporting the way the Jellyfin routes record it. */
function player(sessionKey: string) {
  const ctx: SessionContext = { scope, sessionKey };
  const provider = getWatchStateProvider();
  let row: WatchStateRow | null = null;
  return {
    /** What the last stop returned, which the report to addons is made from. */
    stopRow: () => row,
    async start(minutes: number) {
      await tick();
      const positionMs = minutes * MIN;
      const identity = await watchIdentityFor(ref);
      await provider.record(scope, {
        type: 'start',
        identity,
        positionMs,
        durationMs: DURATION,
      });
      await openWatchSession(ctx, ref, { positionMs, durationMs: DURATION });
    },
    async report(minutes: number, paused = false) {
      await tick();
      const at = Date.now();
      const positionMs = minutes * MIN;
      const identity = await watchIdentityFor(ref);
      const { idle } = await checkInWatchSession(ctx, { positionMs, paused });
      if (!idle)
        await provider.record(scope, {
          type: 'progress',
          identity,
          positionMs,
          at,
        });
      await flushWatchState();
    },
    async stop(minutes: number) {
      await tick();
      const positionMs = minutes * MIN;
      const identity = await watchIdentityFor(ref);
      const at = await pausedSince(ctx, identity.itemKey, positionMs);
      row = await provider.record(scope, {
        type: 'stop',
        identity,
        at,
        positionMs,
        durationMs: DURATION,
      });
      await closeWatchSession(ctx);
      return at;
    },
  };
}

async function stored() {
  const { itemKey } = await watchIdentityFor(ref);
  const row = (await getWatchStateProvider().getMany(scope, [itemKey])).get(
    itemKey
  );
  assert.ok(row);
  return row;
}

describe('a player left paused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aiostreams-'));
  before(async () => {
    await initDb(`sqlite://${join(dir, 'test.sqlite')}`);
    await initialiseConfig();
    await getDb().exec(raw('PRAGMA foreign_keys = OFF'));
  });
  after(async () => {
    await closeDb();
    rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await getDb().exec(sql`DELETE FROM watch_state`);
    await getDb().exec(sql`DELETE FROM watch_sessions`);
  });

  test('does not undo progress from another device', async () => {
    const a = player('a');
    const b = player('b');
    await a.start(0);
    await a.report(8, true);
    await b.start(8);
    await b.report(20);
    await b.stop(20);

    await a.report(8, true);
    assert.equal((await stored()).positionMs, 20 * MIN);
    await a.stop(8);
    assert.equal((await stored()).positionMs, 20 * MIN);
    // Some clients report one stop twice.
    await a.stop(8);
    assert.equal((await stored()).positionMs, 20 * MIN);
  });

  test('does not undo progress saved while its stop is handled', async () => {
    const a = player('a');
    const b = player('b');
    await a.start(0);
    await a.report(8, true);
    await b.start(8);

    const read = WatchStateRepository.get.bind(WatchStateRepository);
    const get = mock.method(
      WatchStateRepository,
      'get',
      async (...args: Parameters<typeof read>) => {
        const row = await read(...args);
        get.mock.restore();
        await b.stop(20);
        return row;
      }
    );
    // Dated before B's start, so only a read without that start lets it through.
    await getDb().exec(sql`UPDATE watch_state SET last_played_at = NULL`);
    await a.stop(8);
    assert.equal((await stored()).positionMs, 20 * MIN);
    assert.equal(a.stopRow()?.durationMs, DURATION);
  });

  test('does not drop newer progress that is not saved yet', async () => {
    const a = player('a');
    const b = player('b');
    await a.start(0);
    await a.report(8, true);
    await b.start(8);
    await tick();
    await getWatchStateProvider().record(scope, {
      type: 'progress',
      identity: await watchIdentityFor(ref),
      positionMs: 20 * MIN,
    });
    await getDb().exec(sql`UPDATE watch_state SET last_played_at = NULL`);

    await a.stop(8);
    await flushWatchState();
    assert.equal((await stored()).positionMs, 20 * MIN);
  });

  test('stays idle when it comes back after its session was closed', async () => {
    const a = player('a');
    const b = player('b');
    await a.start(0);
    await a.report(8, true);
    await closeWatchSession({ scope, sessionKey: 'a' });
    await b.start(8);
    await b.stop(20);

    await a.report(8, true);
    assert.equal((await stored()).positionMs, 20 * MIN);
    await a.report(9);
    assert.equal((await stored()).positionMs, 9 * MIN);
  });

  test('keeps the time of the pause', async () => {
    const a = player('a');
    await a.start(0);
    await a.report(8, true);
    const paused = (await stored()).lastPlayedAt;
    await a.report(8, true);
    assert.equal((await stored()).lastPlayedAt, paused);

    const session = await WatchSessionRepository.get(scope, 'a');
    assert.ok(session?.activeAt && session.lastCheckinAt > session.activeAt);
    assert.equal(await a.stop(8), session.activeAt);
    assert.equal((await stored()).positionMs, 8 * MIN);
  });

  test('counts again once it plays on or seeks', async () => {
    const a = player('a');
    const b = player('b');
    await a.start(0);
    await a.report(8, true);
    await b.start(8);
    await b.stop(20);

    await a.report(9, true);
    assert.equal((await stored()).positionMs, 9 * MIN);
    await a.report(10);
    assert.equal(await a.stop(10), undefined);
    assert.equal((await stored()).positionMs, 10 * MIN);
  });

  test('does not take the runtime of the item before', async () => {
    const ctx: SessionContext = { scope, sessionKey: 'a' };
    await openWatchSession(ctx, ref, { positionMs: 0, durationMs: DURATION });
    const same = await openWatchSession(ctx, ref, { positionMs: MIN });
    assert.equal(same?.durationMs, DURATION);
    const next = { ...ref, episode: 2, videoId: 'tt0000001:1:2' };
    const other = await openWatchSession(ctx, next, { positionMs: 0 });
    assert.equal(other?.durationMs, 0);
  });

  test('marks the item played when paused past the threshold', async () => {
    const a = player('a');
    await a.start(0);
    await a.report(24, true);
    await a.stop(24);
    assert.equal((await stored()).played, true);
  });

  test('does not undo newer progress when the sweep closes it', async () => {
    const a = player('a');
    const b = player('b');
    await a.start(0);
    await a.report(8);
    await b.start(8);
    await b.stop(20);
    await getDb().exec(
      sql`UPDATE watch_sessions
             SET last_checkin_at = last_checkin_at - ${60 * MIN},
                 active_at = active_at - ${60 * MIN}
           WHERE session_key = 'a'`
    );

    await sweepIdleWatchSessions();
    assert.ok((await WatchSessionRepository.get(scope, 'a'))?.endedAt);
    assert.equal((await stored()).positionMs, 20 * MIN);
  });
});
