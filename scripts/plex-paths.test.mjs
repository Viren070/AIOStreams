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
