import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the jellyfin modules and config import each other.
import '../index.js';
import type { MetaPreview } from '../db/schemas.js';
import { librarySortFor, sortLibrary, sortsAsAsked } from './library-sort.js';

const entry = (name: string, releaseInfo?: string): MetaPreview =>
  ({
    id: `tt-${name}-${releaseInfo ?? ''}`,
    type: 'movie',
    name,
    releaseInfo,
  }) as MetaPreview;

const names = (entries: MetaPreview[]) =>
  entries.map((e) => (e.releaseInfo ? `${e.name} ${e.releaseInfo}` : e.name));

describe('librarySortFor', () => {
  it('reads only the first key of the list a client sends', () => {
    assert.deepEqual(
      librarySortFor(['DateCreated', 'SortName', 'ProductionYear'], true),
      { by: 'added', descending: true }
    );
    assert.deepEqual(librarySortFor(['SortName', 'ProductionYear'], false), {
      by: 'name',
      descending: false,
    });
  });

  it('answers a name sort in either direction', () => {
    assert.deepEqual(librarySortFor(['sortname'], true), {
      by: 'name',
      descending: true,
    });
    assert.deepEqual(librarySortFor(['Name'], undefined), {
      by: 'name',
      descending: false,
    });
  });

  it('keeps the catalog order for a date sort with no direction', () => {
    assert.deepEqual(librarySortFor(['DateCreated'], undefined), {
      by: 'added',
      descending: true,
    });
    assert.deepEqual(librarySortFor(['DateCreated'], false), {
      by: 'added',
      descending: false,
    });
  });

  it('leaves every other sort alone', () => {
    for (const key of [
      'Random',
      'CommunityRating',
      'CriticRating',
      'DatePlayed',
      'OfficialRating',
      'PlayCount',
      'PremiereDate',
      'Runtime',
    ])
      assert.equal(librarySortFor([key, 'SortName'], true), undefined, key);
    assert.equal(librarySortFor([], undefined), undefined);
  });
});

describe('sortLibrary', () => {
  const served = [
    entry('The Matrix', '1999'),
    entry('alien', '1979'),
    entry('Élite', '2018'),
    entry('Dune', '2021'),
    entry('Dune', '1984'),
    entry('Rocky 10'),
    entry('Rocky 2'),
  ];

  it('treats the served order as date added, newest first', () => {
    assert.equal(
      sortLibrary(served, { by: 'added', descending: true }),
      served
    );
    assert.deepEqual(
      sortLibrary(served, { by: 'added', descending: false }),
      [...served].reverse()
    );
  });

  it('sorts names without regard to case, accents or digit count, then by year', () => {
    assert.deepEqual(
      names(sortLibrary(served, { by: 'name', descending: false })),
      [
        'alien 1979',
        'Dune 1984',
        'Dune 2021',
        'Élite 2018',
        'Rocky 2',
        'Rocky 10',
        'The Matrix 1999',
      ]
    );
  });

  it('turns the whole name sort round, year included', () => {
    assert.deepEqual(
      names(sortLibrary(served, { by: 'name', descending: true })),
      [
        'The Matrix 1999',
        'Rocky 10',
        'Rocky 2',
        'Élite 2018',
        'Dune 2021',
        'Dune 1984',
        'alien 1979',
      ]
    );
  });

  it('does not reorder the list it was given', () => {
    const before = [...served];
    sortLibrary(served, { by: 'name', descending: false });
    sortLibrary(served, { by: 'added', descending: false });
    assert.deepEqual(served, before);
  });
});

describe('sortsAsAsked', () => {
  const userData = {
    catalogModifications: [
      { id: 'watchlist', type: 'movie', librarySort: true },
      { id: 'watchlist', type: 'series' },
      { id: 'anime', type: 'series', overrideType: 'anime', librarySort: true },
    ],
  };

  it('is on only for a catalog whose modification turns it on', () => {
    assert.equal(
      sortsAsAsked(userData, { id: 'watchlist', type: 'movie' }),
      true
    );
    assert.equal(
      sortsAsAsked(userData, { id: 'watchlist', type: 'series' }),
      false
    );
    assert.equal(
      sortsAsAsked(userData, { id: 'trending', type: 'movie' }),
      false
    );
    assert.equal(sortsAsAsked({}, { id: 'watchlist', type: 'movie' }), false);
  });

  it('finds a catalog listed under its overridden type', () => {
    assert.equal(sortsAsAsked(userData, { id: 'anime', type: 'anime' }), true);
  });
});
