import pLimit, { type LimitFunction } from 'p-limit';
import { config as appConfig } from '../config/index.js';
import type { Meta, MetaPreview, UserData } from '../db/schemas.js';
import type { AIOStreams } from '../main/index.js';
import { shuffleAllSeed } from '../main/catalog.js';
import { shuffleAllCache } from '../main/caches.js';
import { Cache } from '../utils/cache.js';
import { createLogger } from '../logging/logger.js';
import { userScopeKey } from '../utils/user-scope.js';
import { firstGenre } from '../utils/extras.js';
import { shuffled } from '../utils/shuffle.js';
import { viewId } from './ids.js';
import { hasProgrammeVideos, isLeafEntry } from './dto.js';
import type { LeafEvidence } from './dto.js';
import type { Catalog, CollectionType } from './dto.js';

const logger = createLogger('jellyfin');

export function catalogKey(c: Pick<Catalog, 'type' | 'id'>): string {
  return `${c.type}|${c.id}`;
}

function extra(c: Catalog, name: string) {
  return (c.extra ?? []).find((e) => e.name === name);
}

export function supportsExtra(c: Catalog, name: string): boolean {
  return !!extra(c, name);
}

/** Genre a required-genre catalog is walked with when the caller names none. */
export function requiredGenreDefault(c: Catalog): string | undefined {
  const e = extra(c, 'genre');
  return e?.isRequired ? firstGenre(e) : undefined;
}

export function genreOptions(c: Catalog): string[] {
  return (extra(c, 'genre')?.options ?? []).filter(
    (o): o is string => typeof o === 'string' && o.length > 0
  );
}

export function hasGuide(c: Catalog): boolean {
  return supportsExtra(c, 'date');
}

/** Catalogs Live TV shows in place of a library: channels by their type, or a guide. */
export function isLiveCatalog(c: Catalog): boolean {
  return c.type === 'tv' || c.type === 'channel' || hasGuide(c);
}

/** Catalogs a client can open as a library: not search-only, no unsatisfiable required extra. */
export function isBrowsable(c: Catalog): boolean {
  for (const e of c.extra ?? []) {
    if (!e.isRequired) continue;
    if (e.name === 'genre' && requiredGenreDefault(c)) continue;
    return false;
  }
  return true;
}

export function isSearchable(c: Catalog): boolean {
  return supportsExtra(c, 'search');
}

/** Libraries are the user's catalogs, in their order. */
export function exposedCatalogs(engine: AIOStreams): Catalog[] {
  return ((engine.getCatalogs() ?? []) as Catalog[]).filter(isBrowsable);
}

export interface CatalogPageOptions {
  startIndex: number;
  limit: number;
  genre?: string;
  search?: string;
  similar?: string;
  /** Walk to the end (or the cap) so the total is exact. */
  exactTotal?: boolean;
  /** Take whatever the first page holds instead of walking towards `limit`. */
  singlePage?: boolean;
  /** Narrows one raw page to the entries the caller will return. */
  select?: (page: MetaPreview[]) => MetaPreview[] | Promise<MetaPreview[]>;
  /** Scope for resuming the walk instead of restarting it. */
  cursorKey?: string;
  /** Entry keys to skip as if the catalog never held them. */
  exclude?: ReadonlySet<string>;
  /** Ends the walk between pages, with what it has read. */
  signal?: AbortSignal;
  /** See {@link limitedCatalog}. */
  background?: boolean;
}

/** A page boundary the walk passed through. */
interface WalkMark {
  index: number;
  skip: number;
  read: number;
}

/**
 * Where a walk has already been, so a later page resumes from the nearest
 * boundary at or below its StartIndex rather than counting the catalog again.
 */
interface WalkTrail {
  /** Deduped entry keys in order; `keys.slice(0, mark.read)` is that mark's dedupe set. */
  keys: string[];
  marks: WalkMark[];
  done: boolean;
}

const walkTrailCache = Cache.getInstance<string, WalkTrail>(
  'jellyfin-catalog-trail',
  5000
);
/* Matches the catalog cache default, so a trail never outlives its pages. */
const WALK_TRAIL_TTL = 300;

/** Skip pages fetched at once once the page size is known. */
const WALK_CONCURRENCY = 4;
/** Searchable catalogs queried at once; search runs on every keystroke. */
const SEARCH_CONCURRENCY = 4;

const MAX_LIBRARIES = 500;
const BACKGROUND_CONCURRENCY = 2;

interface CatalogLanes {
  reads: LimitFunction;
  background: LimitFunction;
  /** Background reads waiting for `reads` to empty. */
  waiting: (() => void)[];
}

/** Per configuration, so the rows of one home screen can't flood its addons. */
const catalogLanes = new Map<string, CatalogLanes>();

export const libraryLimit = () =>
  Math.min(appConfig.jellyfin.maxLibraries || MAX_LIBRARIES, MAX_LIBRARIES);

const busy = (limit: LimitFunction) =>
  limit.activeCount > 0 || limit.pendingCount > 0;

/** A background read starts only while no other read of the configuration is under way. */
export function limitedCatalog<T>(
  uuid: string,
  request: () => Promise<T>,
  background = false
): Promise<T> {
  let lanes = catalogLanes.get(uuid);
  if (!lanes) {
    lanes = {
      reads: pLimit(appConfig.jellyfin.catalogConcurrency),
      background: pLimit(BACKGROUND_CONCURRENCY),
      waiting: [],
    };
    catalogLanes.set(uuid, lanes);
  }
  const own = lanes;
  const run = background
    ? own.background(async () => {
        while (busy(own.reads))
          await new Promise<void>((wake) => own.waiting.push(wake));
        return request();
      })
    : own.reads(request);
  // p-limit frees the slot just after the request settles.
  return run.finally(() =>
    setTimeout(() => {
      if (busy(own.reads)) return;
      for (const wake of own.waiting.splice(0)) wake();
      if (!busy(own.background) && catalogLanes.get(uuid) === own)
        catalogLanes.delete(uuid);
    })
  );
}

function markFor(trail: WalkTrail, startIndex: number): WalkMark | undefined {
  let best: WalkMark | undefined;
  for (const mark of trail.marks)
    if (mark.index <= startIndex && (!best || mark.index > best.index))
      best = mark;
  return best;
}

async function saveTrail(key: string, trail: WalkTrail): Promise<void> {
  const existing = await walkTrailCache.get(key).catch(() => undefined);
  const merged: WalkTrail = existing
    ? {
        keys:
          existing.keys.length > trail.keys.length ? existing.keys : trail.keys,
        marks: [...existing.marks, ...trail.marks],
        done: existing.done || trail.done,
      }
    : trail;
  const byIndex = new Map(merged.marks.map((m) => [m.index, m]));
  merged.marks = [...byIndex.values()].sort((a, b) => a.index - b.index);
  // `forceWrite`: page k+1 arrives inside the write-buffer window.
  await walkTrailCache
    .set(key, merged, WALK_TRAIL_TTL, true)
    .catch(() => undefined);
}

export interface CatalogPage {
  items: MetaPreview[];
  total: number;
  hasMore: boolean;
  /** Keys of the entries read, complete once `hasMore` is false. */
  keys: string[];
}

export function buildExtras(
  c: Catalog,
  opts: {
    genre?: string;
    search?: string;
    similar?: string;
    skip?: number;
    date?: string;
    ids?: string[];
  }
): string | undefined {
  const parts: string[] = [];
  if (opts.search) parts.push(`search=${encodeURIComponent(opts.search)}`);
  if (opts.similar) parts.push(`similar=${encodeURIComponent(opts.similar)}`);
  const genre =
    opts.genre ??
    (opts.search || opts.similar ? undefined : requiredGenreDefault(c));
  if (genre) parts.push(`genre=${encodeURIComponent(genre)}`);
  if (opts.skip) parts.push(`skip=${opts.skip}`);
  if (opts.ids?.length)
    parts.push(`ids=${opts.ids.map(encodeURIComponent).join(',')}`);
  if (opts.date) parts.push(`date=${opts.date}`);
  return parts.length ? parts.join('&') : undefined;
}

/**
 * Serves one window of a `shuffleScope: 'all'` library from a shuffled
 * order. The fetch cap bounds what is shuffled; the display cap bounds
 * how deep a client may page into the shuffled order. Request-specific
 * `exclude` and `select` are applied here, after shuffling, so the
 * cached order stays independent of them.
 */
async function serveGlobalShuffle(
  shuffledAll: MetaPreview[],
  opts: CatalogPageOptions,
  cap: number
): Promise<CatalogPage> {
  let items = opts.exclude
    ? shuffledAll.filter(
        (item) => !opts.exclude?.has(`${item.type}|${item.id}`)
      )
    : shuffledAll;
  if (opts.select) items = await opts.select(items);
  const exposed = cap === Infinity ? items : items.slice(0, cap);
  const sliced = exposed.slice(opts.startIndex, opts.startIndex + opts.limit);
  return {
    items: sliced,
    total: exposed.length,
    hasMore: opts.startIndex + opts.limit < exposed.length,
    keys: exposed.map((item) => `${item.type}|${item.id}`),
  };
}

/**
 * Maps StartIndex/Limit onto Stremio skip pages. Returns `limit` items unless
 * the catalog ends first. `maxCatalogItems` bounds the raw entries read, not the
 * entries that survive `select`.
 */
export async function getCatalogPage(
  engine: AIOStreams,
  catalog: Catalog,
  opts: CatalogPageOptions
): Promise<CatalogPage> {
  if (opts.search && !isSearchable(catalog))
    return { items: [], total: 0, hasMore: false, keys: [] };
  if (opts.genre && !supportsExtra(catalog, 'genre'))
    return { items: [], total: 0, hasMore: false, keys: [] };
  if (opts.similar && !supportsExtra(catalog, 'similar'))
    return { items: [], total: 0, hasMore: false, keys: [] };

  const cap = appConfig.jellyfin.maxCatalogItems || Infinity;
  const canSkip = supportsExtra(catalog, 'skip');
  const wantEnd = opts.startIndex + opts.limit;
  const modification = engine
    .getUserData()
    .catalogModifications?.find(
      (mod) =>
        mod.id === catalog.id &&
        (mod.type === catalog.type || mod.overrideType === catalog.type)
    );
  /* A global shuffle needs the whole catalog, not just this window, and
   * must not be shuffled page by page on the way in. */
  const globalShuffle =
    !!modification?.shuffle &&
    modification.shuffleScope === 'all' &&
    !opts.search &&
    !opts.singlePage;
  const fetchCap = appConfig.catalogs.shuffleAllMaxItems || Infinity;
  /* The shuffled order is cached for the seed's lifetime, so a client
   * paging through it never sees a permutation of a changed input. */
  const shuffleSeed = globalShuffle
    ? shuffleAllSeed(
        catalog.type,
        catalog.id,
        `${opts.genre ?? ''}|${opts.search ?? ''}|${opts.similar ?? ''}`,
        userScopeKey(engine.getUserData()),
        modification?.persistShuffleFor
      )
    : undefined;
  const shuffleCacheKey = shuffleSeed
    ? `shuffle-all-jellyfin:${catalog.type}-${catalog.id}-${shuffleSeed}`
    : undefined;
  if (shuffleCacheKey) {
    const cached = await shuffleAllCache
      .get(shuffleCacheKey)
      .catch(() => undefined);
    if (cached) return serveGlobalShuffle(cached.items, opts, cap);
  }
  const collectEnd = globalShuffle ? Infinity : wantEnd;
  const collectCap = globalShuffle ? fetchCap : cap;
  const out: MetaPreview[] = [];
  const seen = new Set<string>();
  let read = 0;
  let offset = 0;
  let skip = 0;
  let stalled = 0;
  let exhausted = false;
  let capped = false;
  let guard = 0;
  /* Learned from the first page; 0 until then, which keeps the walk serial. */
  let pageSize = 0;
  let minPageSize = 0;
  /* Set once a page arrives at a size the batched skips did not assume. */
  let variablePages = false;

  const cursorKey =
    !globalShuffle && opts.cursorKey && canSkip
      ? `${opts.cursorKey}|${catalogKey(catalog)}|${opts.genre ?? ''}|${opts.search ?? ''}`
      : undefined;
  /* Ordered mirror of `seen`, so a boundary can name its own dedupe prefix. */
  const seenKeys: string[] = [];
  const marks: WalkMark[] = [];
  if (cursorKey && opts.startIndex > 0) {
    const trail = await walkTrailCache.get(cursorKey).catch(() => undefined);
    const mark = trail && markFor(trail, opts.startIndex);
    if (trail && mark) {
      offset = mark.index;
      skip = mark.skip;
      read = mark.read;
      for (const key of trail.keys.slice(0, mark.read)) {
        seen.add(key);
        seenKeys.push(key);
      }
    }
  }
  const fetchPage = async (pageSkip: number): Promise<MetaPreview[]> => {
    const extras = buildExtras(catalog, {
      genre: opts.genre,
      search: opts.search,
      similar: opts.similar,
      skip: pageSkip,
    });
    const res = await limitedCatalog(
      engine.getUserData().uuid ?? '',
      () =>
        engine.getCatalog(catalog.type, catalog.id, extras, {
          skipShuffle: globalShuffle,
          propagateErrors: true,
          singlePage: opts.singlePage,
        }),
      opts.background
    );
    if (!res.success) {
      throw new Error(
        res.errors?.map((e) => e.title).join(', ') || 'catalog fetch failed'
      );
    }
    if (res.errors?.length) {
      logger.debug(
        {
          catalog: catalogKey(catalog),
          errors: res.errors.map((e) =>
            [e.title, e.description].filter(Boolean).join(': ')
          ),
        },
        'catalog page returned errors'
      );
    }
    return res.data ?? [];
  };

  while (!exhausted) {
    /* The guard is a backstop against a walk that never ends. A global
     * shuffle needs up to one page per fetch-cap's worth of items, so
     * its budget is sized from the cap once the page size is known. */
    const guardLimit =
      globalShuffle && minPageSize > 0
        ? Math.ceil(fetchCap / minPageSize) + 2
        : 60;
    if (guard >= guardLimit) break;
    if (opts.signal?.aborted) break;
    if (!opts.exactTotal && offset >= collectEnd) break;
    if (read >= collectCap) {
      capped = true;
      break;
    }
    /* Skip pages are independent, so once the first has shown the page size
     * the rest of the walk runs a few at a time. Merged catalogues are the
     * exception: each skip page reads a key only its predecessor writes,
     * so they must be walked one at a time. */
    const ahead =
      canSkip &&
      !opts.singlePage &&
      pageSize > 0 &&
      !variablePages &&
      !catalog.id.startsWith('aiostreams.merged.')
        ? Math.min(
            WALK_CONCURRENCY,
            Math.max(1, Math.ceil((collectEnd - offset) / pageSize))
          )
        : 1;
    const skips: number[] = [];
    for (let i = 0; i < ahead; i++) skips.push(skip + i * pageSize);
    guard += skips.length;
    /* Settled, so a failure on a speculative page past an empty one does
     * not discard the pages before it; failures on pages the walk needs
     * still propagate as retryable. */
    const settled = await Promise.allSettled(skips.map(fetchPage));

    for (let i = 0; i < settled.length; i++) {
      const result = settled[i];
      if (result.status === 'rejected') throw result.reason;
      const data = result.value;
      if (!data.length) {
        exhausted = true;
        break;
      }
      if (!pageSize) pageSize = data.length;
      minPageSize = Math.min(minPageSize || data.length, data.length);
      // Taken before the page is consumed: a mark is only usable by a request
      // whose StartIndex it does not overshoot, so it has to sit on a boundary.
      if (cursorKey) marks.push({ index: offset, skip: skips[i], read });
      const fresh: MetaPreview[] = [];
      let novel = 0;
      for (const item of data) {
        if (!item?.id) continue;
        const key = `${item.type}|${item.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        novel++;
        /* A global shuffle caches the raw order, so request-specific
         * filtering happens after shuffling, not during the walk. */
        if (!globalShuffle && opts.exclude?.has(key)) continue;
        seenKeys.push(key);
        fresh.push(item);
      }
      read += fresh.length;
      for (const item of globalShuffle
        ? fresh
        : opts.select
          ? await opts.select(fresh)
          : fresh) {
        /* A global shuffle collects everything fetched, then slices after
         * shuffling; other modes keep only this window. */
        const inWindow = globalShuffle
          ? offset < collectCap
          : offset >= opts.startIndex && offset < wantEnd && offset < cap;
        if (inWindow) out.push(item);
        offset++;
      }
      skip = skips[i] + data.length;
      // Consecutive pages of nothing but repeats mean skip stopped advancing.
      stalled = novel ? 0 : stalled + 1;
      if (!canSkip || opts.search || stalled >= 3) {
        exhausted = true;
        break;
      }
      if (read >= collectCap) {
        capped = true;
        break;
      }
      /*
       * The batch assumed `skip + n * pageSize`. A differently sized page makes
       * every skip after it wrong, stepping over unread entries, so the rest of
       * the batch is dropped and the walk goes serial from here.
       */
      if (data.length !== pageSize) {
        variablePages = true;
        break;
      }
    }
    if (opts.singlePage) break;
  }

  if (globalShuffle && shuffleSeed && shuffleCacheKey) {
    const shuffledAll = shuffled(out, shuffleSeed);
    /* Only a walk that ran to exhaustion or the fetch cap publishes its
     * order; a guard stop or a cancelled request must not persist a
     * partial collection as if it were the whole catalog. */
    if ((exhausted || capped) && !opts.signal?.aborted) {
      const ttlHours = Math.max(modification?.persistShuffleFor ?? 0, 1);
      await shuffleAllCache
        .set(
          shuffleCacheKey,
          { items: shuffledAll, pageSize: 0 },
          ttlHours * 3600
        )
        .catch(() => undefined);
    }
    return serveGlobalShuffle(shuffledAll, opts, cap);
  }

  const done = exhausted || capped;
  const total = done ? Math.min(offset, cap) : offset + opts.limit;
  if (cursorKey && marks.length)
    await saveTrail(cursorKey, { keys: seenKeys, marks, done });
  return { items: out, total, hasMore: !done, keys: seenKeys };
}

type MemberOptions = Pick<
  CatalogPageOptions,
  'startIndex' | 'limit' | 'exactTotal' | 'select' | 'cursorKey' | 'signal'
> & {
  /** A source known to hold none of these is passed over unread. */
  kinds?: ContentKind[];
  /** Skips sources not seen holding collections, else read to the end for nothing. */
  collectionsOnly?: boolean;
};

type CollectionBlock = NonNullable<Meta['collection']>;
type CollectionSource = NonNullable<CollectionBlock['sources']>[number];
type SourceRef = Pick<CollectionSource, 'type' | 'catalogId' | 'genre'>;

export const sourceKey = (source: SourceRef) =>
  `${source.type}|${source.catalogId}|${source.genre ?? ''}`;

/** A usual catalog page. */
const ALTERNATE_RUN = 20;
/** Long enough that a refetch keeps a shuffled page in place. */
const SHUFFLE_HOLD_MS = 60 * 60_000;

export interface CollectionPart {
  /** Absent for the collection's own listed titles. */
  source?: CollectionSource;
  name?: string;
  kind?: CollectionType;
}

/** Each named and typed as its source's library is. */
export async function collectionParts(
  engine: AIOStreams,
  meta: Pick<Meta, 'collection'>
): Promise<CollectionPart[]> {
  const block = meta.collection;
  const parts: CollectionPart[] = [];
  if (block?.items?.some((entry) => !entry.collection)) parts.push({});
  const seen = new Set<string>();
  for (const source of block?.sources ?? []) {
    const declared = engine.findAddonCatalog(source.type, source.catalogId);
    const key = sourceKey(source);
    if (!declared || seen.has(key)) continue;
    seen.add(key);
    const catalog =
      findCatalog(engine, source.type, source.catalogId) ?? declared;
    // A catalog that requires a genre offers "None" for all of it.
    const genre = source.genre && source.genre !== 'None' ? source.genre : null;
    const evidence = await cachedEvidence(engine.getUserData(), catalog);
    parts.push({
      source,
      name:
        source.name || (genre ? `${catalog.name} · ${genre}` : catalog.name),
      kind: viewCollectionType(catalog, evidence?.types ?? []),
    });
  }
  return parts;
}

/** Without a source, the collection's listed titles. */
export function collectionPart(
  block: CollectionBlock,
  source?: SourceRef
): CollectionBlock | null {
  if (!source)
    return { items: block.items?.filter((entry) => !entry.collection) };
  const found = block.sources?.find((s) => sourceKey(s) === sourceKey(source));
  return found ? { sources: [found] } : null;
}

/**
 * A page of a collection's members: listed items, then its sources in the
 * order it asks for, a title kept where it first appears.
 */
export async function collectionMembers(
  engine: AIOStreams,
  meta: Pick<Meta, 'collection'>,
  opts: MemberOptions
): Promise<CatalogPage> {
  const seen = new Set<string>();
  const listed = ((meta.collection?.items ?? []) as MetaPreview[]).filter(
    (entry) => {
      const key = `${entry.type}|${entry.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }
  );
  const kept = opts.select ? await opts.select(listed) : listed;
  const sources = meta.collection?.sources ?? [];
  const merge = meta.collection?.merge;
  const page =
    (merge === 'interleaved' || merge === 'alternating') &&
    !opts.collectionsOnly
      ? await mixedMembers(
          engine,
          sources,
          kept,
          seen,
          merge === 'alternating' ? ALTERNATE_RUN : 1,
          opts
        )
      : await membersInTurn(engine, sources, kept, seen, opts);
  if (!meta.collection?.shuffle) return page;
  const held = Math.floor(Date.now() / SHUFFLE_HOLD_MS);
  return {
    ...page,
    items: shuffled(
      page.items,
      `${opts.cursorKey ?? ''}|${opts.startIndex}|${held}`
    ),
  };
}

async function sourceCatalog(
  engine: AIOStreams,
  source: CollectionSource,
  walked: Set<string>,
  opts: MemberOptions
) {
  const catalog = engine.findAddonCatalog(source.type, source.catalogId);
  const key = sourceKey(source);
  // A repeated source adds nothing and would share the first one's cursor.
  if (!catalog || walked.has(key)) return null;
  walked.add(key);
  const narrowed =
    !!opts.kinds &&
    !(opts.kinds.includes('movie') && opts.kinds.includes('series'));
  if (narrowed || opts.collectionsOnly) {
    const held = await catalogKinds(engine, catalog);
    if (narrowed && held && !held.some((k) => opts.kinds!.includes(k)))
      return null;
    if (
      opts.collectionsOnly &&
      !(await catalogHasCollections(engine.getUserData(), catalog))
    )
      return null;
  }
  return catalog;
}

/** Each source in turn, read once those before it end. */
async function membersInTurn(
  engine: AIOStreams,
  sources: CollectionSource[],
  kept: MetaPreview[],
  seen: Set<string>,
  opts: MemberOptions
): Promise<CatalogPage> {
  const want = opts.startIndex + opts.limit;
  const out = kept.slice(opts.startIndex, want);
  let offset = kept.length;
  const walked = new Set<string>();
  for (const source of sources) {
    if (opts.signal?.aborted) break;
    if (!opts.exactTotal && offset >= want)
      return {
        items: out,
        total: offset + opts.limit,
        hasMore: true,
        keys: [],
      };
    const catalog = await sourceCatalog(engine, source, walked, opts);
    if (!catalog) continue;
    const start = Math.max(0, opts.startIndex - offset);
    const page = await getCatalogPage(engine, catalog, {
      startIndex: start,
      limit: Math.max(0, want - offset - start),
      genre: source.genre ?? undefined,
      exactTotal: opts.exactTotal,
      select: opts.select,
      cursorKey: opts.cursorKey,
      exclude: seen,
      signal: opts.signal,
    }).catch(() => null);
    if (!page) continue;
    out.push(...page.items);
    if (page.hasMore)
      return {
        items: out,
        total: offset + page.total,
        hasMore: true,
        keys: [],
      };
    offset += page.total;
    for (const key of page.keys) seen.add(key);
  }
  return { items: out, total: offset, hasMore: false, keys: [...seen] };
}

interface Lane {
  catalog: Catalog;
  genre?: string;
  items: MetaPreview[];
  at: number;
  more: boolean;
}

/** Each source is read from its start every time, which its cached pages keep cheap. */
async function mixedMembers(
  engine: AIOStreams,
  sources: CollectionSource[],
  kept: MetaPreview[],
  seen: Set<string>,
  run: number,
  opts: MemberOptions
): Promise<CatalogPage> {
  const walked = new Set<string>();
  const lanes: Lane[] = [];
  for (const source of sources) {
    const catalog = await sourceCatalog(engine, source, walked, opts);
    if (catalog)
      lanes.push({
        catalog,
        genre: source.genre ?? undefined,
        items: [],
        at: 0,
        more: true,
      });
  }
  if (lanes.length < 2) return membersInTurn(engine, sources, kept, seen, opts);

  const end = opts.startIndex + opts.limit;
  const target = opts.exactTotal ? Infinity : end;
  const out = [...kept];
  const share = () =>
    Math.max(run, Math.ceil((target - out.length) / lanes.length));
  const read = async (lane: Lane, count: number) => {
    const page = await getCatalogPage(engine, lane.catalog, {
      startIndex: lane.items.length,
      limit: count,
      genre: lane.genre,
      exactTotal: opts.exactTotal,
      select: opts.select,
      cursorKey: opts.cursorKey && `${opts.cursorKey}|mixed`,
      signal: opts.signal,
    }).catch(() => null);
    lane.items.push(...(page?.items ?? []));
    lane.more = !!page?.hasMore && !!page.items.length;
  };
  const drained = (lane: Lane) => lane.at >= lane.items.length && !lane.more;

  await Promise.all(lanes.map((lane) => read(lane, share())));
  let turn = 0;
  let taken = 0;
  const pass = () => {
    turn = (turn + 1) % lanes.length;
    taken = 0;
  };
  while (
    out.length < target &&
    !opts.signal?.aborted &&
    !lanes.every(drained)
  ) {
    const lane = lanes[turn];
    if (lane.at >= lane.items.length) {
      if (lane.more) await read(lane, share());
      else pass();
      continue;
    }
    const item = lane.items[lane.at++];
    if (++taken === run) pass();
    const key = `${item.type}|${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  const done = lanes.every(drained);
  return {
    items: out.slice(opts.startIndex, end),
    total: done ? out.length : out.length + opts.limit,
    hasMore: !done,
    keys: done ? [...seen] : [],
  };
}

/** What a sweep learned about a catalog. */
interface ViewEvidence {
  /** Entry types on its first page; `collection` stands in for a collection. */
  types: string[];
  /** Of those, the types whose metas play on their own. */
  leaves: string[];
}

const viewEvidenceCache = Cache.getInstance<string, ViewEvidence>(
  'jellyfin-view-evidence',
  20_000
);
/* The answer is a property of the type, so catalogs sharing one only pay once. */
const leafTypeCache = Cache.getInstance<string, boolean>(
  'jellyfin-leaf-type',
  20_000
);
/** Probes in flight, so one sweep asks about a type once. */
const probing = new Map<string, Promise<boolean>>();
const VIEW_TYPE_TTL = 24 * 60 * 60;
const SNIFF_CONCURRENCY = 4;
/** Metas read per unknown type before its entries are called leaves. */
const LEAF_SAMPLES = 3;
/** Types whose structure the protocol already fixes, so never sampled. */
const STRUCTURED_TYPES = new Set(['movie', 'series', 'anime']);
/** Keys in flight, so a burst of view requests starts one sweep, not many. */
const sniffing = new Set<string>();

function viewTypeKey(userData: UserData, catalog: Catalog): string {
  return `${userScopeKey(userData)}|${catalogKey(catalog)}`;
}

/**
 * Whether every sampled meta of this type plays on its own. One catalog can
 * hold both shapes, so a single sample that opens a video list settles it.
 */
async function probeType(
  engine: AIOStreams,
  type: string,
  samples: MetaPreview[]
): Promise<boolean> {
  if (!samples.length) return false;
  for (const sample of samples) {
    const meta = (await engine.getMeta(type, sample.id)).data;
    // Nothing to open, so the entry is the video.
    if (!meta) continue;
    if (meta.videos?.length && !hasProgrammeVideos(meta)) return false;
  }
  return true;
}

async function typeIsLeaf(
  engine: AIOStreams,
  userData: UserData,
  type: string,
  samples: MetaPreview[]
): Promise<boolean> {
  const key = `${userScopeKey(userData)}|${type}`;
  const known = await leafTypeCache.get(key).catch(() => undefined);
  if (known !== undefined) return known;
  let pending = probing.get(key);
  if (!pending) {
    pending = probeType(engine, type, samples).finally(() =>
      probing.delete(key)
    );
    probing.set(key, pending);
  }
  const leaf = await pending;
  await leafTypeCache.set(key, leaf, VIEW_TYPE_TTL).catch(() => undefined);
  return leaf;
}

async function sniffEntryTypes(
  engine: AIOStreams,
  userData: UserData,
  key: string,
  catalog: Catalog,
  background = false
): Promise<void> {
  try {
    const page = await getCatalogPage(engine, catalog, {
      startIndex: 0,
      limit: 20,
      singlePage: true,
      background,
    });
    const types = [
      ...new Set(
        page.items
          .map((m) => (m.collection ? COLLECTION_ENTRY : m.type))
          .filter(Boolean)
      ),
    ];
    const leaves: string[] = [];
    for (const type of types) {
      if (type === COLLECTION_ENTRY || STRUCTURED_TYPES.has(type)) continue;
      const samples = page.items
        .filter((m) => !m.collection && m.type === type)
        .slice(0, LEAF_SAMPLES);
      if (await typeIsLeaf(engine, userData, type, samples)) leaves.push(type);
    }
    await viewEvidenceCache.set(key, { types, leaves }, VIEW_TYPE_TTL);
  } catch (error) {
    // Left uncached so the next sweep retries instead of holding a failure.
    logger.debug(
      {
        catalog: catalogKey(catalog),
        err: error instanceof Error ? error.message : String(error),
      },
      'could not sniff catalog entry types'
    );
  }
}

/**
 * Sniffs the catalogs a view list had to guess at, for the next request to use.
 * Never awaited: a cold upstream takes tens of seconds over every catalog.
 */
function scheduleSniff(
  engine: AIOStreams,
  userData: UserData,
  pending: { key: string; catalog: Catalog }[]
): void {
  const todo = pending.filter((p) => !sniffing.has(p.key));
  if (!todo.length) return;
  for (const p of todo) sniffing.add(p.key);
  let cursor = 0;
  const worker = async () => {
    while (cursor < todo.length) {
      const { key, catalog } = todo[cursor++];
      await sniffEntryTypes(engine, userData, key, catalog, true);
      sniffing.delete(key);
    }
  };
  void Promise.all(
    Array.from({ length: Math.min(SNIFF_CONCURRENCY, todo.length) }, worker)
  ).catch(() => undefined);
}

/** Stands in for a sniffed entry's type when the entry is a collection. */
const COLLECTION_ENTRY = 'collection';

export type ViewKind = CollectionType | 'mixed';

export function collectionTypeFor(
  catalog: Catalog,
  entryTypes: string[]
): ViewKind {
  const playable = [...new Set(entryTypes)];
  const boxsets = /collection/i.test(
    `${catalog.type} ${catalog.id} ${catalog.name}`
  );
  if (playable.length) {
    if (playable.every((t) => t === COLLECTION_ENTRY)) return 'boxsets';
    if (playable.every((t) => t === 'movie' || t === COLLECTION_ENTRY))
      return boxsets ? 'boxsets' : 'movies';
    if (playable.every((t) => t === 'series' || t === 'anime'))
      return 'tvshows';
    // Both kinds: fall through to the declared type, since a client may drop a
    // library with no CollectionType rather than browse it as mixed.
  }
  if (boxsets) return 'boxsets';
  switch (catalog.type) {
    case 'movie':
      return 'movies';
    case 'series':
    case 'anime':
      return 'tvshows';
    default:
      return 'mixed';
  }
}

/** The view's `CollectionType`, absent when the catalog is not one kind. */
export function viewCollectionType(
  catalog: Catalog,
  entryTypes: string[]
): CollectionType | undefined {
  const kind = collectionTypeFor(catalog, entryTypes);
  return kind === 'mixed' ? undefined : kind;
}

export interface ViewEntry {
  id: string;
  catalog: Catalog;
  collectionType?: CollectionType;
}

export async function listViews(
  engine: AIOStreams,
  userData: UserData
): Promise<ViewEntry[]> {
  const catalogs = exposedCatalogs(engine)
    .filter((c) => !isLiveCatalog(c))
    .slice(0, libraryLimit());
  const sniffed = await cachedEvidences(userData, catalogs);

  const pending: { key: string; catalog: Catalog }[] = [];
  const out: ViewEntry[] = [];
  for (const [i, catalog] of catalogs.entries()) {
    const evidence = sniffed[i];
    if (!evidence)
      pending.push({ key: viewTypeKey(userData, catalog), catalog });
    const kind = collectionTypeFor(catalog, evidence?.types ?? []);
    out.push({
      id: viewId(catalog.type, catalog.id),
      catalog,
      collectionType: kind === 'mixed' ? undefined : kind,
    });
  }
  scheduleSniff(engine, userData, pending);
  return out;
}

export function findCatalog(
  engine: AIOStreams,
  type: string,
  id: string
): Catalog | undefined {
  return ((engine.getCatalogs() ?? []) as Catalog[]).find(
    (c) => c.type === type && c.id === id
  );
}

export type ContentKind = 'movie' | 'series';

/** The kind an entry becomes as an item: a leaf plays, everything else opens. */
export function entryKind(
  preview: Pick<MetaPreview, 'id' | 'type' | 'collection'>,
  evidence?: LeafEvidence
): ContentKind {
  if (preview.collection) return 'movie';
  return isLeafEntry(preview, evidence) ? 'movie' : 'series';
}

function sniffedKind(type: string, leaves: string[]): ContentKind {
  return type === COLLECTION_ENTRY
    ? 'movie'
    : entryKind(
        { id: '', type },
        { decided: new Set([type]), leaves: new Set(leaves) }
      );
}

/** What a sweep already learned about each catalog; never a fresh fetch. */
async function cachedEvidences(
  userData: UserData,
  catalogs: Catalog[]
): Promise<(ViewEvidence | undefined)[]> {
  return viewEvidenceCache
    .getMany(catalogs.map((c) => viewTypeKey(userData, c)))
    .catch(() => []);
}

async function cachedEvidence(
  userData: UserData,
  catalog: Catalog
): Promise<ViewEvidence | undefined> {
  return (await cachedEvidences(userData, [catalog]))[0];
}

/** What the sweeps have decided across these catalogs. */
export async function leafEvidenceFor(
  userData: UserData,
  catalogs: Catalog[]
): Promise<Pick<LeafEvidence, 'decided' | 'leaves'>> {
  const evidence = await cachedEvidences(userData, catalogs);
  return {
    decided: new Set(evidence.flatMap((e) => e?.types ?? [])),
    leaves: new Set(evidence.flatMap((e) => e?.leaves ?? [])),
  };
}

/**
 * Until a sweep decides: an entry no addon in this configuration can open a
 * meta for is its own video, and a channel plays rather than opens.
 */
export function guessLeaf(
  entry: { id: string; type: string },
  canGetMeta: (type: string, id: string) => boolean
): boolean {
  if (entry.type === 'tv' || entry.type === 'channel') return true;
  return !canGetMeta(entry.type, entry.id);
}

export async function catalogHasCollections(
  userData: UserData,
  catalog: Catalog
): Promise<boolean> {
  const evidence = await cachedEvidence(userData, catalog);
  return !!evidence?.types.includes(COLLECTION_ENTRY);
}

/** The kinds a catalog is known to yield, from the entry types sniffed for its view. */
export async function knownCatalogKinds(
  userData: UserData,
  catalog: Catalog
): Promise<ContentKind[] | undefined> {
  const evidence = await cachedEvidence(userData, catalog);
  if (!evidence?.types.length) return undefined;
  return [
    ...new Set(evidence.types.map((t) => sniffedKind(t, evidence.leaves))),
  ];
}

/** As {@link knownCatalogKinds}, sniffing the catalog now when nothing is cached. */
async function catalogKinds(
  engine: AIOStreams,
  catalog: Catalog
): Promise<ContentKind[] | undefined> {
  const userData = engine.getUserData();
  if (!(await cachedEvidence(userData, catalog)))
    await sniffEntryTypes(
      engine,
      userData,
      viewTypeKey(userData, catalog),
      catalog
    );
  return knownCatalogKinds(userData, catalog);
}

export async function searchCatalogs(
  engine: AIOStreams,
  term: string,
  limit: number,
  kinds?: ContentKind[],
  userData?: UserData
): Promise<MetaPreview[]> {
  const wanted = kinds ? new Set(kinds) : null;
  if (wanted && !wanted.size) return [];
  const searchable = ((engine.getCatalogs() ?? []) as Catalog[]).filter(
    (c) => isSearchable(c) && c.type !== 'person'
  );
  const evidence = userData ? await cachedEvidences(userData, searchable) : [];
  const leafEvidence: LeafEvidence = {
    decided: new Set(evidence.flatMap((e) => e?.types ?? [])),
    leaves: new Set(evidence.flatMap((e) => e?.leaves ?? [])),
  };
  const catalogs = !wanted
    ? searchable
    : searchable.filter((c, i) => {
        const types = evidence[i]?.types;
        return (
          !types?.length ||
          types.some((t) => wanted.has(sniffedKind(t, evidence[i]!.leaves)))
        );
      });
  return searchEach(
    engine,
    catalogs,
    term,
    limit,
    (i) => !wanted || wanted.has(entryKind(i, leafEvidence))
  );
}

export function searchPersonCatalogs(
  engine: AIOStreams,
  term: string,
  limit: number
): Promise<MetaPreview[]> {
  return searchEach(
    engine,
    ((engine.getCatalogs() ?? []) as Catalog[]).filter(
      (c) => isSearchable(c) && c.type === 'person'
    ),
    term,
    limit
  );
}

async function searchEach(
  engine: AIOStreams,
  catalogs: Catalog[],
  term: string,
  limit: number,
  keep: (item: MetaPreview) => boolean = () => true
): Promise<MetaPreview[]> {
  if (!catalogs.length) return [];
  /*
   * One page per catalog, not a walk to `limit`: this already fans out across
   * every searchable catalog, and the interleave below fills `limit` from that
   * breadth instead.
   */
  const pool = pLimit(SEARCH_CONCURRENCY);
  const results = await Promise.allSettled(
    catalogs.map((c) =>
      pool(() =>
        getCatalogPage(engine, c, {
          startIndex: 0,
          limit,
          search: term,
          singlePage: true,
        })
      )
    )
  );
  const lists = results.map((r) =>
    r.status === 'fulfilled' ? r.value.items.filter(keep) : []
  );
  const seen = new Set<string>();
  const out: MetaPreview[] = [];
  for (let rank = 0; out.length < limit; rank++) {
    let drained = true;
    for (const list of lists) {
      if (rank >= list.length) continue;
      drained = false;
      const item = list[rank];
      const key = `${item.type}|${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= limit) break;
    }
    if (drained) break;
  }
  return out;
}
