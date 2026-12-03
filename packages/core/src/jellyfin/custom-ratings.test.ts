import { describe, test, mock, before } from 'node:test';
import assert from 'node:assert/strict';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { AnimeDatabase } from '../anime-database/index.js';
import { UserDataSchema, type MetaPreview } from '../db/schemas.js';
import { fillTemplate } from '../poster/custom.js';
import { parseRating, withCustomRatings } from './custom-ratings.js';
import { readEnrichment } from './enrichment.js';

const movie = {
  id: 'tt0111161',
  type: 'movie',
  name: 'The Shawshank Redemption',
  releaseInfo: '1994',
} as MetaPreview;

const source = (path: string) => ({
  name: 'Filmweb',
  url: `http://ratings.test/${path}/{type}/{imdb_id}?title={title}&year={year}`,
  icon: 'data:image/png;base64,AA==',
});

function mockFetch(reply: () => Promise<Response> | Response) {
  const calls: string[] = [];
  const fn = mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(String(url));
    return reply();
  });
  return { calls, restore: () => fn.mock.restore() };
}

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  mock.method(AnimeDatabase.prototype, 'getEntryById', async () => null);
  await settingsStore.initialise();
});

describe('customRatingSources schema', () => {
  const parse = (list: unknown) =>
    UserDataSchema.shape.customRatingSources.safeParse(list).success;
  test('takes http(s) URLs and https or data:image icons, names unique', () => {
    assert.ok(parse([source('a')]));
    assert.ok(!parse([{ name: 'X', url: 'ftp://r.test/{imdb_id}' }]));
    assert.ok(!parse([{ ...source('a'), icon: 'http://r.test/i.png' }]));
    assert.ok(!parse([source('a'), { ...source('b'), name: 'film web' }]));
    assert.ok(
      !parse(
        Array.from({ length: 6 }, (_, i) => ({ ...source('a'), name: `S${i}` }))
      )
    );
  });
});

describe('fillTemplate', () => {
  test('encodes each value and skips the URL when a placeholder has none', () => {
    const values = new Map([
      ['type', 'movie'],
      ['title', 'Amélie & co'],
      ['imdb_id', undefined],
    ]);
    assert.equal(
      fillTemplate('http://r.test/{type}?t={title}', values),
      'http://r.test/movie?t=Am%C3%A9lie%20%26%20co'
    );
    assert.equal(fillTemplate('http://r.test/{imdb_id}', values), null);
  });
});

describe('parseRating', () => {
  test('reads value and scale, defaulting the scale to 10', () => {
    assert.deepEqual(parseRating('{"value":7.6}'), { value: 7.6, scale: 10 });
    assert.deepEqual(parseRating('{"value":76,"scale":100}'), {
      value: 76,
      scale: 100,
    });
  });

  test('anything else is no rating', () => {
    for (const body of [
      'not json',
      '{}',
      '{"value":"7"}',
      '{"value":11}',
      '{"value":5,"scale":0}',
      'null',
    ])
      assert.deepEqual(parseRating(body), {}, body);
  });
});

describe('withCustomRatings', () => {
  test('waits on a detail request, then answers from the cache', async () => {
    const fetch = mockFetch(() => Response.json({ value: 7.6 }));
    try {
      const rated = await withCustomRatings([source('hit')], movie, true);
      assert.deepEqual(readEnrichment(rated).ratings, [
        {
          source: 'filmweb',
          name: 'Filmweb',
          icon: 'data:image/png;base64,AA==',
          value: 7.6,
          scale: 10,
        },
      ]);
      assert.deepEqual(fetch.calls, [
        'http://ratings.test/hit/movie/tt0111161?title=The%20Shawshank%20Redemption&year=1994',
      ]);
      await withCustomRatings([source('hit')], movie, true);
      assert.equal(fetch.calls.length, 1);
    } finally {
      fetch.restore();
    }
  });

  test('a non-2xx answer is no rating, and is remembered', async () => {
    const fetch = mockFetch(() => new Response('nope', { status: 404 }));
    try {
      assert.equal(
        await withCustomRatings([source('miss')], movie, true),
        movie
      );
      await withCustomRatings([source('miss')], movie, true);
      assert.equal(fetch.calls.length, 1);
    } finally {
      fetch.restore();
    }
  });

  test('a URL that does not parse is no rating, not an error', async () => {
    const fetch = mockFetch(() => {
      throw new TypeError('Invalid URL');
    });
    try {
      const bad = [{ name: 'Bad', url: 'https://[' }];
      assert.equal(await withCustomRatings(bad, movie, true), movie);
    } finally {
      fetch.restore();
    }
  });

  test('a name repeated by a merged config asks once, the later entry wins', async () => {
    const fetch = mockFetch(() => Response.json({ value: 6 }));
    try {
      const parent = source('parent');
      const child = { ...source('child'), name: 'filmweb' };
      const rated = await withCustomRatings([parent, child], movie, true);
      assert.deepEqual(
        readEnrichment(rated).ratings.map((s) => s.name),
        ['filmweb']
      );
      assert.equal(fetch.calls.length, 1);
      assert.match(fetch.calls[0]!, /\/child\//);
    } finally {
      fetch.restore();
    }
  });

  test('skips a source whose placeholder has no value', async () => {
    const fetch = mockFetch(() => Response.json({ value: 1 }));
    try {
      const noYear = { ...movie, releaseInfo: undefined };
      assert.equal(
        await withCustomRatings([source('noyear')], noYear, true),
        noYear
      );
      assert.equal(fetch.calls.length, 0);
    } finally {
      fetch.restore();
    }
  });

  test('a list does not wait, and the background fetch serves the next one', async () => {
    let answer!: (r: Response) => void;
    const fetch = mockFetch(() => new Promise((r) => (answer = r)));
    try {
      const first = await withCustomRatings([source('list')], movie, false);
      assert.equal(first, movie);
      // Two lists at once ask once.
      await withCustomRatings([source('list')], movie, false);
      await new Promise((r) => setImmediate(r));
      assert.equal(fetch.calls.length, 1);
      answer(Response.json({ value: 8 }));
      await new Promise((r) => setTimeout(r, 20));
      const next = await withCustomRatings([source('list')], movie, false);
      assert.equal(readEnrichment(next).ratings[0]?.value, 8);
      assert.equal(fetch.calls.length, 1);
    } finally {
      fetch.restore();
    }
  });
});

describe('readEnrichment ratings', () => {
  test('merges meta and app_extras ratings and keeps IMDb in the list', () => {
    // A known source keeps its own look, whatever an addon names it.
    const { ratings } = readEnrichment({
      ...movie,
      imdbRating: '9.3',
      ratings: [
        { source: 'tomatoes', value: 91, name: 'RT', icon: 'https://x/i.png' },
        {
          source: 'filmweb',
          value: 8.8,
          scale: 10,
          name: 'Filmweb',
          icon: 'http://plain/i.png',
        },
        { source: 'unnamed', value: 5 },
      ],
      app_extras: {
        ratings: [
          { source: 'metacritic', value: 82 },
          { source: 'tomatoes', value: 10 },
        ],
      },
    } as MetaPreview);
    assert.deepEqual(ratings, [
      { source: 'imdb', value: 9.3, scale: 10 },
      { source: 'tomatoes', value: 91, scale: 100 },
      { source: 'filmweb', value: 8.8, scale: 10, name: 'Filmweb' },
      { source: 'metacritic', value: 82, scale: 100 },
    ]);
  });

  test('keeps CriticRating in a list that a custom source starts', () => {
    const { ratings } = readEnrichment({
      ...movie,
      criticRating: 92,
      ratings: [{ source: 'filmweb', value: 8, scale: 10, name: 'Filmweb' }],
    } as MetaPreview);
    assert.deepEqual(ratings, [
      { source: 'filmweb', value: 8, scale: 10, name: 'Filmweb' },
      { source: 'tomatoes', value: 92, scale: 100 },
    ]);
  });

  test('leaves an empty list empty, for CommunityRating to stand in', () => {
    const { ratings } = readEnrichment({
      ...movie,
      imdbRating: '9.3',
    } as MetaPreview);
    assert.deepEqual(ratings, []);
  });
});
