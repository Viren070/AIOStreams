import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { migrateCatalogModifications } from './catalog-modifications.js';

const mod = (id: string, extra: object = {}) => ({
  id,
  type: 'movie',
  enabled: true,
  ...extra,
});
const catalog = (id: string) => ({ id, type: 'movie' });
const migrate = <T extends { id: string; type: string }>(
  saved: T[],
  catalogs: { id: string; type: string }[],
  addons = [...new Set(catalogs.map((c) => c.id.split('.')[0]))]
) => migrateCatalogModifications(saved, catalogs, addons);

describe('migrateCatalogModifications', () => {
  it('moves an orphaned setting onto the catalog that replaced it', () => {
    const saved = mod('a1bAAAA.top', { name: 'Top', enabled: false });
    const [migrated] = migrate([saved], [catalog('a1bBBBB.top')]);

    assert.deepEqual(migrated, { ...saved, id: 'a1bBBBB.top' });
  });

  it('leaves a setting alone when two catalogs could have replaced it', () => {
    const saved = [mod('a1bAAAA.top')];

    assert.deepEqual(
      migrate(saved, [catalog('a1bBBBB.top'), catalog('a1bCCCC.top')]),
      saved
    );
  });

  it('leaves a setting alone when the new catalog already has one', () => {
    const saved = [mod('a1bAAAA.top', { name: 'Old' }), mod('a1bBBBB.top')];

    assert.deepEqual(migrate(saved, [catalog('a1bBBBB.top')]), saved);
  });

  it('leaves settings alone when two of them would move onto one catalog', () => {
    const saved = [mod('a1bAAAA.top'), mod('a1bCCCC.top')];

    assert.deepEqual(migrate(saved, [catalog('a1bBBBB.top')]), saved);
  });

  it('leaves duplicate settings for one catalog alone', () => {
    const saved = [
      mod('a1bAAAA.top', { name: 'One' }),
      mod('a1bAAAA.top', { name: 'Two' }),
    ];

    assert.deepEqual(migrate(saved, [catalog('a1bBBBB.top')]), saved);
  });

  it('leaves a type override alone when it would match another catalog', () => {
    const saved = [mod('a1bAAAA.top', { overrideType: 'series' })];

    assert.deepEqual(
      migrate(saved, [
        catalog('a1bBBBB.top'),
        { id: 'a1bBBBB.top', type: 'series' },
      ]),
      saved
    );
  });

  it('moves a setting whose type override is its own type', () => {
    const saved = mod('a1bAAAA.top', {
      name: 'Top',
      enabled: false,
      overrideType: 'movie',
    });
    const first = mod('c2dAAAA.popular');

    assert.deepEqual(
      migrate(
        [first, saved],
        [catalog('c2dAAAA.popular'), catalog('a1bBBBB.top')]
      ),
      [first, { ...saved, id: 'a1bBBBB.top' }]
    );
  });

  it('leaves settings alone when their moves would publish one catalog twice', () => {
    const saved = [
      mod('a1bAAAA.top', { overrideType: 'anime' }),
      mod('a1bAAAA.top', { type: 'series', overrideType: 'anime' }),
    ];

    assert.deepEqual(
      migrate(saved, [
        catalog('a1bBBBB.top'),
        { id: 'a1bBBBB.top', type: 'series' },
      ]),
      saved
    );
  });

  it('moves settings of several retired addons onto the one that replaced them', () => {
    const saved = [mod('a1bAAAA.torbox'), mod('a1bCCCC.premiumize')];

    assert.deepEqual(
      migrate(saved, [
        catalog('a1bBBBB.torbox'),
        catalog('a1bBBBB.premiumize'),
      ]).map((m) => m.id),
      ['a1bBBBB.torbox', 'a1bBBBB.premiumize']
    );
  });

  it('leaves settings alone when a sibling addon of the preset has its own', () => {
    const saved = [mod('a1bAAAA.top'), mod('a1bBBBB.popular')];

    assert.deepEqual(
      migrate(saved, [catalog('a1bBBBB.top'), catalog('a1bBBBB.popular')]),
      saved
    );
  });

  it('leaves settings of an addon that is still configured alone', () => {
    const saved = [mod('a1bAAAA.top')];

    assert.deepEqual(
      migrate(saved, [catalog('a1bBBBB.top')], ['a1bAAAA', 'a1bBBBB']),
      saved
    );
  });

  it('leaves settings alone while an addon of the preset lists no catalogs', () => {
    const saved = [mod('a1bAAAA.top')];

    assert.deepEqual(
      migrate(saved, [catalog('a1bBBBB.top')], ['a1bBBBB', 'a1bCCCC']),
      saved
    );
  });

  it('keeps catalogs apart when their ids and types contain hyphens', () => {
    const saved = [
      { id: 'a1bAAAA.top', type: 'x-movie' },
      { id: 'a1bAAAA.top-x', type: 'movie' },
    ];

    assert.deepEqual(
      migrate(saved, [
        { id: 'a1bBBBB.top', type: 'x-movie' },
        { id: 'a1bBBBB.top-x', type: 'movie' },
      ]).map((m) => m.id),
      ['a1bBBBB.top', 'a1bBBBB.top-x']
    );
  });

  it('only moves settings within the same preset, catalog and type', () => {
    const saved = [
      mod('a1bAAAA.top'),
      mod('a1bAAAA.new', { type: 'series' }),
      mod('c2dAAAA.popular'),
    ];

    assert.deepEqual(
      migrate(saved, [
        catalog('a1bBBBB.popular'),
        catalog('a1bBBBB.new'),
        catalog('c2dBBBB.top'),
      ]),
      saved
    );
  });

  it('leaves merged catalogs and catalogs of turned-off addons alone', () => {
    const saved = [mod('aiostreams.merged.abc'), mod('e5fAAAA.top')];

    assert.deepEqual(migrate(saved, [catalog('a1bBBBB.top')]), saved);
  });

  it('keeps the same objects for settings that still match', () => {
    const saved = [mod('a1bAAAA.top'), mod('c2dAAAA.old')];
    const migrated = migrate(saved, [
      catalog('a1bAAAA.top'),
      catalog('c2dBBBB.old'),
    ]);

    assert.equal(migrated[0], saved[0]);
    assert.equal(migrated[1].id, 'c2dBBBB.old');
  });

  it('returns the same list when nothing moves', () => {
    const saved = [mod('a1bAAAA.top')];

    assert.equal(migrate(saved, [catalog('a1bAAAA.top')]), saved);
  });
});
