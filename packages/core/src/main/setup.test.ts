import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; setup.ts and the services import each other.
import '../index.js';
import { buildResources } from './setup.js';
import type { AIOStreamsContext } from './types.js';
import type { CatalogModification, Manifest } from '../db/index.js';

const ctxWith = (
  catalogs: Manifest['catalogs'],
  catalogModifications?: CatalogModification[]
): AIOStreamsContext => {
  const manifest: Manifest = {
    id: 'org.example.demo',
    name: 'Demo Addon',
    version: '1.0.0',
    resources: ['catalog'],
    types: ['movie'],
    catalogs,
  };

  const ctx = {
    userData: { catalogModifications },
    manifests: { demo: manifest },
    addons: [
      { instanceId: 'demo', name: 'Demo Addon', resources: ['catalog'] },
    ],
    supportedResources: {},
    finalResources: [],
    finalCatalogs: [],
    finalAddonCatalogs: [],
    addonInitialisationErrors: [],
  } as unknown as AIOStreamsContext;

  buildResources(ctx);
  return ctx;
};

const catalogOf = (ctx: AIOStreamsContext, id = 'demo.genres') =>
  ctx.finalCatalogs.find((catalog) => catalog.id === id)!;

describe('buildResources showInHome', () => {
  const genreRequiredCatalog: Manifest['catalogs'][number] = {
    id: 'genres',
    type: 'movie',
    name: 'By Genre',
    showInHome: true,
    extra: [
      { name: 'search' },
      { name: 'skip' },
      { name: 'genre', isRequired: true, options: ['None'] },
    ],
  };

  it('marks a required-genre catalog as hidden without a Show on Home choice', () => {
    const ctx = ctxWith([structuredClone(genreRequiredCatalog)], []);

    assert.equal(catalogOf(ctx).showInHome, false);
  });

  it('marks a required-genre catalog as hidden when the user never saved catalogs', () => {
    const ctx = ctxWith([structuredClone(genreRequiredCatalog)]);

    assert.equal(catalogOf(ctx).showInHome, false);
  });

  it('marks a required-genre catalog as hidden when Show on Home is off', () => {
    const ctx = ctxWith(
      [structuredClone(genreRequiredCatalog)],
      [{ id: 'demo.genres', type: 'movie', showOnHome: false }]
    );

    assert.equal(catalogOf(ctx).showInHome, false);
  });

  it('overrides upstream showInHome with an explicit Show on Home choice', () => {
    const ctx = ctxWith(
      [{ ...structuredClone(genreRequiredCatalog), showInHome: false }],
      [{ id: 'demo.genres', type: 'movie', showOnHome: true }]
    );

    const catalog = catalogOf(ctx);
    assert.equal(catalog.showInHome, true);
    assert.ok(catalog.extra?.every((e) => !e.isRequired));
  });

  it('marks a discover-only catalog as hidden', () => {
    const ctx = ctxWith(
      [{ id: 'genres', type: 'movie', name: 'By Genre' }],
      [{ id: 'demo.genres', type: 'movie', onlyOnDiscover: true }]
    );

    const catalog = catalogOf(ctx);
    assert.equal(catalog.showInHome, false);
    assert.ok(
      catalog.extra?.some((e) => e.name === 'genre' && e.isRequired === true)
    );
  });

  it('leaves a catalog with no visibility constraint unchanged', () => {
    const ctx = ctxWith(
      [{ id: 'genres', type: 'movie', name: 'By Genre' }],
      []
    );

    assert.equal(catalogOf(ctx).showInHome, undefined);
  });

  it('preserves an upstream hidden catalog that needs no required extra', () => {
    const ctx = ctxWith(
      [
        {
          id: 'genres',
          type: 'movie',
          name: 'By Genre',
          showInHome: false,
        },
      ],
      []
    );

    assert.equal(catalogOf(ctx).showInHome, false);
  });
});
