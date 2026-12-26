import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  items,
  jellyfinClient,
  resolvePlexSource,
} from './export-plex-movie.mjs';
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

function playlistPlex(entries, calls, { suppress = false } = {}) {
  let next = 900;
  return async (path, _query = {}, method = 'GET') => {
    calls.push(`${method} ${path}`);
    if (path === '/identity') return { machineIdentifier: 'm' };
    if (path === '/playlists')
      return {
        Metadata: [{ ratingKey: '3', title: 'List [AIOStreams p]' }],
        totalSize: 1,
      };
    if (path === '/playlists/3/items' && method === 'GET')
      return { Metadata: [...entries], totalSize: entries.length };
    if (path === '/playlists/3/items' && method === 'PUT') {
      if (!suppress) entries.push({ ratingKey: '5', playlistItemID: next++ });
      return undefined;
    }
    const removed = path.match(/^\/playlists\/3\/items\/(\d+)$/);
    if (removed && method === 'DELETE') {
      const at = entries.findIndex(
        (e) => String(e.playlistItemID) === removed[1]
      );
      if (at >= 0) entries.splice(at, 1);
      return undefined;
    }
    if (path.includes('/all'))
      return {
        Metadata: [
          { ratingKey: '5', Media: [{ Part: [{ file: '/x/one.mkv' }] }] },
        ],
        totalSize: 1,
      };
    return undefined;
  };
}

const playlist = new Map([
  ['p', { Id: 'p', Name: 'List', Type: 'Playlist', members: ['m1'] }],
]);
const playlistExports = new Map([['m1', { path: '/x/one.mkv', section: '1' }]]);

test('a playlist is never emptied while its entries are replaced', async () => {
  const calls = [];
  await syncGroups(
    playlistPlex([{ ratingKey: '77', playlistItemID: 700 }], calls),
    playlist,
    playlistExports
  );
  const mutations = calls.filter((call) => !call.startsWith('GET'));
  assert.deepEqual(mutations, [
    'PUT /playlists/3/items',
    'DELETE /playlists/3/items/700',
  ]);
});

test('a run that stopped after adding only removes the old entries', async () => {
  const calls = [];
  await syncGroups(
    playlistPlex(
      [
        { ratingKey: '77', playlistItemID: 700 },
        { ratingKey: '5', playlistItemID: 701 },
      ],
      calls
    ),
    playlist,
    playlistExports
  );
  assert.deepEqual(
    calls.filter((call) => !call.startsWith('GET')),
    ['DELETE /playlists/3/items/700']
  );
});

test('a run authorised by a replaced link neither refreshes nor writes to Plex', async () => {
  const calls = [];
  const failures = await syncPlexLibrary(
    {
      plexUrl: 'http://127.0.0.1:1/',
      catalogIds: ['c'],
      movies: { directory: '/x', section: '1' },
    },
    library(() => ({ Items: [], TotalRecordCount: 0 })),
    undefined,
    silent,
    async () => ({ path: '/x', created: false }),
    async () => {
      calls.push('checked');
      return false;
    },
    async (run) => {
      calls.push('refreshed');
      await run();
    }
  );
  assert.deepEqual(calls, ['checked']);
  assert.equal(failures, 0);
});

test('a JSON body turns a Jellyfin call into a POST, and no body keeps it a GET', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({
      method: options.method,
      body: options.body,
      type: options.headers['Content-Type'],
    });
    return Response.json({ ok: true });
  };
  try {
    const client = jellyfinClient('http://127.0.0.1:1/', 'token');
    await client(
      'Items/a/PlaybackInfo',
      { IsPlayback: 'true' },
      { body: { EnableRequiredHttpHeaders: true } }
    );
    await client('Items');
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(calls, [
    {
      method: 'POST',
      body: '{"EnableRequiredHttpHeaders":true}',
      type: 'application/json',
    },
    { method: 'GET', body: undefined, type: undefined },
  ]);
});

test('sources that need request headers are requested and their headers kept', async () => {
  let options;
  const client = async (_path, _query, given) => {
    options = given;
    return {
      MediaSources: [
        {
          Id: 's',
          Type: 'Default',
          SupportsDirectPlay: true,
          Container: 'mkv',
          Path: 'https://cdn.example/a.mkv',
          RequiredHttpHeaders: { Referer: 'https://example' },
        },
      ],
    };
  };
  const source = await resolvePlexSource(client, { Id: 'i' });
  assert.deepEqual(options.body, { EnableRequiredHttpHeaders: true });
  assert.deepEqual(source.headers, { Referer: 'https://example' });
});

test('a playlist keeps its entries when Plex does not add the new ones', async () => {
  const calls = [];
  const entries = [{ ratingKey: '77', playlistItemID: 700 }];
  await assert.rejects(
    syncGroups(
      playlistPlex(entries, calls, { suppress: true }),
      playlist,
      playlistExports
    ),
    /old entries were kept/
  );
  assert.equal(calls.filter((call) => call.startsWith('DELETE')).length, 0);
  assert.equal(entries.length, 1);
});

test("a configured section with nothing exported loses a group's stale members", async () => {
  const calls = [];
  const plex = async (path, _query = {}, method = 'GET') => {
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
    if (path === '/library/sections/1/collections')
      return { Metadata: [], totalSize: 0 };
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
    new Map([['m1', { path: '/x/one.mkv', section: '1' }]]),
    ['1', '2']
  );
  assert.ok(calls.includes('DELETE /library/collections/9/items/77'));
});

test('a Plex listing follows short pages until the total or an empty page', async () => {
  const starts = [];
  const plex = async (path, _query, _method, pagination) => {
    if (path === '/identity') return { machineIdentifier: 'm' };
    if (path !== '/playlists') return { Metadata: [], totalSize: 0 };
    const start = Number(pagination['X-Plex-Container-Start']);
    starts.push(start);
    // The server returns 50 entries per request although 100 were asked for.
    const Metadata = Array.from(
      { length: Math.min(50, 120 - start) },
      (_, i) => ({
        ratingKey: String(start + i),
        title: `Other ${start + i}`,
      })
    );
    return { Metadata, totalSize: 120 };
  };
  await syncGroups(plex, new Map(), new Map());
  assert.deepEqual(starts, [0, 50, 100]);
});

test('a catalogue listing without a total follows short pages to an empty page', async () => {
  const starts = [];
  const client = async (_path, { StartIndex }) => {
    starts.push(StartIndex);
    return {
      Items:
        StartIndex < 50
          ? Array.from({ length: 25 }, (_, i) => ({ Id: `${StartIndex + i}` }))
          : [],
    };
  };
  const seen = [];
  for await (const item of items(client, 'Items')) seen.push(item.Id);
  assert.equal(seen.length, 50);
  assert.deepEqual(starts, [0, 25, 50]);
});

test('a member that was never exported does not hold its group back', async () => {
  const created = [];
  const plex = async (path, query = {}, method = 'GET') => {
    if (method === 'POST') created.push({ path, query });
    if (path === '/identity') return { machineIdentifier: 'm' };
    if (path === '/playlists') return { Metadata: [], totalSize: 0 };
    if (path === '/library/sections/1/collections')
      return { Metadata: [], totalSize: 0 };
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
      ['g', { Id: 'g', Name: 'Group', Type: 'BoxSet', members: ['m1', 'hls'] }],
    ]),
    new Map([['m1', { path: '/x/one.mkv', section: '1' }]])
  );
  assert.equal(created.length, 1);
  assert.equal(created[0].path, '/library/collections');
  // Only the exported member is in the collection.
  assert.ok(created[0].query.uri.endsWith('/library/metadata/5'));
});
