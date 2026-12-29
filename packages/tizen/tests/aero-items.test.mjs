import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import {
  createAeroResumeTarget,
  createAeroRequestGate,
  findAeroLaunchItem,
  projectAeroItems,
  rememberAeroSnapshot,
  withAeroDeadline,
  AERO_READ_BUDGET_MS,
  AERO_REQUEST_TIMEOUT_MS,
} from '../../web/src/lib/jellyfin/aero-items.ts';

function movie(id, extra = {}) {
  return {
    Id: id,
    Name: 'Synthetic title',
    Type: 'Movie',
    RunTimeTicks: 1e9,
    UserData: { PlaybackPositionTicks: 2e8, LastPlayedDate: '2026-01-01T10:00:00Z' },
    ProviderIds: { Imdb: 'tt1234567' },
    ...extra,
  };
}

test('projects at most three valid resume records without private fields', () => {
  const records = projectAeroItems([
    movie('invalid/path'),
    movie('completed', { UserData: { Played: true, PlaybackPositionTicks: 1e8 } }),
    movie('a', { Path: '/private', AccessToken: 'secret' }),
    movie('a'),
    movie('b'),
    movie('c'),
    movie('d'),
  ]);
  assert.deepEqual(records.map((record) => record.id), ['a', 'b', 'c']);
  assert.equal(records[0].playback, 20);
  assert.equal(records[0].duration, 100);
  assert.equal(records[0].imdb, 'tt1234567');
  assert.equal(JSON.stringify(records).includes('secret'), false);
  assert.equal(JSON.stringify(records).includes('/private'), false);
});

test('allows an in-flight previous lease only for items still in the latest list', () => {
  const before = rememberAeroSnapshot([], 'a', [movie('same'), movie('removed')], 100);
  const after = rememberAeroSnapshot(before, 'b', [movie('same')], 200);
  assert.equal(findAeroLaunchItem(after, 'a', 'same', 201)?.Id, 'same');
  assert.equal(findAeroLaunchItem(after, 'a', 'removed', 201), undefined);
  assert.equal(findAeroLaunchItem(after, 'a', 'same', 30101), undefined);
});

test('resume requires the matching mounted client and user', () => {
  const target = createAeroResumeTarget();
  const client = {};
  const calls = [];
  const stop = target.register(client, 'A', (item) => calls.push(item.Id));
  assert.equal(target.resume(client, 'B', movie('a')), false);
  assert.equal(target.resume({}, 'A', movie('a')), false);
  assert.equal(target.resume(client, 'A', movie('a')), true);
  stop();
  assert.equal(target.resume(client, 'A', movie('b')), false);
  assert.deepEqual(calls, ['a']);
});


test('reads cannot invalidate an independent in-flight resume request', () => {
  const gate = createAeroRequestGate();
  gate.start();
  const open = gate.begin('open');
  const read = gate.begin('read');
  const next = gate.begin('read');
  assert.equal(open.valid(), true);
  assert.equal(read.valid(), false);
  assert.equal(next.valid(), true);
  assert.equal(gate.begin('open').valid(), true);
  assert.equal(open.valid(), false);
});

test('failed profile switches can restore only the original session', () => {
  const gate = createAeroRequestGate();
  gate.start();
  const read = gate.begin('read');
  const restore = gate.stop();
  assert.equal(read.valid(), false);
  assert.equal(gate.begin('open').valid(), false);
  restore();
  assert.equal(gate.begin('read').valid(), true);
  assert.equal(read.valid(), false);
  const staleRestore = gate.stop();
  gate.start();
  gate.stop();
  staleRestore();
  assert.equal(gate.begin('read').valid(), false);
});


test('producer deadline leaves delivery margin within the 10s launcher window', () => {
  assert.equal(AERO_READ_BUDGET_MS, 8000);
  assert.equal(AERO_REQUEST_TIMEOUT_MS, 2000);
  assert.ok(AERO_READ_BUDGET_MS < 10000);
});

test('feed requests reject even if the transport ignores cancellation', async () => {
  let signal;
  await assert.rejects(withAeroDeadline((value) => {
    signal = value;
    return new Promise(() => {});
  }, 10), /deadline exceeded/);
  assert.equal(signal.aborted, true);
  let called = false;
  await assert.rejects(withAeroDeadline(() => {
    called = true;
    return Promise.resolve('too late');
  }, 0), /deadline exceeded/);
  assert.equal(called, false);
  assert.equal(await withAeroDeadline(async () => 'ok', 100), 'ok');
});

// Exercise the real read handler with its React/bridge dependencies replaced,
// not a second implementation of the request sequence. No wall-clock delays.
const sharingUrl = new URL('../../web/src/lib/jellyfin/aero-sharing.tsx', import.meta.url);
const itemsUrl = new URL('../../web/src/lib/jellyfin/aero-items.ts', import.meta.url);
const sharingModules = {
  react: 'export default {useRef: (current) => ({current}), useCallback: (f) => f, useLayoutEffect: (f) => {globalThis.__aeroCleanup = f();}}',
  '@/lib/format': 'export const ticksToMs = (v) => v / 10000;',
  '@/features/versions/version-picker': 'export const useVersionPicker = () => ({});',
  './session.js': 'export const useSession = () => ({});',
};
const sharingHooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === sharingUrl.href) {
      if (specifier === './aero-items.js') return { url: itemsUrl.href, shortCircuit: true };
      if (Object.hasOwn(sharingModules, specifier)) {
        return { url: 'data:text/javascript,' + encodeURIComponent(sharingModules[specifier]), shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    // This module has TypeScript but no JSX. Strip only its types from the real file.
    if (url === sharingUrl.href) return {
      format: 'module', source: stripTypeScriptTypes(readFileSync(sharingUrl, 'utf8')), shortCircuit: true,
    };
    return next(url, context);
  },
});
const { useAeroSharing } = await import(sharingUrl.href);
sharingHooks.deregister();

function clock(t) {
  let now = 0;
  let id = 0;
  const timers = new Map();
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (fn, delay = 0, ...args) => {
    const token = ++id;
    timers.set(token, { at: now + Math.max(0, Math.trunc(delay)), fn: () => fn(...args) });
    return token;
  });
  t.mock.method(globalThis, 'clearTimeout', (token) => timers.delete(token));
  // Flush promise continuations before advancing to the next scheduled event.
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  return {
    get now() { return now; },
    async advance(ms) {
      const end = now + ms;
      await flush();
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].fn();
        await flush();
      }
      now = end;
      await flush();
    },
  };
}

function feedScenario(t, { pin = false, finalHangs = false } = {}) {
  const time = clock(t);
  const calls = [];
  const replies = [];
  let receive, artworkSignal;
  let eligibility = 0;
  const nonce = 'a'.repeat(32);
  const episode = movie('episode', { Type: 'Episode', SeriesId: 'series', SeriesName: 'Synthetic series' });
  const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 1900));
  const client = { get(path, query, signal) {
    calls.push({ path, at: time.now });
    if (path === '/AIOStreams/Users') {
      eligibility++;
      if (eligibility === 2 && finalHangs) return new Promise(() => {});
      return delay([{ user: { Id: 'user' }, needs: eligibility === 2 && pin ? 'pin' : null }]);
    }
    if (path === '/UserItems/Resume') return delay({ Items: [episode] });
    if (path === '/Items') {
      artworkSignal = signal;
      return new Promise(() => {}); // Deliberately ignores abort.
    }
    throw new Error('Unexpected request: ' + path);
  }};
  globalThis.window = { aiostreamsApp: {
    platform: 'tizen', aeroSharing: true,
    subscribe(fn) { receive = fn; return () => { receive = undefined; }; },
    send(message) { if (message.type === 'aero-result') replies.push({ at: time.now, ...message }); },
  }};
  const hook = useAeroSharing(client, 'user');
  t.after(() => {
    hook.stop();
    globalThis.__aeroCleanup?.();
    delete globalThis.window;
    delete globalThis.__aeroCleanup;
  });
  receive({ type: 'aero-read', nonce });
  return { time, calls, replies, hook, nonce, get artworkSignal() { return artworkSignal; } };
}

test('slow complete read returns eligible records within the producer deadline', async (t) => {
  const feed = feedScenario(t);
  await feed.time.advance(7699);
  assert.deepEqual(feed.replies, []);
  assert.equal(feed.artworkSignal.aborted, true);
  assert.deepEqual(feed.calls.map(({ path, at }) => [path, at]), [
    ['/AIOStreams/Users', 0], ['/UserItems/Resume', 1900], ['/Items', 3800], ['/AIOStreams/Users', 5800],
  ]);
  await feed.time.advance(1);
  assert.equal(feed.replies.length, 1);
  assert.equal(feed.replies[0].nonce, feed.nonce);
  assert.deepEqual(feed.replies[0].records.map((item) => item.id), ['episode']);
  assert.ok(feed.replies[0].at <= AERO_READ_BUDGET_MS);
});

test('new PIN blocks a slow read after unresponsive artwork', async (t) => {
  const feed = feedScenario(t, { pin: true });
  await feed.time.advance(8000);
  assert.equal(feed.replies.length, 1);
  assert.deepEqual(feed.replies[0].records, []);
  assert.ok(feed.replies[0].at <= AERO_READ_BUDGET_MS);
});

test('revoked session cannot publish its in-flight feed', async (t) => {
  const feed = feedScenario(t);
  await feed.time.advance(6000); // Last eligibility request is already in flight.
  assert.equal(feed.calls.length, 4);
  feed.hook.stop();
  await feed.time.advance(5000);
  assert.deepEqual(feed.replies, []);
});

test('unresponsive final eligibility check never releases records', async (t) => {
  const feed = feedScenario(t, { finalHangs: true });
  await feed.time.advance(8000);
  assert.equal(feed.replies.length, 1);
  assert.deepEqual(feed.replies[0].records, []);
  assert.ok(feed.replies[0].at <= AERO_READ_BUDGET_MS);
});
