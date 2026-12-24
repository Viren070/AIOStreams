import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createAeroResumeTarget,
  findAeroLaunchItem,
  projectAeroItems,
  rememberAeroSnapshot,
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
