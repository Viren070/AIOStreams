import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  emptyPlayableList,
  findNextPlaylistSource,
  followingPlaylistItems,
  MAX_LOOKAHEAD,
} from '../src/lib/playback/playlist-advance.ts';

const items = (...ids: string[]) => ids.map((Id) => ({ Id }));
const opts = { transient: (error: unknown) => error instanceof TypeError };
const signal = () => new AbortController().signal;

test('A finishes, B has no playable versions, C plays without marking B watched', async () => {
  const list = items('A', 'B', 'C');
  const calls: string[] = [];
  const result = await findNextPlaylistSource(
    followingPlaylistItems(list, 0, true, false, 'A', () => true),
    async (item) => {
      calls.push(item.Id);
      return item.Id === 'B'
        ? { kind: 'empty' }
        : { kind: 'play', value: 'generated-C' };
    },
    signal(),
    { ...opts, currentId: 'A' }
  );
  assert.deepEqual(result, {
    kind: 'play',
    item: list[2],
    value: 'generated-C',
    skipped: 1,
  });
  assert.deepEqual(calls, ['B', 'C']);
  assert.deepEqual(list, items('A', 'B', 'C'));
});

test('repeat wraps once, respects order, ignores virtual items and duplicate/current IDs', () => {
  const list = items('B', 'C', 'A', 'a', 'D', 'B', 'V');
  const eligible = (item: { Id: string }) => item.Id !== 'V';
  assert.deepEqual(
    followingPlaylistItems(list, 2, true, true, 'A', eligible).map((x) => x.Id),
    ['D', 'B', 'C']
  );
  assert.deepEqual(
    followingPlaylistItems(list, 2, true, false, 'A', eligible).map(
      (x) => x.Id
    ),
    ['D', 'B']
  );
  assert.deepEqual(
    followingPlaylistItems(
      items('B', 'C', 'D'),
      1,
      false,
      true,
      'A',
      eligible
    ).map((x) => x.Id),
    ['C', 'D', 'B']
  );
  assert.deepEqual(
    followingPlaylistItems(items('B', 'C'), -1, false, true, 'A', eligible),
    []
  );
});

test('all unavailable is bounded, never retries the same item or wraps indefinitely', async () => {
  const calls: string[] = [];
  const list = items(
    'A',
    'A',
    ...Array.from({ length: 20 }, (_, i) => 'B' + i)
  );
  const result = await findNextPlaylistSource(
    list,
    async (item) => {
      calls.push(item.Id);
      return { kind: 'empty' };
    },
    signal(),
    { ...opts, currentId: 'A' }
  );
  assert.equal(result.kind, 'exhausted');
  assert.equal(result.skipped, MAX_LOOKAHEAD);
  assert.equal(calls.length, MAX_LOOKAHEAD);
  assert.equal(new Set(calls).size, MAX_LOOKAHEAD);
  assert(!calls.includes('A'));
});

test('manual version preference is preserved rather than skipping an available title', async () => {
  const calls: string[] = [];
  const result = await findNextPlaylistSource(
    items('B', 'C'),
    async (item) => {
      calls.push(item.Id);
      return { kind: 'choose' };
    },
    signal(),
    opts
  );
  assert.deepEqual(result, { kind: 'choose', item: { Id: 'B' }, skipped: 0 });
  assert.deepEqual(calls, ['B']);
});

test('a transient lookup retries once and then can play the same title', async () => {
  let calls = 0;
  const result = await findNextPlaylistSource(
    items('B', 'C'),
    async (item) => {
      if (++calls === 1) throw new TypeError('temporary');
      return { kind: 'play', value: item.Id };
    },
    signal(),
    opts
  );
  assert.equal(calls, 2);
  assert.deepEqual(result, {
    kind: 'play',
    item: { Id: 'B' },
    value: 'B',
    skipped: 0,
  });
});

test('a repeated transport failure, rate limit or authentication error stops the scan', async () => {
  for (const error of [
    new TypeError('offline'),
    new Error('401'),
    new Error('429'),
  ]) {
    const calls: string[] = [];
    const result = await findNextPlaylistSource(
      items('B', 'C'),
      async (item) => {
        calls.push(item.Id);
        throw error;
      },
      signal(),
      opts
    );
    assert.equal(result.kind, 'blocked');
    assert.deepEqual(calls, error instanceof TypeError ? ['B', 'B'] : ['B']);
  }
});

test('explicit empty classification accepts stock placeholders, not unknown or auth errors', () => {
  assert(
    emptyPlayableList({ MediaSources: [], ErrorCode: 'NoCompatibleStream' })
  );
  assert(
    emptyPlayableList({
      MediaSources: [{ Type: 'Placeholder' }],
      ErrorCode: 'NoCompatibleStream',
    })
  );
  assert(emptyPlayableList({ MediaSources: [] }));
  assert(!emptyPlayableList({}));
  assert(!emptyPlayableList({ MediaSources: [], ErrorCode: 'NotAllowed' }));
  assert(
    !emptyPlayableList({
      MediaSources: [{ Type: 'Placeholder', aiostreams: { type: 'error' } }],
    })
  );
  assert(!emptyPlayableList({ MediaSources: [{ Type: 'Default' }] }));
});

test('cancellation drops even an abort-ignoring late result and starts no further lookups', async () => {
  const controller = new AbortController();
  let started!: () => void, finish!: () => void;
  const first = new Promise<void>((r) => (started = r));
  const late = new Promise<void>((r) => (finish = r));
  const calls: string[] = [];
  const pending = findNextPlaylistSource(
    items('B', 'C'),
    async (item, child) => {
      calls.push(item.Id);
      started();
      await late;
      assert(child.aborted);
      return { kind: 'play', value: item.Id };
    },
    controller.signal,
    opts
  );
  await first;
  controller.abort();
  assert.equal((await pending).kind, 'cancelled');
  finish();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, ['B']);
});

test('timeout aborts requests, retries once, and stops without scanning others', async () => {
  const calls: string[] = [];
  const children: AbortSignal[] = [];
  const result = await findNextPlaylistSource(
    items('B', 'C'),
    async (item, child) => {
      calls.push(item.Id);
      children.push(child);
      return new Promise<never>(() => {});
    },
    signal(),
    { ...opts, lookupTimeoutMs: 10, totalTimeoutMs: 1000 }
  );
  assert.equal(result.kind, 'blocked');
  assert.deepEqual(calls, ['B', 'B']);
  assert(children.every((s) => s.aborted));
});

test('generated loopback PlaybackInfo responses: empty placeholder then playable', async () => {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.url ?? '');
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify(
        req.url === '/B'
          ? {
              MediaSources: [{ Type: 'Placeholder' }],
              ErrorCode: 'NoCompatibleStream',
            }
          : { MediaSources: [{ Id: 'fixture-C', Type: 'Default' }] }
      )
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert(address && typeof address !== 'string');
    const result = await findNextPlaylistSource(
      items('B', 'C'),
      async (item, child) => {
        const response = await fetch(
          'http://127.0.0.1:' + address.port + '/' + item.Id,
          { signal: child }
        );
        const info = await response.json();
        return emptyPlayableList(info)
          ? { kind: 'empty' }
          : { kind: 'play', value: info.MediaSources[0].Id };
      },
      signal(),
      opts
    );
    assert.deepEqual(result, {
      kind: 'play',
      item: { Id: 'C' },
      value: 'fixture-C',
      skipped: 1,
    });
    assert.deepEqual(requests, ['/B', '/C']);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test('a removed current item whose saved index is past a shortened queue can still wrap', () => {
  assert.deepEqual(
    followingPlaylistItems(
      items('B', 'C'),
      4,
      false,
      true,
      'A',
      () => true
    ).map((x) => x.Id),
    ['B', 'C']
  );
  assert.deepEqual(
    followingPlaylistItems(items('B', 'C'), 4, false, false, 'A', () => true),
    []
  );
});

test('turning Repeat off during an empty lookup invalidates the wrapped scan', async () => {
  const initial = items('B', 'X');
  let following = initial;
  const calls: string[] = [];
  const result = await findNextPlaylistSource(
    initial,
    async (item) => {
      calls.push(item.Id);
      following = items('B');
      return { kind: 'empty' };
    },
    signal(),
    { ...opts, latestCandidates: () => following }
  );
  assert.equal(result.kind, 'blocked');
  assert.deepEqual(calls, ['B']);
});

test('a pending playable result cannot navigate into a reordered or removed playlist item', async () => {
  for (const replacement of [items('C', 'B'), items('C')]) {
    const initial = items('B', 'C');
    let following = initial;
    const calls: string[] = [];
    const result = await findNextPlaylistSource(
      initial,
      async (item) => {
        calls.push(item.Id);
        following = replacement;
        return { kind: 'play', value: item.Id };
      },
      signal(),
      { ...opts, latestCandidates: () => following }
    );
    assert.equal(result.kind, 'blocked');
    assert.deepEqual(calls, ['B']);
  }
});

test('a stale transient failure does not retry the old playlist order', async () => {
  const initial = items('B', 'C');
  let following = initial;
  const calls: string[] = [];
  const result = await findNextPlaylistSource(
    initial,
    async (item) => {
      calls.push(item.Id);
      following = items('C');
      throw new TypeError('temporary');
    },
    signal(),
    { ...opts, latestCandidates: () => following }
  );
  assert.equal(result.kind, 'blocked');
  assert.deepEqual(calls, ['B']);
});

test('refreshing identical ordered IDs does not interrupt skipping B for C', async () => {
  const initial = items('B', 'C');
  const calls: string[] = [];
  const result = await findNextPlaylistSource(
    initial,
    async (item) => {
      calls.push(item.Id);
      return item.Id === 'B'
        ? { kind: 'empty' }
        : { kind: 'play', value: item.Id };
    },
    signal(),
    { ...opts, latestCandidates: () => items('B', 'C') }
  );
  assert.deepEqual(result, {
    kind: 'play',
    item: initial[1],
    value: 'C',
    skipped: 1,
  });
  assert.deepEqual(calls, ['B', 'C']);
});
