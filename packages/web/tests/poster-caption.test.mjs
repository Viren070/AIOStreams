import assert from 'node:assert/strict';
import test from 'node:test';
import {
  posterCaption,
  readPosterLines,
  writePosterLines,
} from '../src/lib/poster-caption.ts';

const genreName = (name) =>
  ({ Action: 'Azione', 'Science Fiction': 'Fantascienza', Drama: 'Drammatico' })[
    name
  ] ?? name;

test('poster preferences keep the old default and round-trip all choices', () => {
  assert.deepEqual(readPosterLines(), ['title', 'year']);
  assert.deepEqual(readPosterLines('none'), []);
  assert.equal(writePosterLines(['title', 'year']), undefined);
  assert.equal(writePosterLines([]), 'none');
  const all = ['title', 'year', 'genre'];
  for (let mask = 0; mask < 8; mask++) {
    const lines = all.filter((_, i) => mask & (1 << i));
    assert.deepEqual(readPosterLines(writePosterLines(lines)), lines);
  }
  assert.deepEqual(readPosterLines('genre,unknown,genre'), ['genre']);
});

test('movies show their year and at most two localised genres when enabled', () => {
  assert.equal(
    posterCaption(
      ['title', 'year', 'genre'],
      '2019',
      'Movie',
      [' Action ', '', 'Action', 'Science Fiction', 'Drama'],
      genreName
    ),
    '2019 · Azione, Fantascienza'
  );
});

test('series use the same caption and already localised labels are kept', () => {
  assert.equal(
    posterCaption(['year', 'genre'], '2023', 'Series', ['Drammatico'], genreName),
    '2023 · Drammatico'
  );
});

test('genres can appear without a year and no separator is left dangling', () => {
  assert.equal(
    posterCaption(['year', 'genre'], undefined, 'Movie', ['Action'], genreName),
    'Azione'
  );
  assert.equal(
    posterCaption(['genre'], '2023', 'Series', ['Drama'], genreName),
    'Drammatico'
  );
  assert.equal(
    posterCaption(['year', 'genre'], '2023', 'Movie', null, genreName),
    '2023'
  );
  assert.equal(
    posterCaption(['genre'], undefined, 'Series', ['', ' '], genreName),
    ''
  );
});

test('the default caption and other item types keep their existing text', () => {
  assert.equal(
    posterCaption(['year'], '2019', 'Movie', ['Action'], genreName),
    '2019'
  );
  assert.equal(
    posterCaption(['year', 'genre'], 'S01E04', 'Episode', ['Drama'], genreName),
    'S01E04'
  );
  assert.equal(
    posterCaption(['year', 'genre'], '2024', 'BoxSet', ['Action'], genreName),
    '2024'
  );
  assert.equal(
    posterCaption(['title'], '2019', 'Movie', ['Action'], genreName),
    ''
  );
});
