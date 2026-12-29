import assert from 'node:assert/strict';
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
