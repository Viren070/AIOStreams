import type {
  InfiniteData,
  InfiniteQueryPageParamsOptions,
  Query,
  QueryFunction,
  QueryFunctionContext,
  QueryKey,
} from '@tanstack/react-query';
import { ConnectionError } from '@/lib/jellyfin/client';
import { isReachable, untilReachable } from '@/lib/jellyfin/connection';
import { settings } from '@/lib/settings';
import { isSignedOut, saving, schedulePrune } from './index';
import {
  readQuery,
  writeQuery,
  type CacheCategory,
  type SavedQuery,
} from './store';

const DAY_MS = 24 * 60 * 60_000;

interface Place {
  category: CacheCategory;
  scope: string;
}

type Pages = InfiniteData<unknown>;

interface SavedPage {
  param: unknown;
  page: unknown;
}

/** Every key starts with its server, and the app's own keys then the user. */
function scopeOf(key: QueryKey): string {
  return key[0] === 'jf' ? `${key[1]}|${key[2]}` : `${key[1]}|`;
}

function recent(saved: SavedQuery): boolean {
  const days = settings.cache.maxStaleDays.read();
  return !days || Date.now() - saved.savedAt <= days * DAY_MS;
}

/** The fetch stamps what it returns as new, so the real age goes back after. */
function stampLater(query: Query, savedAt: number) {
  setTimeout(() => query.setState({ dataUpdatedAt: savedAt }));
}

/** Read lazily: TanStack cancels a query whose signal was read once nothing shows it. */
function withSignal(
  context: QueryFunctionContext<QueryKey>,
  dropped: AbortController
): QueryFunctionContext<QueryKey> {
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(context),
      signal: {
        enumerable: true,
        get: () => {
          const own = context.signal;
          if (own.aborted) dropped.abort();
          else own.addEventListener('abort', () => dropped.abort());
          return dropped.signal;
        },
      },
    }
  ) as QueryFunctionContext<QueryKey>;
}

function save(id: string, place: Place, data: unknown) {
  void writeQuery({ id, ...place }, Date.now(), data)
    .then(schedulePrune)
    .catch(() => undefined);
}

/**
 * TanStack's per-query persister: a query's first load shows its saved copy
 * and fetches behind it, and an unreachable server leaves the saved copy, or
 * what is on screen, in place of an error. A paged query is saved a page at a
 * time, and each page read only once the list asks for it.
 */
export function persister(
  queryFn: QueryFunction<unknown, QueryKey, never>,
  context: QueryFunctionContext<QueryKey>,
  query: Query
): Promise<unknown> {
  const category = query.meta?.cache;
  const scope = scopeOf(query.queryKey);
  if (!category || !saving(category) || isSignedOut(scope))
    return Promise.resolve(queryFn(context));
  const place = { category, scope };
  return 'getNextPageParam' in query.options
    ? persistPages(
        () => Promise.resolve(queryFn(context)) as Promise<Pages>,
        () => context.signal,
        query,
        place
      )
    : persistQuery(queryFn, context, query, place);
}

async function persistQuery(
  queryFn: QueryFunction<unknown, QueryKey, never>,
  context: QueryFunctionContext<QueryKey>,
  query: Query,
  place: Place
): Promise<unknown> {
  const shown = query.state;
  const keep = (data: unknown) => {
    if (query.meta?.keep?.(data) !== false) save(query.queryHash, place, data);
  };
  // Sent before the read, whose answer waits for the main thread to finish drawing.
  // Behind a saved copy it outlives TanStack's own fetch, so it is dropped here
  // once nothing shows the query.
  const dropped = new AbortController();
  const stop = context.client.getQueryCache().subscribe((event) => {
    if (
      event.type === 'observerRemoved' &&
      event.query === query &&
      !query.getObserversCount()
    )
      dropped.abort();
  });
  const asked =
    shown.data === undefined && isReachable()
      ? Promise.resolve(queryFn(withSignal(context, dropped)))
      : null;
  if (asked) asked.then(stop, stop);
  else stop();
  const saved =
    shown.data === undefined
      ? await readQuery(query.queryHash).catch(() => null)
      : null;
  if (saved && recent(saved)) {
    stampLater(query, saved.savedAt);
    // A timer after the stamp's, and only over the saved copy, not anything newer.
    void asked?.then(
      (data) =>
        setTimeout(() => {
          if (query.state.dataUpdatedAt !== saved.savedAt) return;
          query.setData(data);
          keep(data);
        }),
      () => undefined
    );
    return saved.data;
  }
  try {
    const data = await (asked ?? queryFn(context));
    keep(data);
    return data;
  } catch (error) {
    if (!(error instanceof ConnectionError)) throw error;
    const kept =
      saved ??
      (shown.data !== undefined
        ? { data: shown.data, savedAt: shown.dataUpdatedAt }
        : null);
    if (!kept) throw error;
    stampLater(query, kept.savedAt);
    return kept.data;
  }
}

const pageId = (query: Query, index: number) => `${query.queryHash}|${index}`;

/** The param of the page after `shown`, or the first, as TanStack works it out. */
function nextParam(query: Query, shown: Pages | undefined): unknown {
  const options = query.options as InfiniteQueryPageParamsOptions<unknown>;
  if (!shown?.pages.length) return options.initialPageParam;
  const last = shown.pages.length - 1;
  return options.getNextPageParam(
    shown.pages[last],
    shown.pages,
    shown.pageParams[last],
    shown.pageParams
  );
}

/**
 * The first page on a first load and the next on a scroll come from their
 * saved copies, each fetched behind; a refetch of every page shown goes to
 * the server, and a next page not saved waits for it while it can't be reached.
 */
async function persistPages(
  fetchPages: () => Promise<Pages>,
  signal: () => AbortSignal,
  query: Query,
  place: Place
): Promise<Pages> {
  const shown = query.state.data as Pages | undefined;
  const keep = (data: Pages, from: number) => {
    for (let i = from; i < data.pages.length; i++)
      save(pageId(query, i), place, {
        param: data.pageParams[i],
        page: data.pages[i],
      } satisfies SavedPage);
  };
  const forward = query.state.fetchMeta?.fetchMore?.direction === 'forward';
  if (shown?.pages.length && !forward) {
    try {
      const data = await fetchPages();
      keep(data, 0);
      return data;
    } catch (error) {
      if (!(error instanceof ConnectionError)) throw error;
      stampLater(query, query.state.dataUpdatedAt);
      return shown;
    }
  }

  const index = shown?.pages.length ?? 0;
  const param = nextParam(query, shown);
  const before = shown ?? { pages: [], pageParams: [] };
  const withPage = (page: unknown): Pages => ({
    pages: [...before.pages, page],
    pageParams: [...before.pageParams, param],
  });
  const asked = isReachable() ? fetchPages() : null;
  const saved = await readQuery(pageId(query, index)).catch(() => null);
  const savedPage = saved?.data as SavedPage | undefined;
  const page =
    savedPage && Object.is(savedPage.param, param) ? savedPage.page : undefined;
  const keepAge = (savedAt: number) =>
    stampLater(query, index ? query.state.dataUpdatedAt : savedAt);
  if (saved && page !== undefined && recent(saved)) {
    keepAge(saved.savedAt);
    void asked?.then(
      (fresh) =>
        setTimeout(() => {
          if (swapPage(query, index, page, fresh.pages[index]))
            keep(fresh, index);
        }),
      () => undefined
    );
    return withPage(page);
  }
  try {
    const data = await (asked ?? fetchPages());
    keep(data, index);
    return data;
  } catch (error) {
    if (!(error instanceof ConnectionError)) throw error;
    if (saved && page !== undefined) {
      keepAge(saved.savedAt);
      return withPage(page);
    }
    if (!index) throw error;
    // An answer without the page would only be asked for again.
    const data = await whenReachable(fetchPages, signal);
    keep(data, index);
    return data;
  }
}

/** Puts a page fetched behind its saved copy in its place, unless something has taken that place since. */
function swapPage(
  query: Query,
  index: number,
  saved: unknown,
  fresh: unknown
): boolean {
  const now = query.state.data as Pages | undefined;
  if (!now || now.pages[index] !== saved) return false;
  const upTo = {
    pages: [...now.pages.slice(0, index), fresh],
    pageParams: now.pageParams.slice(0, index + 1),
  };
  // A changed page can move where the next starts; the pages after it are then fetched again.
  const follows =
    index + 1 < now.pages.length &&
    Object.is(nextParam(query, upTo), now.pageParams[index + 1]);
  // Manual, or a next page still loading would show as done.
  query.setData(
    follows
      ? {
          pages: [...upTo.pages, ...now.pages.slice(index + 1)],
          pageParams: now.pageParams,
        }
      : upTo,
    { manual: true }
  );
  return true;
}

async function whenReachable(
  fetchPages: () => Promise<Pages>,
  signal: () => AbortSignal
): Promise<Pages> {
  for (;;) {
    await untilReachable(signal());
    try {
      return await fetchPages();
    } catch (error) {
      if (!(error instanceof ConnectionError)) throw error;
    }
  }
}
