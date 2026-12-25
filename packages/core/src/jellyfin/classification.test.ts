import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  collectionTypeFor,
  viewCollectionType,
  effectiveCatalogTypes,
  isBoxsetCatalog,
  isBoxsetEntry,
} from './classification.js';
import type { Catalog } from './dto.js';

describe('collectionTypeFor', () => {
  it('returns movies when sniffed entries are all movies even if catalog name has collection', () => {
    const catalog: Catalog = {
      type: 'movie',
      id: 'mdblist.criterion-collection',
      name: 'The Criterion Collection',
    };
    assert.equal(collectionTypeFor(catalog, ['movie']), 'movies');
    assert.equal(viewCollectionType(catalog, ['movie']), 'movies');
  });

  it('returns movies when sniffed entries are all movies even if catalog type is collection', () => {
    const catalog: Catalog = {
      type: 'collection',
      id: '2f02e3b0.100-on-rottentomatoes-com-movie',
      name: 'Rotten Tomatoes 100% Fresh',
    };
    assert.equal(collectionTypeFor(catalog, ['movie']), 'movies');
    assert.equal(viewCollectionType(catalog, ['movie']), 'movies');
  });

  it('returns boxsets when sniffed entries are pure collections', () => {
    const catalog: Catalog = {
      type: 'collections',
      id: 'ctmdb.popular',
      name: 'Popular Collections',
    };
    assert.equal(collectionTypeFor(catalog, ['collection']), 'boxsets');
    assert.equal(viewCollectionType(catalog, ['collection']), 'boxsets');
  });

  it('returns boxsets when entries include collection and catalog name matches collection', () => {
    const catalog: Catalog = {
      type: 'movie',
      id: 'ctmdb.featured',
      name: 'Featured Collections',
    };
    assert.equal(
      collectionTypeFor(catalog, ['movie', 'collection']),
      'boxsets'
    );
  });

  it('returns movies when entries include collection but catalog is not collection-named', () => {
    const catalog: Catalog = {
      type: 'movie',
      id: 'addon.top-rated',
      name: 'Top Rated',
    };
    assert.equal(collectionTypeFor(catalog, ['movie', 'collection']), 'movies');
  });

  it('returns tvshows when sniffed entries are series or anime', () => {
    const catalog: Catalog = {
      type: 'series',
      id: 'addon.shows',
      name: 'Anime & Series Collection',
    };
    assert.equal(collectionTypeFor(catalog, ['series']), 'tvshows');
    assert.equal(collectionTypeFor(catalog, ['anime']), 'tvshows');
  });

  it('preserves declared type when unsniffed and catalog is movie or series', () => {
    const movieCatalog: Catalog = {
      type: 'movie',
      id: 'addon.criterion',
      name: 'The Criterion Collection',
    };
    assert.equal(collectionTypeFor(movieCatalog, []), 'movies');

    const seriesCatalog: Catalog = {
      type: 'series',
      id: 'addon.boxset-series',
      name: 'Complete Series Collection',
    };
    assert.equal(collectionTypeFor(seriesCatalog, []), 'tvshows');
  });

  it('guesses boxsets when unsniffed for catalogs with collection in ID', () => {
    const idCollectionCatalog: Catalog = {
      type: 'other',
      id: 'addon.collections.list',
      name: 'Featured Lists',
    };
    assert.equal(collectionTypeFor(idCollectionCatalog, []), 'boxsets');
  });

  it('retains unrecognised entry types so mixed catalogs fall through to declared type', () => {
    const mixedCatalog: Catalog = {
      type: 'movie',
      id: 'addon.mixed',
      name: 'Mixed Content',
    };
    assert.equal(
      collectionTypeFor(mixedCatalog, ['movie', 'channel']),
      'movies'
    );
  });

  it('guesses boxsets when unsniffed only for declared collection types or non-standard catalogs', () => {
    const collectionCatalog: Catalog = {
      type: 'collection',
      id: 'addon.collections',
      name: 'Franchises',
    };
    assert.equal(collectionTypeFor(collectionCatalog, []), 'boxsets');
  });
});

describe('isBoxsetCatalog', () => {
  it('does not match catalogs solely due to "collection" in catalog name', () => {
    assert.equal(
      isBoxsetCatalog({
        type: 'movie',
        id: 'mdblist.criterion',
        name: 'The Criterion Collection',
      }),
      false
    );
    assert.equal(
      isBoxsetCatalog({
        type: 'movie',
        id: 'mdblist.top',
        name: "Palme d'Or Collection",
      }),
      false
    );
  });

  it('matches catalogs with declared collection or boxset types', () => {
    assert.equal(
      isBoxsetCatalog({
        type: 'collection',
        id: 'custom.id',
        name: 'Custom',
      }),
      true
    );
    assert.equal(
      isBoxsetCatalog({
        type: 'collections',
        id: 'custom.id',
        name: 'Custom',
      }),
      true
    );
    assert.equal(
      isBoxsetCatalog({
        type: 'boxsets',
        id: 'custom.id',
        name: 'Custom',
      }),
      true
    );
  });

  it('matches catalogs with collection in the catalog id', () => {
    assert.equal(
      isBoxsetCatalog({
        type: 'movie',
        id: 'tmdb.collections.popular',
        name: 'Popular Movies',
      }),
      true
    );
  });

  it('returns false for undefined catalog', () => {
    assert.equal(isBoxsetCatalog(undefined), false);
  });
});

describe('isBoxsetEntry', () => {
  it('returns true when preview has a collection property', () => {
    assert.equal(
      isBoxsetEntry({ type: 'movie', collection: { id: 'c1' } }),
      true
    );
  });

  it('returns false for plain movies in catalogs named "collection"', () => {
    const catalog = {
      type: 'movie',
      id: 'mdblist.123',
      name: 'The Criterion Collection',
    };
    assert.equal(isBoxsetEntry({ type: 'movie' }, catalog), false);
  });

  it('returns true for movies in genuine boxset catalogs when unsniffed or holdsCollections is true', () => {
    const catalog = {
      type: 'collections',
      id: 'tmdb.collections',
      name: 'Franchises',
    };
    assert.equal(isBoxsetEntry({ type: 'movie' }, catalog), true);
    assert.equal(isBoxsetEntry({ type: 'movie' }, catalog, true), true);
  });

  it('returns false for movies in boxset catalogs when holdsCollections is false', () => {
    const catalog = {
      type: 'collections',
      id: 'tmdb.collections',
      name: 'Franchises',
    };
    assert.equal(isBoxsetEntry({ type: 'movie' }, catalog, false), false);
  });
});

describe('effectiveCatalogTypes', () => {
  const boxsetOnly = new Set(['boxset']);

  it('allows movies and boxsets while excluding series for boxset catalogs with holdsCollections === false', () => {
    const result = effectiveCatalogTypes(
      boxsetOnly,
      {
        type: 'collection',
        id: 'mdblist.mixed',
        name: 'Mixed List',
      },
      false
    );
    assert.ok(result);
    assert.equal(result.has('movie'), true);
    assert.equal(result.has('boxset'), true);
    assert.equal(result.has('series'), false);
  });

  it('also widens legacy collection-named movie catalogs when holdsCollections === false', () => {
    const result = effectiveCatalogTypes(
      boxsetOnly,
      {
        type: 'movie',
        id: 'mdblist.criterion',
        name: 'The Criterion Collection',
      },
      false
    );
    assert.ok(result);
    assert.equal(result.has('movie'), true);
    assert.equal(result.has('series'), false);
  });

  it('keeps boxset filter unchanged for non-boxset movie catalogs', () => {
    const result = effectiveCatalogTypes(
      boxsetOnly,
      {
        type: 'movie',
        id: 'tmdb.popular',
        name: 'Popular Movies',
      },
      false
    );
    assert.equal(result, boxsetOnly);
  });

  it('keeps boxset filter unchanged when holdsCollections is true or undefined', () => {
    const catalog = {
      type: 'collection',
      id: 'ctmdb.popular',
      name: 'Popular Collections',
    };
    assert.equal(effectiveCatalogTypes(boxsetOnly, catalog, true), boxsetOnly);
    assert.equal(
      effectiveCatalogTypes(boxsetOnly, catalog, undefined),
      boxsetOnly
    );
  });
});
