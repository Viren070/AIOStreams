import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JellyfinClient, Query } from '../src/lib/jellyfin/client.ts';
import {
  fetchAdjacentEpisodes,
  fetchAllEpisodes,
} from '../src/lib/jellyfin/episode-pages.ts';
import type {
  BaseItemDto,
  BaseItemDtoQueryResult,
} from '../src/lib/jellyfin/types.ts';

const seriesId = 'series-id';
const path = `/Shows/${seriesId}/Episodes`;

function episodes(count: number): BaseItemDto[] {
  return Array.from({ length: count }, (_, i) => ({
    Id: `episode-${i + 1}`,
    IndexNumber: i + 1,
  }));
}

function mockClient(
  respond: (query: Query, signal?: AbortSignal) => BaseItemDtoQueryResult,
  maxCalls: number
) {
  const calls: { query: Query; signal?: AbortSignal }[] = [];
  const client: Pick<JellyfinClient, 'get'> = {
    async get<T>(requestPath: string, query?: Query, signal?: AbortSignal) {
      assert.equal(requestPath, path);
      assert.ok(query);
      if (query.AdjacentTo == null) {
        assert.equal(query.Limit, 1000);
      } else {
        assert.equal(query.Limit, undefined);
        assert.equal(query.StartIndex, undefined);
      }
      assert.equal(query.EnableTotalRecordCount, true);
      assert.ok(calls.length < maxCalls, 'unexpected extra page request');
      calls.push({ query: { ...query }, signal });
      return respond(query, signal) as T;
    },
  };
  return {
    client,
    calls,
    offsets: () => calls.map(({ query }) => query.StartIndex),
  };
}

function countedPages(items: BaseItemDto[], pageSize = 1000) {
  return mockClient(
    ({ StartIndex }) => ({
      Items: items.slice(Number(StartIndex), Number(StartIndex) + pageSize),
      TotalRecordCount: items.length,
    }),
    Math.max(1, Math.ceil(items.length / pageSize))
  );
}

for (const count of [0, 37, 1000, 1001, 2345]) {
  test(`fetches all ${count} episodes without reordering them`, async () => {
    const items = episodes(count);
    const { client, offsets } = countedPages(items);

    const result = await fetchAllEpisodes(client, seriesId, {});

    assert.deepEqual(result.Items, items);
    assert.equal(result.TotalRecordCount, count);
    assert.equal(result.StartIndex, 0);
    assert.deepEqual(
      offsets(),
      Array.from(
        { length: Math.max(1, Math.ceil(count / 1000)) },
        (_, i) => i * 1000
      )
    );
  });
}

test('advances by the number returned when the server returns shorter pages', async () => {
  const items = episodes(1450);
  const { client, offsets } = countedPages(items, 600);

  const result = await fetchAllEpisodes(client, seriesId, {});

  assert.deepEqual(result.Items, items);
  assert.equal(result.TotalRecordCount, items.length);
  assert.deepEqual(offsets(), [0, 600, 1200]);
});

test('preserves filters and passes the same abort signal to every page', async () => {
  const items = episodes(1001).reverse();
  const { client, calls } = countedPages(items);
  const query: Query = Object.freeze({
    userId: 'user-id',
    SeasonId: 'season-id',
    Fields: ['Overview', 'MediaSources'],
    SortBy: 'IndexNumber',
    SortOrder: 'Descending',
    Limit: 12,
    StartIndex: 5,
    EnableTotalRecordCount: false,
  });
  const { signal } = new AbortController();

  const result = await fetchAllEpisodes(client, seriesId, query, signal);

  assert.deepEqual(result.Items, items);
  assert.deepEqual(
    calls,
    [0, 1000].map((StartIndex) => ({
      query: {
        ...query,
        Limit: 1000,
        StartIndex,
        EnableTotalRecordCount: true,
      },
      signal,
    }))
  );
});

test('stops on an empty page even if the server reports more episodes', async () => {
  const items = episodes(1000);
  const { client, offsets } = mockClient(
    ({ StartIndex }) => ({
      Items: StartIndex === 0 ? items : [],
      TotalRecordCount: 2000,
    }),
    2
  );

  const result = await fetchAllEpisodes(client, seriesId, {});

  assert.deepEqual(result.Items, items);
  assert.deepEqual(offsets(), [0, 1000]);
});

for (const TotalRecordCount of [undefined, 0, -1]) {
  test(`continues until an empty page with total count ${TotalRecordCount}`, async () => {
    const items = episodes(1250);
    const { client, offsets } = mockClient(
      ({ StartIndex }) => ({
        Items: items.slice(Number(StartIndex), Number(StartIndex) + 600),
        TotalRecordCount,
      }),
      4
    );

    const result = await fetchAllEpisodes(client, seriesId, {});

    assert.deepEqual(result.Items, items);
    assert.equal(result.TotalRecordCount, items.length);
    assert.deepEqual(offsets(), [0, 600, 1200, 1250]);
  });
}

for (const TotalRecordCount of [undefined, 2000]) {
  test(`stops on a repeated page with total count ${TotalRecordCount}`, async () => {
    const items = episodes(1000);
    const { client, offsets } = mockClient(
      () => ({ Items: items.map((item) => ({ ...item })), TotalRecordCount }),
      2
    );

    const result = await fetchAllEpisodes(client, seriesId, {});

    assert.deepEqual(result.Items, items);
    assert.deepEqual(offsets(), [0, 1000]);
  });
}

test('propagates cancellation instead of returning a partial episode list', async () => {
  const items = episodes(1000);
  const controller = new AbortController();
  const { client, offsets } = mockClient(({ StartIndex }, signal) => {
    assert.equal(signal, controller.signal);
    if (StartIndex === 0) {
      return { Items: items, TotalRecordCount: 2000 };
    }
    controller.abort();
    signal?.throwIfAborted();
    return {};
  }, 2);

  await assert.rejects(
    fetchAllEpisodes(client, seriesId, {}, controller.signal),
    { name: 'AbortError' }
  );
  assert.deepEqual(offsets(), [0, 1000]);
});

function adjacentClient(
  itemId: string,
  adjacent: BaseItemDtoQueryResult,
  items: BaseItemDto[],
  pageCalls: number
) {
  const { signal } = new AbortController();
  const query = { userId: 'user-id' };
  const { client, offsets } = mockClient((request, requestSignal) => {
    assert.equal(request.userId, query.userId);
    assert.equal(requestSignal, signal);
    if (request.AdjacentTo != null) {
      assert.equal(request.AdjacentTo, itemId);
      return adjacent;
    }
    return {
      Items: items.slice(
        Number(request.StartIndex),
        Number(request.StartIndex) + 1000
      ),
      TotalRecordCount: items.length,
    };
  }, 1 + pageCalls);
  return {
    offsets,
    fetch: (
      isSkipped = (_episode: BaseItemDto) => false,
      pickable = (_episode: BaseItemDto) => true
    ) =>
      fetchAdjacentEpisodes(
        client,
        seriesId,
        itemId,
        query,
        isSkipped,
        pickable,
        signal
      ),
  };
}

test('uses the native three-item window even when the server reports the full show count', async () => {
  const items = episodes(2000);
  const { fetch, offsets } = adjacentClient(
    items[1000].Id!,
    { Items: items.slice(999, 1002), TotalRecordCount: items.length },
    items,
    0
  );

  assert.deepEqual(await fetch(), { previous: items[999], next: items[1001] });
  assert.deepEqual(offsets(), [undefined]);
});

test('uses the native two-item windows at the start and end of a show', async () => {
  const items = episodes(2000);
  for (const at of [0, items.length - 1]) {
    const { fetch, offsets } = adjacentClient(
      items[at].Id!,
      {
        Items: items.slice(Math.max(0, at - 1), at + 2),
        TotalRecordCount: items.length,
      },
      items,
      0
    );

    assert.deepEqual(await fetch(), {
      previous: items[at - 1] ?? null,
      next: items[at + 1] ?? null,
    });
    assert.deepEqual(offsets(), [undefined]);
  }
});

test('fetches all pages to skip neighbours across a page boundary', async () => {
  const items = episodes(1003);
  const { fetch, offsets } = adjacentClient(
    items[999].Id!,
    { Items: items.slice(998, 1001), TotalRecordCount: items.length },
    items,
    2
  );

  assert.deepEqual(await fetch((e) => e === items[998] || e === items[1000]), {
    previous: items[997],
    next: items[1001],
  });
  assert.deepEqual(offsets(), [undefined, 0, 1000]);
});

test('stops at an unpickable episode even when it is also skipped', async () => {
  const items = episodes(5);
  const { fetch, offsets } = adjacentClient(
    items[2].Id!,
    { Items: items.slice(1, 4), TotalRecordCount: items.length },
    items,
    1
  );

  assert.deepEqual(
    await fetch(
      (e) => e === items[1] || e === items[3],
      (e) => e !== items[3]
    ),
    { previous: items[0], next: null }
  );
  assert.deepEqual(offsets(), [undefined, 0]);
});

test('does not treat the current episode as a skipped neighbour', async () => {
  const items = episodes(5);
  const { fetch, offsets } = adjacentClient(
    items[2].Id!,
    { Items: items.slice(1, 4), TotalRecordCount: items.length },
    items,
    0
  );

  assert.deepEqual(await fetch((e) => e === items[2]), {
    previous: items[1],
    next: items[3],
  });
  assert.deepEqual(offsets(), [undefined]);
});

test('finds the current episode beyond the first page when AdjacentTo is ignored', async () => {
  const items = episodes(1100);
  const { fetch, offsets } = adjacentClient(
    items[1050].Id!,
    { Items: items.slice(0, 1000), TotalRecordCount: items.length },
    items,
    2
  );

  assert.deepEqual(await fetch(), { previous: items[1049], next: items[1051] });
  assert.deepEqual(offsets(), [undefined, 0, 1000]);
});

for (const TotalRecordCount of [undefined, 0, -1, 1001]) {
  test(`finds the next episode after a truncated AdjacentTo list with count ${TotalRecordCount}`, async () => {
    const items = episodes(1001);
    const { fetch, offsets } = adjacentClient(
      items[999].Id!,
      { Items: items.slice(0, 1000), TotalRecordCount },
      items,
      2
    );

    assert.deepEqual(await fetch(), {
      previous: items[998],
      next: items[1000],
    });
    assert.deepEqual(offsets(), [undefined, 0, 1000]);
  });
}

for (const TotalRecordCount of [undefined, 0, 1001]) {
  test(`does not refetch a nonnative window with both neighbours and count ${TotalRecordCount}`, async () => {
    const items = episodes(1001);
    const { fetch, offsets } = adjacentClient(
      items[500].Id!,
      { Items: items.slice(0, 1000), TotalRecordCount },
      items,
      0
    );

    assert.deepEqual(await fetch(), { previous: items[499], next: items[501] });
    assert.deepEqual(offsets(), [undefined]);
  });
}

test('returns no next episode at the end of a complete nonnative list', async () => {
  const items = episodes(5);
  const { fetch, offsets } = adjacentClient(
    items[4].Id!,
    { Items: items, TotalRecordCount: items.length },
    items,
    0
  );

  assert.deepEqual(await fetch(), { previous: items[3], next: null });
  assert.deepEqual(offsets(), [undefined]);
});

test('returns no neighbours if the current episode is not found on any page', async () => {
  const items = episodes(1001);
  const { fetch, offsets } = adjacentClient(
    'missing',
    { Items: items.slice(0, 1000), TotalRecordCount: items.length },
    items,
    2
  );

  assert.deepEqual(await fetch(), { previous: null, next: null });
  assert.deepEqual(offsets(), [undefined, 0, 1000]);
});
