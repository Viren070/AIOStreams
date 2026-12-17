import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { buildResources } from './setup.js';
import { getSimpleTextHash } from '../utils/index.js';
import type { Addon, Manifest, UserData } from '../db/index.js';
import type { AIOStreamsContext } from './types.js';

const library = (identifier: string) =>
  `a1b${getSimpleTextHash(identifier).slice(0, 4)}`;
const other = `c2d${getSimpleTextHash('').slice(0, 4)}`;

const manifest = (catalogIds: string[], type: string) =>
  ({
    id: 'test',
    name: 'Test',
    version: '1.0.0',
    resources: ['catalog'],
    types: [type],
    catalogs: catalogIds.map((id) => ({ id, type, name: id })),
  }) as Manifest;

function context(
  libraryIdentifier: string,
  services: string[],
  userData: Partial<UserData>
) {
  const manifests = {
    [other]: manifest(['top'], 'movie'),
    [library(libraryIdentifier)]: manifest(
      services.map((service) => `library.${service}`),
      'library'
    ),
  };
  return {
    userData: userData as UserData,
    manifests,
    addons: Object.keys(manifests).map(
      (instanceId) => ({ instanceId, name: instanceId }) as Addon
    ),
    supportedResources: {},
    finalResources: [],
    finalCatalogs: [],
    finalAddonCatalogs: [],
  } as unknown as AIOStreamsContext;
}

describe('buildResources', () => {
  it('keeps catalog settings when another service changes the addon id', () => {
    const ctx = context('multi', ['torbox', 'premiumize'], {
      catalogModifications: [
        {
          id: `${library('TB')}.library.torbox`,
          type: 'library',
          name: 'My Library',
          enabled: true,
        },
        { id: `${other}.top`, type: 'movie', enabled: true },
      ],
    });

    buildResources(ctx);

    assert.deepEqual(
      ctx.finalCatalogs.map((c) => c.name),
      ['My Library', 'top', 'library.premiumize']
    );
    assert.equal(
      ctx.catalogModifications[0].id,
      `${library('multi')}.library.torbox`
    );
  });

  it('keeps a hidden catalog hidden when the addon id changes', () => {
    const ctx = context('multi', ['torbox', 'premiumize'], {
      catalogModifications: [
        {
          id: `${library('TB')}.library.torbox`,
          type: 'library',
          enabled: false,
        },
        { id: `${other}.top`, type: 'movie', enabled: true },
      ],
    });

    buildResources(ctx);

    assert.deepEqual(
      ctx.finalCatalogs.map((c) => c.id),
      [`${other}.top`, `${library('multi')}.library.premiumize`]
    );
  });

  it('keeps settings off a sibling instance when a manifest fails', () => {
    const ctx = context('multi', ['torbox'], {
      catalogModifications: [
        {
          id: `${library('TB')}.library.torbox`,
          type: 'library',
          enabled: false,
        },
      ],
    });
    ctx.manifests[library('TB')] = null as unknown as Manifest;

    buildResources(ctx);

    assert.deepEqual(
      ctx.finalCatalogs.map((c) => c.id),
      [`${other}.top`, `${library('multi')}.library.torbox`]
    );
  });
});
