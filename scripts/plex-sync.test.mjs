import assert from 'node:assert/strict';
import { test } from 'node:test';
import { items } from './export-plex-movie.mjs';
import { syncGroups } from './sync-plex-groups.mjs';
import { syncPlexLibrary } from './sync-plex-library.mjs';

const silent = { log() {}, error() {} };

test('listings continue past pages the server caps below the limit', async () => {
  const starts = [];
  const client = async (_path, { StartIndex }) => {
    starts.push(StartIndex);
    const Items = StartIndex === 0 ? [{ Id: 'a' }, { Id: 'b' }] : [{ Id: 'c' }];
    return { Items, TotalRecordCount: 3 };
  };
  const seen = [];
  for await (const item of items(client, 'Items')) seen.push(item.Id);
  assert.deepEqual(seen, ['a', 'b', 'c']);
  assert.deepEqual(starts, [0, 2]);
});

test('an empty page ends a listing that reports no total', async () => {
  const client = async () => ({ Items: [] });
  const seen = [];
  for await (const item of items(client, 'Items')) seen.push(item.Id);
  assert.deepEqual(seen, []);
});

function library(handlers) {
  return async (path, query = {}) => handlers(path, query);
}

test('an episode reached through its series and directly is saved once', async () => {
  const episode = { Id: 'e1', Type: 'Episode', SeriesId: 's1' };
  const client = library((path) => {
    if (path === 'Items' && !path.includes('s1'))
      return {
        Items: [{ Id: 's1', Type: 'Series' }, episode],
        TotalRecordCount: 2,
      };
    if (path.startsWith('Shows/'))
      return { Items: [episode], TotalRecordCount: 1 };
    return { Id: 's1', Name: 'Show' };
  });
  const saved = [];
  const failures = await syncPlexLibrary(
    {
      plexUrl: 'http://127.0.0.1:1/',
      catalogIds: ['c'],
      shows: { directory: '/x', section: '1' },
    },
    client,
    undefined,
    silent,
    async (_client, item) => {
      saved.push(item.Id);
      return { path: `/x/${item.Id}`, created: false };
    },
    () => false
  );
  assert.deepEqual(saved, ['e1']);
  assert.equal(failures, 0);
});

test('a failed traversal marks the catalogue incomplete, an unplayable item does not', async () => {
  const flags = [];
  const run = (client, writeItem) =>
    syncPlexLibrary(
      {
        plexUrl: 'http://127.0.0.1:1/',
        catalogIds: ['c'],
        movies: { directory: '/x', section: '1' },
        shows: { directory: '/x', section: '1' },
      },
      client,
      undefined,
      silent,
      writeItem,
      (catalogFailed) => {
        flags.push(catalogFailed);
        return false;
      }
    );
  // The series listing fails: traversal error.
  await run(
    library((path) => {
      if (path.startsWith('Shows/')) throw new Error('boom');
      return { Items: [{ Id: 's1', Type: 'Series' }], TotalRecordCount: 1 };
    }),
    async () => ({ path: '/x', created: false })
  );
  // The movie has no playable source: omitted on purpose.
  await run(
    library(() => ({
      Items: [{ Id: 'm1', Type: 'Movie' }],
      TotalRecordCount: 1,
    })),
    async () => {
      throw new Error('No compatible direct-play source was found.');
    }
  );
  assert.deepEqual(flags, [true, false]);
});

test('a collection loses its members in a section the group no longer reaches', async () => {
  const calls = [];
  const plex = async (path, query = {}, method = 'GET') => {
    calls.push(`${method} ${path}`);
    if (path === '/identity') return { machineIdentifier: 'm' };
    if (path === '/playlists') return { Metadata: [], totalSize: 0 };
    if (path === '/library/sections/2/collections')
      return {
        Metadata: [{ ratingKey: '9', title: 'Group [AIOStreams g]' }],
        totalSize: 1,
      };
    if (path === '/library/collections/9/items' && method === 'GET')
      return { Metadata: [{ ratingKey: '77' }], totalSize: 1 };
    if (path.includes('/all'))
      return {
        Metadata: [
          { ratingKey: '5', Media: [{ Part: [{ file: '/x/one.mkv' }] }] },
        ],
        totalSize: 1,
      };
    return undefined;
  };
  await syncGroups(
    plex,
    new Map([
      ['g', { Id: 'g', Name: 'Group', Type: 'BoxSet', members: ['m1'] }],
    ]),
    new Map([
      ['m1', { path: '/x/one.mkv', section: '1' }],
      ['other', { path: '/y/two.mkv', section: '2' }],
    ])
  );
  assert.ok(calls.includes('DELETE /library/collections/9/items/77'));
});
