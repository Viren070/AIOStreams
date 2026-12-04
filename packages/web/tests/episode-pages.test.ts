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
    async get<T>(path: string, query?: Query, signal?: AbortSignal) {
      assert.equal(path, `/Shows/${seriesId}/Episodes`);
      assert.ok(query);
      assert.equal(query.Limit, query.AdjacentTo == null ? 1000 : undefined);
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

function page(items: BaseItemDto[], query: Query, size = 1000) {
  const offset = Number(query.StartIndex);
  return {
    Items: items.slice(offset, offset + size),
    TotalRecordCount: items.length,
  };
}

test('fetches exactly 1000 episodes in one request', async () => {
  const items = episodes(1000);
  const { client, offsets } = mockClient((query) => page(items, query), 1);

  assert.deepEqual((await fetchAllEpisodes(client, seriesId, {})).Items, items);
  assert.deepEqual(offsets(), [0]);
});

test('fetches 2345 episodes in server order with filters and signal on all pages', async () => {
  const items = episodes(2345).reverse();
  const { client, calls } = mockClient((query) => page(items, query), 3);
  const query: Query = Object.freeze({
    userId: 'user-id',
    SeasonId: 'season-id',
  });
  const { signal } = new AbortController();

  assert.deepEqual(await fetchAllEpisodes(client, seriesId, query, signal), {
    Items: items,
    TotalRecordCount: items.length,
    StartIndex: 0,
  });
  const expected = { ...query, Limit: 1000, EnableTotalRecordCount: true };
  assert.deepEqual(
    calls.map(({ query }) => query),
    [0, 1000, 2000].map((StartIndex) => ({ ...expected, StartIndex }))
  );
  assert.ok(calls.every((call) => call.signal === signal));
});

test('advances by the number returned when the server returns shorter pages', async () => {
  const items = episodes(1450);
  const { client, offsets } = mockClient((query) => page(items, query, 600), 3);

  assert.deepEqual((await fetchAllEpisodes(client, seriesId, {})).Items, items);
  assert.deepEqual(offsets(), [0, 600, 1200]);
});

test('continues until an empty page when the server reports zero as the count', async () => {
  const items = episodes(1250);
  const { client, offsets } = mockClient(
    (query) => ({ ...page(items, query), TotalRecordCount: 0 }),
    3
  );

  assert.deepEqual(await fetchAllEpisodes(client, seriesId, {}), {
    Items: items,
    TotalRecordCount: items.length,
    StartIndex: 0,
  });
  assert.deepEqual(offsets(), [0, 1000, 1250]);
});

test('stops without duplicating episodes when the server repeats a page', async () => {
  const items = episodes(1000);
  const { client, offsets } = mockClient(
    () => ({
      Items: items.map((item) => ({ ...item })),
      TotalRecordCount: 2000,
    }),
    2
  );

  assert.deepEqual((await fetchAllEpisodes(client, seriesId, {})).Items, items);
  assert.deepEqual(offsets(), [0, 1000]);
});

test('propagates cancellation instead of returning a partial list', async () => {
  const items = episodes(2000);
  const controller = new AbortController();
  const { client, offsets } = mockClient((query, signal) => {
    if (query.StartIndex === 1000) controller.abort();
    signal?.throwIfAborted();
    return page(items, query);
  }, 2);

  await assert.rejects(
    fetchAllEpisodes(client, seriesId, {}, controller.signal),
    { name: 'AbortError' }
  );
  assert.deepEqual(offsets(), [0, 1000]);
});

function adjacentClient(
  items: BaseItemDto[],
  at: number,
  window: BaseItemDto[],
  maxCalls: number
) {
  const itemId = items[at].Id!;
  const { client, offsets } = mockClient((query) => {
    if (query.AdjacentTo != null) {
      assert.equal(query.AdjacentTo, itemId);
      return { Items: window, TotalRecordCount: items.length };
    }
    return page(items, query);
  }, maxCalls);
  return {
    offsets,
    fetch: (skip = (_episode: BaseItemDto) => false) =>
      fetchAdjacentEpisodes(client, seriesId, itemId, {}, skip, () => true),
  };
}

test('uses the native adjacent window even when the server reports the full show count', async () => {
  const items = episodes(1003);
  const window = items.slice(998, 1001);
  const { fetch, offsets } = adjacentClient(items, 999, window, 1);

  assert.deepEqual(await fetch(), { previous: items[998], next: items[1000] });
  assert.deepEqual(offsets(), [undefined]);
});

test('fetches all pages to skip neighbours across the 1000-episode boundary', async () => {
  const items = episodes(1003);
  const window = items.slice(998, 1001);
  const { fetch, offsets } = adjacentClient(items, 999, window, 3);

  assert.deepEqual(
    await fetch((e) => e.Id === items[998].Id || e.Id === items[1000].Id),
    {
      previous: items[997],
      next: items[1001],
    }
  );
  assert.deepEqual(offsets(), [undefined, 0, 1000]);
});

for (const at of [999, 1000]) {
  test(`finds neighbours of episode ${at + 1} when AdjacentTo returns the first page`, async () => {
    const items = episodes(1003);
    const firstPage = items.slice(0, 1000);
    const { fetch, offsets } = adjacentClient(items, at, firstPage, 3);

    assert.deepEqual(await fetch(), {
      previous: items[at - 1],
      next: items[at + 1],
    });
    assert.deepEqual(offsets(), [undefined, 0, 1000]);
  });
}
