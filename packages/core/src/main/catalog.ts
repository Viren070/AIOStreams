import {
  createLogger,
  getTimeTakenSincePoint,
  ExtrasParser,
  firstGenre,
  getSimpleTextHash,
  maskSensitiveInfo,
  userScopeKey,
} from '../utils/index.js';
import { Wrapper } from './wrapper.js';
import { config as appConfig } from '../config/index.js';
import { createPosterService } from '../poster/index.js';
import { getAddonName } from '../utils/general.js';
import { shuffled } from '../utils/shuffle.js';
import type {
  MetaPreview,
  MergedCatalog,
  Meta,
  Preset,
  CatalogModification,
} from '../db/schemas.js';
import type { Addon, Manifest } from '../db/index.js';
import type { AIOStreamsContext, AIOStreamsResponse } from './types.js';
import {
  shuffleCache,
  shuffleAllCache,
  mergedCatalogCache,
  type MergedCatalogSkipState,
} from './caches.js';

const logger = createLogger('core');

const DISCOVER_LINK =
  /^stremio:\/\/\/discover\/([^/]+)\/([^/]+)\/([^?]+)(\?.*)?$/;

function convertDiscoverDeepLinks(
  ctx: Pick<AIOStreamsContext, 'addons' | 'manifests' | 'manifestUrl'>,
  items: Meta['links']
): Meta['links'] {
  if (!items) {
    return items;
  }
  return items.map((link) => {
    const match = DISCOVER_LINK.exec(link.url);
    if (!match) return link;
    const [, transportUrl, type, catalogId, query = ''] = match;
    try {
      const addon = findCatalogOwner(
        ctx,
        new URL(decodeURIComponent(transportUrl)),
        decodeURIComponent(type),
        decodeURIComponent(catalogId)
      );
      if (addon) {
        return {
          ...link,
          url: `stremio:///discover/${encodeURIComponent(ctx.manifestUrl)}/${type}/${addon.instanceId}.${catalogId}${query}`,
        };
      }
    } catch {}
    return link;
  });
}

/**
 * Of the addons serving the catalog, the one best matching the linked
 * manifest.
 */
function findCatalogOwner(
  ctx: Pick<AIOStreamsContext, 'addons' | 'manifests'>,
  target: URL,
  type: string,
  catalogId: string
): Addon | undefined {
  const owners = ctx.addons.filter(
    (a) =>
      a.instanceId &&
      ctx.manifests[a.instanceId]?.catalogs.some(
        (c) => c.id === catalogId && c.type === type
      )
  );
  let best: Addon | undefined;
  let bestScore = 0;
  for (const addon of owners) {
    let url: URL;
    try {
      url = new URL(addon.manifestUrl);
    } catch {
      continue;
    }
    const score =
      (url.pathname === target.pathname ? 2 : 0) +
      (url.hostname === target.hostname ? 1 : 0);
    if (score > bestScore) {
      best = addon;
      bestScore = score;
    }
  }
  return best ?? (owners.length === 1 ? owners[0] : undefined);
}

/** Names collection sources `<instanceId>.<catalogId>`, dropping addons this configuration lacks. */
export function withQualifiedCollection<T extends MetaPreview>(
  ctx: Pick<AIOStreamsContext, 'addons' | 'manifests'>,
  instanceId: string,
  item: T
): T {
  if (!item.collection?.sources?.length) return item;
  const ownerOf = (addonId: string | null | undefined) => {
    if (!addonId) return instanceId;
    const url = addonId.replace(/\/manifest\.json$/, '');
    return ctx.addons.find(
      (a) =>
        a.instanceId &&
        (ctx.manifests[a.instanceId]?.id === addonId ||
          a.manifestUrl.replace(/\/manifest\.json$/, '') === url)
    )?.instanceId;
  };
  const sources = item.collection.sources.flatMap((source) => {
    const owner = ownerOf(source.addonId);
    return owner
      ? [
          {
            type: source.type,
            catalogId: `${owner}.${source.catalogId}`,
            genre: source.genre,
            name: source.name,
          },
        ]
      : [];
  });
  // A copy: the addon's response may be the cached object itself.
  return { ...item, collection: { ...item.collection, sources } };
}

export async function fetchRawCatalogItems(
  ctx: AIOStreamsContext,
  addonInstanceId: string,
  catalogId: string,
  type: string,
  parsedExtras?: ExtrasParser
): Promise<{
  success: boolean;
  items: MetaPreview[];
  error?: { title: string; description: string };
}> {
  const addon = ctx.addons.find((a) => a.instanceId === addonInstanceId);

  if (!addon) {
    const initError = (
      ctx.addonInitialisationErrors as { addon: Preset; error: string }[]
    ).find((e) => addonInstanceId.startsWith(e.addon.instanceId || ''));
    if (initError) {
      return {
        success: false,
        items: [],
        error: {
          title: `[❌] ${initError.error}`,
          description: `Addon ${addonInstanceId} failed to initialise. Try reinstalling/disabling/uninstalling the addon.`,
        },
      };
    }
    return {
      success: false,
      items: [],
      error: {
        title: `Addon ${addonInstanceId} not found. Try reinstalling the addon.`,
        description: 'Addon not found',
      },
    };
  }

  // Check for type override in modifications
  let actualType = type;
  const modification = ctx.userData.catalogModifications?.find(
    (mod) =>
      mod.id === `${addonInstanceId}.${catalogId}` &&
      (mod.type === type || mod.overrideType === type)
  );
  if (modification?.overrideType) {
    actualType = modification.type;
  }

  const genreExtra = getCatalogExtras(
    ctx,
    addonInstanceId,
    catalogId,
    actualType
  )?.find((e) => e.name === 'genre');
  if (genreExtra?.isRequired && !parsedExtras?.genre && !parsedExtras?.search) {
    parsedExtras = new ExtrasParser(parsedExtras?.toString());
    parsedExtras.genre = firstGenre(genreExtra);
  }
  if (parsedExtras?.genre === 'None') {
    parsedExtras.genre = undefined;
  }
  const extrasString = parsedExtras?.toString();

  try {
    const start = Date.now();
    const catalog = await new Wrapper(addon).getCatalog(
      actualType,
      catalogId,
      extrasString
    );
    logger.debug(
      {
        addon: addon.name,
        catalogId,
        type: actualType,
        took: getTimeTakenSincePoint(start),
      },
      'received catalog'
    );
    return {
      success: true,
      items: catalog.map((item) =>
        withQualifiedCollection(ctx, addonInstanceId, item)
      ),
    };
  } catch (error) {
    return {
      success: false,
      items: [],
      error: {
        title: `[❌] ${addon.name}`,
        description: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

/**
 * Gets the extras configuration for a specific catalog from an addon's manifest.
 * Used to determine what extras (search, genre, etc.) a catalog supports.
 */
export function getCatalogExtras(
  ctx: Pick<AIOStreamsContext, 'manifests'>,
  addonInstanceId: string,
  catalogId: string,
  catalogType: string
): Manifest['catalogs'][number]['extra'] | undefined {
  const manifest = ctx.manifests[addonInstanceId];
  if (!manifest) return undefined;

  const catalog = manifest.catalogs?.find(
    (c) => c.id === catalogId && c.type === catalogType
  );
  return catalog?.extra;
}

/**
 * Applies poster modifications to copies of the items, as requests for other
 * users can hold the same ones.
 */
export async function applyPosterModifications<T extends MetaPreview>(
  ctx: AIOStreamsContext,
  items: T[],
  type: string,
  applyPosterService: boolean = true
): Promise<T[]> {
  const posterApi = applyPosterService
    ? createPosterService(ctx.userData)
    : null;

  return Promise.all(
    items.map(async (original) => {
      const item = { ...original };
      if (posterApi && item.poster) {
        let posterUrl = item.poster;
        if (posterApi.isPosterFromThisService(posterUrl)) {
          // already a poster from this service, do nothing
        } else if (ctx.userData.usePosterRedirectApi) {
          const itemId = (item as any).imdb_id || item.id;
          posterUrl = posterApi.buildRedirectUrl(itemId, type, item.poster);
        } else {
          const servicePosterUrl = await posterApi.getPosterUrl(
            type,
            (item as any).imdb_id || item.id,
            false
          );
          if (servicePosterUrl) {
            posterUrl = servicePosterUrl;
          }
        }
        item.poster = posterUrl;
      }

      if (item.links) {
        item.links = convertDiscoverDeepLinks(ctx, item.links);
      }
      return item;
    })
  );
}

/**
 * Applies catalog modifications like shuffle, reverse, poster service, etc.
 * Used by getCatalog for standalone catalogs and getMergedCatalog for source catalogs.
 */
export async function applyCatalogModifications(
  ctx: AIOStreamsContext,
  items: MetaPreview[],
  catalogId: string,
  type: string,
  parsedExtras?: ExtrasParser,
  shuffleCacheKey?: string,
  options?: { skipShuffle?: boolean }
): Promise<MetaPreview[]> {
  let catalog = [...items];
  const isSearch = parsedExtras?.search;

  const modification = ctx.userData.catalogModifications?.find(
    (mod) =>
      mod.id === catalogId && (mod.type === type || mod.overrideType === type)
  );
  const applyShuffle =
    modification?.shuffle &&
    !isSearch &&
    shuffleCacheKey &&
    !options?.skipShuffle;
  const applyReverse =
    !applyShuffle &&
    modification?.reverse &&
    !isSearch &&
    !options?.skipShuffle;

  logger.debug(
    {
      catalogId,
      type,
      modificationFound: !!modification,
      shuffle: !!applyShuffle,
      reverse: !!applyReverse,
    },
    'applying catalog modifications'
  );

  if (applyShuffle) {
    const cachedShuffle = await shuffleCache.get(shuffleCacheKey);
    if (cachedShuffle) {
      catalog = cachedShuffle;
    } else {
      catalog = shuffled(catalog);
      if (modification.persistShuffleFor) {
        await shuffleCache.set(
          shuffleCacheKey,
          catalog,
          modification.persistShuffleFor * 3600
        );
      }
    }
  } else if (applyReverse) {
    catalog = catalog.reverse();
  }

  const applyPosterService = modification?.usePosterService === true;
  catalog = await applyPosterModifications(
    ctx,
    catalog,
    type,
    applyPosterService
  );

  return catalog;
}

/**
 * Extracts a year from releaseInfo which can be a number (year) or string (year or year-year range).
 * For ranges like "2020-2024", returns the first year.
 */
function extractYear(releaseInfo: number | string | undefined | null): number {
  if (releaseInfo === undefined || releaseInfo === null) return 0;
  if (typeof releaseInfo === 'number') return releaseInfo;
  const match = String(releaseInfo).match(/^(\d{4})/);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Applies merge method to combine items from multiple source catalogs.
 */
function applyMergeMethod(
  itemsBySource: MetaPreview[][],
  method?: MergedCatalog['mergeMethod']
): MetaPreview[] {
  const mergeMethod = method || 'sequential';

  switch (mergeMethod) {
    case 'interleave': {
      const result: MetaPreview[] = [];
      const maxLength = Math.max(0, ...itemsBySource.map((arr) => arr.length));
      for (let i = 0; i < maxLength; i++) {
        for (const sourceItems of itemsBySource) {
          if (i < sourceItems.length) {
            result.push(sourceItems[i]);
          }
        }
      }
      return result;
    }

    case 'imdbRating': {
      const allItems = itemsBySource.flat();
      return allItems.sort((a, b) => {
        const ratingA = parseFloat(a.imdbRating?.toString() ?? '0');
        const ratingB = parseFloat(b.imdbRating?.toString() ?? '0');
        if (isNaN(ratingA) && isNaN(ratingB)) return 0;
        if (isNaN(ratingA)) return 1;
        if (isNaN(ratingB)) return -1;
        return ratingB - ratingA;
      });
    }

    case 'releaseDateAsc': {
      const allItems = itemsBySource.flat();
      return allItems.sort(
        (a, b) => extractYear(a.releaseInfo) - extractYear(b.releaseInfo)
      );
    }

    case 'releaseDateDesc': {
      const allItems = itemsBySource.flat();
      return allItems.sort(
        (a, b) => extractYear(b.releaseInfo) - extractYear(a.releaseInfo)
      );
    }

    case 'sequential':
    default:
      return itemsBySource.flat();
  }
}

function deduplicateMergedCatalog(
  items: MetaPreview[],
  methods?: ('id' | 'title')[]
): MetaPreview[] {
  if (!methods || methods.length === 0) {
    return items;
  }

  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  return items.filter((item) => {
    const itemIds = [item.id, (item as any).imdb_id].filter(Boolean);
    const title = (item.name || item.id).toLowerCase();

    const isDuplicateById =
      methods.includes('id') && itemIds.some((id) => seenIds.has(id));
    const isDuplicateByTitle =
      methods.includes('title') && seenTitles.has(title);

    if (isDuplicateById || isDuplicateByTitle) {
      return false;
    }

    itemIds.forEach((id) => seenIds.add(id));
    seenTitles.add(title);
    return true;
  });
}

export async function getMergedCatalog(
  ctx: AIOStreamsContext,
  type: string,
  id: string,
  extras?: string,
  options?: GetCatalogOptions
): Promise<AIOStreamsResponse<MetaPreview[]>> {
  const start = Date.now();
  const mergedCatalog = ctx.userData.mergedCatalogs?.find((mc) => mc.id === id);

  if (!mergedCatalog) {
    logger.error({ id }, 'merged catalog not found');
    return {
      success: false,
      data: [],
      errors: [
        {
          title: `Merged catalog ${id} not found`,
          description: 'Try reinstalling the addon.',
        },
      ],
    };
  }

  if (mergedCatalog.type !== type) {
    logger.error(
      { id, expected: mergedCatalog.type, got: type },
      'merged catalog type mismatch'
    );
    return {
      success: false,
      data: [],
      errors: [
        {
          title: `Type mismatch for merged catalog ${id}`,
          description: `Expected ${mergedCatalog.type}, got ${type}`,
        },
      ],
    };
  }

  const parsedExtras = new ExtrasParser(extras);
  const requestedSkip = parsedExtras.skip || 0;
  const requestedGenre = parsedExtras.genre;
  // A source asked for an extra it doesn't declare ignores it and lists its usual items.
  const mustDeclare = parsedExtras
    .names()
    .filter((name) => name !== 'skip' && name !== 'genre');

  const extrasForCacheKey = new ExtrasParser(extras);
  extrasForCacheKey.skip = undefined;
  const extrasCacheKeyPart = extrasForCacheKey.toString();

  const configHash = getSimpleTextHash(
    JSON.stringify({
      catalogIds: mergedCatalog.catalogIds,
      deduplicationMethods: mergedCatalog.deduplicationMethods,
      mergeMethod: mergedCatalog.mergeMethod,
    })
  );
  const baseCacheKey = `${id}-${userScopeKey(ctx.userData)}-${configHash}${extrasCacheKeyPart ? `-${extrasCacheKeyPart}` : ''}`;
  const skipCacheKey = `${baseCacheKey}-skip=${requestedSkip}`;

  let skipState: MergedCatalogSkipState | undefined;

  if (requestedSkip === 0) {
    skipState = { sourceSkips: {} };
    for (const encodedCatalogId of mergedCatalog.catalogIds) {
      skipState.sourceSkips[encodedCatalogId] = 0;
    }
  } else {
    skipState = await mergedCatalogCache.get(skipCacheKey);
    if (!skipState) {
      logger.warn(
        { id, skip: requestedSkip },
        'no cached skip state for merged catalog — cache may have expired or skip is invalid'
      );
      return { success: true, data: [], errors: [] };
    }
  }

  const nextSourceSkips: Record<string, number> = {
    ...skipState.sourceSkips,
  };

  const fetchPromises = mergedCatalog.catalogIds.map(
    async (encodedCatalogId: string) => {
      logger.debug({ encodedCatalogId }, 'handling merged catalog source');
      const params = new URLSearchParams(encodedCatalogId);
      const catalogId = params.get('id');
      const catalogType = params.get('type');
      if (!catalogId || !catalogType) {
        return {
          encodedCatalogId,
          items: [],
          fetched: 0,
          success: false,
          skipped: false,
        };
      }

      const addonInstanceId = catalogId.split('.', 2)[0];
      const actualCatalogId = catalogId.split('.').slice(1).join('.');

      const catalogExtras = getCatalogExtras(
        ctx,
        addonInstanceId,
        actualCatalogId,
        catalogType
      );

      const unsupported = mustDeclare.find(
        (name) => !catalogExtras?.some((e) => e.name === name)
      );
      if (unsupported) {
        logger.debug(
          { encodedCatalogId, catalog: mergedCatalog.name, extra: unsupported },
          'skipping merged catalog source: extra not supported'
        );
        return {
          encodedCatalogId,
          items: [],
          fetched: 0,
          success: true,
          skipped: true,
        };
      }

      if (requestedGenre && requestedGenre !== 'None') {
        const genreExtra = catalogExtras?.find((e) => e.name === 'genre');
        if (!genreExtra) {
          logger.debug(
            { encodedCatalogId, catalog: mergedCatalog.name },
            'skipping merged catalog source: no genre extra support'
          );
          return {
            encodedCatalogId,
            items: [],
            fetched: 0,
            success: true,
            skipped: true,
          };
        }
        if (genreExtra.options && genreExtra.options.length > 0) {
          const hasGenre = genreExtra.options.some(
            (opt) => opt === requestedGenre || opt === null
          );
          if (!hasGenre) {
            logger.debug(
              {
                encodedCatalogId,
                catalog: mergedCatalog.name,
                genre: requestedGenre,
              },
              'skipping merged catalog source: genre not offered'
            );
            return {
              encodedCatalogId,
              items: [],
              fetched: 0,
              success: true,
              skipped: true,
            };
          }
        }
      }

      const sourceSkip = skipState!.sourceSkips[encodedCatalogId] || 0;
      const supportsSkip = catalogExtras?.some((e) => e.name === 'skip');

      if (!supportsSkip && sourceSkip > 0) {
        logger.debug(
          { encodedCatalogId, catalog: mergedCatalog.name },
          'skipping merged catalog source: no skip support and already exhausted'
        );
        return {
          encodedCatalogId,
          items: [],
          fetched: 0,
          success: true,
          skipped: true,
        };
      }

      const sourceExtras = new ExtrasParser(extras);
      if (supportsSkip) {
        sourceExtras.skip = sourceSkip > 0 ? sourceSkip : undefined;
      } else {
        sourceExtras.skip = undefined;
      }

      const requiredExtras = catalogExtras?.filter((e) => e.isRequired);
      if (requiredExtras && requiredExtras.length > 0) {
        for (const reqExtra of requiredExtras) {
          // fetchRawCatalogItems fills the genre, but not for a search.
          const fallback =
            reqExtra.name === 'genre' &&
            !sourceExtras.search &&
            firstGenre(reqExtra);
          if (!sourceExtras.has(reqExtra.name) && !fallback) {
            logger.debug(
              {
                encodedCatalogId,
                catalog: mergedCatalog.name,
                extra: reqExtra.name,
              },
              'skipping merged catalog source: missing required extra'
            );
            return {
              encodedCatalogId,
              items: [],
              fetched: 0,
              success: true,
              skipped: true,
            };
          }
        }
      }

      logger.debug(
        {
          encodedCatalogId,
          addonInstanceId,
          catalogType,
          extras: sourceExtras.toString(),
        },
        'fetching merged catalog source'
      );

      const result = await fetchRawCatalogItems(
        ctx,
        addonInstanceId,
        actualCatalogId,
        catalogType,
        sourceExtras
      );

      if (!result.success) {
        logger.warn(
          {
            encodedCatalogId,
            catalog: mergedCatalog.name,
            skip: requestedSkip,
            err: result.error
              ? maskSensitiveInfo(result.error.description || '')
              : 'unknown',
          },
          'failed to fetch merged catalog source'
        );
        return {
          encodedCatalogId,
          items: [],
          fetched: 0,
          success: false,
          skipped: false,
        };
      }

      return {
        encodedCatalogId,
        items: result.items,
        fetched: result.items.length,
        success: true,
        skipped: false,
      };
    }
  );

  logger.debug(
    {
      catalog: mergedCatalog.name,
      skip: requestedSkip,
      sources: fetchPromises.length,
    },
    'fetching merged catalog'
  );

  const fetchResults = await Promise.all(fetchPromises);

  const nonSkippedResults = fetchResults.filter((r) => !r.skipped);
  const allFailed =
    nonSkippedResults.length > 0 && nonSkippedResults.every((r) => !r.success);
  if (allFailed) {
    logger.error(
      { catalog: mergedCatalog.name },
      'all sources failed for merged catalog'
    );
    return {
      success: false,
      data: [],
      errors: [
        {
          title: `All sources failed for merged catalog ${mergedCatalog.name}`,
          description:
            'Unable to fetch items from any source catalog. Please try again later.',
        },
      ],
    };
  }

  const itemsBySource: MetaPreview[][] = [];
  for (const { encodedCatalogId, items, fetched, skipped } of fetchResults) {
    if (skipped) continue;
    nextSourceSkips[encodedCatalogId] =
      (skipState.sourceSkips[encodedCatalogId] || 0) + fetched;
    itemsBySource.push(items);
  }

  let allItems: MetaPreview[] = applyMergeMethod(
    itemsBySource,
    mergedCatalog.mergeMethod
  );

  logger.debug(
    { catalog: mergedCatalog.name, count: allItems.length },
    'merged catalog items before deduplication'
  );

  allItems = deduplicateMergedCatalog(
    allItems,
    mergedCatalog.deduplicationMethods
  );

  const shuffleCacheKey = `${baseCacheKey}-skip=${requestedSkip}-shuffle`;

  allItems = await applyCatalogModifications(
    ctx,
    allItems,
    id,
    type,
    parsedExtras,
    shuffleCacheKey,
    { skipShuffle: options?.skipShuffle }
  );

  const nextSkip = requestedSkip + allItems.length;

  if (allItems.length > 0) {
    const nextSkipCacheKey = `${baseCacheKey}-skip=${nextSkip}`;
    await mergedCatalogCache.set(
      nextSkipCacheKey,
      { sourceSkips: nextSourceSkips },
      3600
    );
  }

  logger.debug(
    {
      catalog: mergedCatalog.name,
      count: allItems.length,
      skip: requestedSkip,
      nextSkip,
      took: getTimeTakenSincePoint(start),
    },
    'merged catalog complete'
  );

  return { success: true, data: allItems, errors: [] };
}

/**
 * Seed for a whole-catalog shuffle: same inputs, same permutation. The
 * bucket rolls over after `persistShuffleFor` hours (floored at one hour:
 * paging through a catalog needs one stable permutation, so zero cannot
 * mean "reshuffle on every request" here).
 */
export function shuffleAllSeed(
  type: string,
  actualCatalogId: string,
  extrasWithoutSkip: string,
  userScope: string,
  persistShuffleFor?: number
): string {
  const bucket = Math.floor(
    Date.now() / (Math.max(persistShuffleFor ?? 0, 1) * 3600_000)
  );
  return `${type}|${actualCatalogId}|${extrasWithoutSkip}|${userScope}|${bucket}`;
}

export interface WalkAllPagesResult {
  items: MetaPreview[];
  /** The upstream page size learned from the first page; 0 if none fetched. */
  pageSize: number;
  /** True when the walk stopped at the cap or a later page failed. */
  truncated: boolean;
  /** Set when a later page failed; the partial result must not be cached. */
  failed?: boolean;
  /** Set only when the first page failed; the caller falls back. */
  error?: { title: string; description: string };
}

/**
 * Walks an upstream catalog page by page (skip arithmetic, dedupe, stall
 * detection) and returns everything it holds, up to `cap` unique items.
 * `fetchPage` throws on failure: a first-page failure is fatal, a later one
 * returns what was collected so far.
 */
export async function walkAllPages(
  fetchPage: (skip: number) => Promise<MetaPreview[]>,
  cap: number
): Promise<WalkAllPagesResult> {
  const seen = new Set<string>();
  const items: MetaPreview[] = [];
  /** Appends unseen items; returns how many were new. */
  const collect = (page: MetaPreview[]): number => {
    let novel = 0;
    for (const item of page) {
      if (!item?.id) continue;
      const key = `${item.type}|${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      novel++;
      items.push(item);
    }
    return novel;
  };

  const first = await fetchPage(0).catch((error) => error);
  if (first instanceof Error) {
    return {
      items: [],
      pageSize: 0,
      truncated: false,
      error: { title: '[❌] Catalog', description: first.message },
    };
  }
  const pageSize = first.length;
  collect(first);
  if (items.length > cap) items.length = cap;
  if (!pageSize) return { items, pageSize: 0, truncated: false };
  if (items.length >= cap) return { items, pageSize, truncated: true };

  // Skip pages are independent, so once the first has shown the page size
  // the rest of the walk runs a few at a time.
  let skip = pageSize;
  let stalled = 0;
  while (true) {
    const batch = [0, 1, 2, 3].map((i) => skip + i * pageSize);
    const pages = await Promise.all(
      batch.map((s) => fetchPage(s).catch((error) => error))
    );
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      if (page instanceof Error) {
        // A later page failed: keep what was collected, do not pretend the
        // catalog ended here, and flag it so the partial result is not
        // cached as if it were the whole catalog.
        return { items, pageSize, truncated: true, failed: true };
      }
      if (!page.length) return { items, pageSize, truncated: false };
      const novel = collect(page);
      if (items.length > cap) items.length = cap;
      skip = batch[i] + page.length;
      // Consecutive pages of nothing but repeats mean skip stopped advancing.
      stalled = novel ? 0 : stalled + 1;
      if (stalled >= 3 || page.length < pageSize)
        return { items, pageSize, truncated: false };
      if (items.length >= cap) return { items, pageSize, truncated: true };
    }
  }
}

/**
 * Fetches an upstream catalog in full (up to the shuffle-all cap) through
 * the same path a single page takes, so addon lookup, type overrides and
 * required-genre defaulting apply identically.
 */
export async function fetchAllCatalogPages(
  ctx: AIOStreamsContext,
  addonInstanceId: string,
  catalogId: string,
  type: string,
  parsedExtras: ExtrasParser
): Promise<WalkAllPagesResult> {
  const cap = appConfig.catalogs.shuffleAllMaxItems || Infinity;
  const baseExtras = new ExtrasParser(parsedExtras.toString());
  return walkAllPages(async (skip) => {
    baseExtras.skip = skip;
    const result = await fetchRawCatalogItems(
      ctx,
      addonInstanceId,
      catalogId,
      type,
      baseExtras
    );
    if (!result.success) {
      throw new Error(
        result.error
          ? `${result.error.title}: ${result.error.description}`
          : 'catalog fetch failed'
      );
    }
    return result.items;
  }, cap);
}

/**
 * Serves one page of a `shuffleScope: 'all'` catalog from a single seeded
 * shuffle of the whole catalog. Returns null when the first page of the
 * whole-catalog fetch failed, so the caller falls back to the single-page
 * fetch. The cache key carries the seed (and its bucket), so changing
 * `persistShuffleFor` never serves a stale order.
 */
async function getCatalogShuffledAcrossAllPages(
  ctx: AIOStreamsContext,
  addonInstanceId: string,
  actualCatalogId: string,
  type: string,
  parsedExtras: ExtrasParser,
  modification: CatalogModification
): Promise<AIOStreamsResponse<MetaPreview[]> | null> {
  const requestedSkip = parsedExtras.skip || 0;
  const baseExtras = new ExtrasParser(parsedExtras.toString());
  baseExtras.skip = undefined;
  const extrasKey = baseExtras.toString();
  const scope = userScopeKey(ctx.userData);
  const seed = shuffleAllSeed(
    type,
    actualCatalogId,
    extrasKey,
    scope,
    modification.persistShuffleFor
  );
  const cacheKey = `shuffle-all:${type}-${addonInstanceId}.${actualCatalogId}-${extrasKey}-${scope}-${seed}`;

  let entry = await shuffleAllCache.get(cacheKey).catch(() => undefined);
  if (!entry) {
    const walked = await fetchAllCatalogPages(
      ctx,
      addonInstanceId,
      actualCatalogId,
      type,
      baseExtras
    );
    if (walked.error || walked.failed) return null;
    entry = {
      items: shuffled(walked.items, seed),
      pageSize: walked.pageSize,
    };
    const ttlHours = Math.max(modification.persistShuffleFor ?? 0, 1);
    await shuffleAllCache
      .set(cacheKey, entry, ttlHours * 3600)
      .catch(() => undefined);
  }

  const page = entry.items.slice(requestedSkip, requestedSkip + entry.pageSize);
  const catalog = await applyCatalogModifications(
    ctx,
    page,
    `${addonInstanceId}.${actualCatalogId}`,
    type,
    parsedExtras,
    undefined,
    { skipShuffle: true }
  );
  return { success: true, data: catalog, errors: [] };
}

export interface GetCatalogOptions {
  /** Skip shuffle/reverse modifications; the caller shuffles the aggregate. */
  skipShuffle?: boolean;
  /** Return fetch failures instead of converting skip failures to empty pages. */
  propagateErrors?: boolean;
  /** The caller wants one page only; never collect the whole catalog. */
  singlePage?: boolean;
}

export async function getCatalog(
  ctx: AIOStreamsContext,
  type: string,
  id: string,
  extras?: string,
  options?: GetCatalogOptions
): Promise<AIOStreamsResponse<MetaPreview[]>> {
  logger.debug({ type, id, extras }, 'handling catalog request');

  if (id.startsWith('aiostreams.merged.')) {
    return getMergedCatalog(ctx, type, id, extras, options);
  }

  const addonInstanceId = id.split('.', 2)[0];
  const actualCatalogId = id.split('.').slice(1).join('.');

  const parsedExtras = new ExtrasParser(extras);

  const modification = ctx.userData.catalogModifications?.find(
    (mod) => mod.id === id && (mod.type === type || mod.overrideType === type)
  );
  if (
    modification?.shuffle &&
    modification.shuffleScope === 'all' &&
    !parsedExtras.search &&
    !options?.skipShuffle &&
    !options?.singlePage
  ) {
    const global = await getCatalogShuffledAcrossAllPages(
      ctx,
      addonInstanceId,
      actualCatalogId,
      type,
      parsedExtras,
      modification
    );
    if (global) return global;
    // Fall through to the single-page fetch when the whole-catalog fetch
    // failed on the first page.
  }

  const result = await fetchRawCatalogItems(
    ctx,
    addonInstanceId,
    actualCatalogId,
    type,
    parsedExtras
  );

  if (!result.success) {
    if (extras && extras.includes('skip') && !options?.propagateErrors) {
      return { success: true, data: [], errors: [] };
    }
    return {
      success: false,
      data: [],
      errors: result.error ? [result.error] : [],
    };
  }

  const shuffleCacheKey = `${type}-${actualCatalogId}-${parsedExtras?.toString() || ''}-${userScopeKey(ctx.userData)}`;

  const catalog = await applyCatalogModifications(
    ctx,
    result.items,
    id,
    type,
    parsedExtras,
    shuffleCacheKey,
    { skipShuffle: options?.skipShuffle }
  );

  return { success: true, data: catalog, errors: [] };
}
