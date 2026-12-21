import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { episodePath, moviePath } from './export-plex-movie.mjs';

test('Plex movie paths include the year and IMDb identifier', () => {
  assert.equal(
    moviePath({
      Type: 'Movie',
      Name: 'Movie: Example',
      ProductionYear: 2024,
      ProviderIds: { Imdb: 'tt1234567' },
    }),
    join('Movie Example (2024) {imdb-tt1234567}', 'Movie Example (2024)')
  );
});

test('Plex episode paths support specials and pad episode numbers', () => {
  assert.equal(
    episodePath(
      { ParentIndexNumber: 0, IndexNumber: 3 },
      { Name: 'Series/Example', ProductionYear: 2024 }
    ),
    join('Series Example (2024)', 'Season 00', 'Series Example (2024) - s00e03')
  );
});

test('episode paths reject traversal names and missing episode numbers', () => {
  assert.throws(() =>
    episodePath({ ParentIndexNumber: 0, IndexNumber: 3 }, { Name: '..' })
  );
  assert.throws(() =>
    episodePath({ ParentIndexNumber: 1, IndexNumber: 0 }, { Name: 'Series' })
  );
});

test('items without an IMDb id keep their own folder', () => {
  const movie = (Id, ProviderIds) =>
    moviePath({
      Type: 'Movie',
      Name: 'Remake',
      ProductionYear: 2024,
      Id,
      ProviderIds,
    });
  assert.equal(
    movie('a1', { Tmdb: '77' }),
    join('Remake (2024) {tmdb-77}', 'Remake (2024)')
  );
  assert.notEqual(movie('a1'), movie('b2'));
  assert.equal(movie('a1'), movie('a1'));
  assert.equal(
    movie('a/../1'),
    join('Remake (2024) {aiostreams-a1}', 'Remake (2024)')
  );
  const episode = (Id) =>
    episodePath(
      { ParentIndexNumber: 1, IndexNumber: 1 },
      { Name: 'Show', ProductionYear: 2020, Id }
    );
  assert.notEqual(episode('s1'), episode('s2'));
});
