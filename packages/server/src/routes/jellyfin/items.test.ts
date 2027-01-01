import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MetaPreview } from '@aiostreams/core';

const { cachedHoldsCollectionsMock, isBoxsetEntryMock, buildContentItemMock } =
  vi.hoisted(() => ({
    cachedHoldsCollectionsMock: vi.fn(),
    isBoxsetEntryMock: vi.fn(
      (
        preview: { type: string; collection?: unknown },
        catalog?: { type: string; id: string; name?: string },
        holdsCollections?: boolean
      ) => {
        if (preview.collection) return true;
        if (!catalog) return false;
        const isBoxset =
          /^(collections?|boxsets?)$/i.test(catalog.type) ||
          /\bcollections?\b/i.test(catalog.id);
        if (!isBoxset || preview.type !== 'movie') return false;
        return holdsCollections !== false;
      }
    ),
    buildContentItemMock: vi.fn(
      (_build: unknown, preview: { id: string; name?: string; type: string }, opts: { boxset?: boolean }) => ({
        Id: preview.id,
        Name: preview.name ?? preview.id,
        Type: opts.boxset ? 'BoxSet' : preview.type === 'movie' ? 'Movie' : 'Series',
      })
    ),
  }));

vi.mock('../../middlewares/ratelimit.js', () => ({
  stremioStreamRateLimiter: {},
}));
vi.mock('./preferences.js', () => ({
  storedPreferences: vi.fn(),
}));
vi.mock('../../utils/static-errors.js', () => ({
  StaticFiles: {},
}));
vi.mock('./context.js', () => ({
  ANDROID_PLAYER_CLIENT: 'Jellyfin for Android',
}));
vi.mock('./resolve.js', () => ({
  getMeta: vi.fn(),
  maxVersionsFor: vi.fn(),
  resolveMarkerId: vi.fn(),
  resolvePlayback: vi.fn(),
}));

vi.mock('@aiostreams/core', () => ({
  Cache: { getInstance: () => ({ get: vi.fn(), set: vi.fn() }) },
  cachedHoldsCollections: cachedHoldsCollectionsMock,
  isBoxsetCatalog: (catalog?: { type: string; id: string }) =>
    !!catalog &&
    (/^(collections?|boxsets?)$/i.test(catalog.type) ||
      /\bcollections?\b/i.test(catalog.id)),
  isBoxsetEntry: isBoxsetEntryMock,
  isLeafEntry: () => true,
  buildContentItem: buildContentItemMock,
  descriptorOf: () => undefined,
  watchRowsFor: vi.fn(async () => new Map()),
  turnSpent: () => false,
  nextTurn: async () => {},
}));

import { itemsFromPreviews } from './items.js';
import type { JellyfinRequestContext } from './context.js';

function makeCtx(): JellyfinRequestContext {
  return {
    userData: {} as JellyfinRequestContext['userData'],
    watch: {} as JellyfinRequestContext['watch'],
    build: {
      serverId: 'srv-1',
      userId: 'user-1',
      uuid: 'uuid-1',
      listVersions: false,
      markUnaired: false,
    },
    leafEvidence: async () => ({
      decided: new Set<string>(),
      leaves: new Set<string>(),
    }),
  } as unknown as JellyfinRequestContext;
}

describe('itemsFromPreviews holdsCollections resolution', () => {
  const movieOnlyCollectionCatalog = {
    type: 'collection',
    id: '2f02e3b0.100-on-rottentomatoes-com-movie',
    name: 'Rotten Tomatoes 100% Fresh',
  };
  const regularMovieCatalog = {
    type: 'movie',
    id: 'tmdb.popular',
    name: 'Popular Movies',
  };
  const moviePreview: MetaPreview = {
    id: 'tt0111161',
    type: 'movie',
    name: 'The Shawshank Redemption',
  };

  beforeEach(() => {
    cachedHoldsCollectionsMock.mockReset();
    isBoxsetEntryMock.mockClear();
    buildContentItemMock.mockClear();
  });

  it('resolves cached false evidence when callers omit holdsCollections', async () => {
    cachedHoldsCollectionsMock.mockResolvedValueOnce(false);
    const items = await itemsFromPreviews(makeCtx(), [moviePreview], {
      parentId: 'view-1',
      catalog: movieOnlyCollectionCatalog,
    });

    expect(cachedHoldsCollectionsMock).toHaveBeenCalledTimes(1);
    expect(isBoxsetEntryMock).toHaveBeenCalledWith(
      moviePreview,
      movieOnlyCollectionCatalog,
      false
    );
    expect(items[0].Type).toBe('Movie');
  });

  it('resolves cached true evidence as BoxSet when callers omit holdsCollections', async () => {
    cachedHoldsCollectionsMock.mockResolvedValueOnce(true);
    const items = await itemsFromPreviews(makeCtx(), [moviePreview], {
      parentId: 'view-1',
      catalog: movieOnlyCollectionCatalog,
    });

    expect(cachedHoldsCollectionsMock).toHaveBeenCalledTimes(1);
    expect(isBoxsetEntryMock).toHaveBeenCalledWith(
      moviePreview,
      movieOnlyCollectionCatalog,
      true
    );
    expect(items[0].Type).toBe('BoxSet');
  });

  it('retains undefined (BoxSet default) when cached evidence is unavailable', async () => {
    cachedHoldsCollectionsMock.mockResolvedValueOnce(undefined);
    const items = await itemsFromPreviews(makeCtx(), [moviePreview], {
      parentId: 'view-1',
      catalog: movieOnlyCollectionCatalog,
    });

    expect(cachedHoldsCollectionsMock).toHaveBeenCalledTimes(1);
    expect(isBoxsetEntryMock).toHaveBeenCalledWith(
      moviePreview,
      movieOnlyCollectionCatalog,
      undefined
    );
    expect(items[0].Type).toBe('BoxSet');
  });

  it('preserves explicit holdsCollections: false without querying cache', async () => {
    const items = await itemsFromPreviews(makeCtx(), [moviePreview], {
      parentId: 'view-1',
      catalog: movieOnlyCollectionCatalog,
      holdsCollections: false,
    });

    expect(cachedHoldsCollectionsMock).not.toHaveBeenCalled();
    expect(isBoxsetEntryMock).toHaveBeenCalledWith(
      moviePreview,
      movieOnlyCollectionCatalog,
      false
    );
    expect(items[0].Type).toBe('Movie');
  });

  it('preserves explicit holdsCollections: undefined snapshot without querying cache', async () => {
    const items = await itemsFromPreviews(makeCtx(), [moviePreview], {
      parentId: 'view-1',
      catalog: movieOnlyCollectionCatalog,
      holdsCollections: undefined,
    });

    expect(cachedHoldsCollectionsMock).not.toHaveBeenCalled();
    expect(isBoxsetEntryMock).toHaveBeenCalledWith(
      moviePreview,
      movieOnlyCollectionCatalog,
      undefined
    );
    expect(items[0].Type).toBe('BoxSet');
  });

  it('does not query cache for non-boxset catalogs', async () => {
    const items = await itemsFromPreviews(makeCtx(), [moviePreview], {
      parentId: 'view-2',
      catalog: regularMovieCatalog,
    });

    expect(cachedHoldsCollectionsMock).not.toHaveBeenCalled();
    expect(items[0].Type).toBe('Movie');
  });
});
