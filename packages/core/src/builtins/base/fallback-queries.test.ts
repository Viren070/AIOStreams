import { before, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the builtins' dependency graph.
import '../../index.js';
import { settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { createLogger } from '../../logging/logger.js';
import type { ParsedId } from '../../utils/id-parser.js';
import { BaseDebridAddon, type SearchMetadata } from './debrid.js';
import { BaseNabAddon } from './nab/addon.js';

type Release = { title: string };

const parsedId = {
  type: 'imdbId',
  value: 'tt0000001',
  mediaType: 'series',
  season: '2024',
  episode: '12',
} as unknown as ParsedId;

const metadata: SearchMetadata = {
  primaryTitle: 'Test Show',
  titles: ['Test Show'],
  season: 2024,
  episode: 12,
  tvdbId: 1,
  episodeLocalAirDate: '2024-05-13',
};

const releases = (...titles: string[]): Release[] =>
  titles.map((title) => ({ title }));

let stored: { key: string; value: string }[] = [];
async function enableFallbacks(...fallbacks: string[]) {
  stored = [
    {
      key: 'builtins.scrape.fallbackQueries',
      value: JSON.stringify(fallbacks),
    },
  ];
  await settingsStore.reload({ emit: false });
}

before(() => {
  mock.method(SettingsRepository, 'getAll', async () => stored);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
});

beforeEach(() => enableFallbacks('title', 'airDate'));

describe('searchFallbackQueries', () => {
  const addon = Object.assign(Object.create(BaseDebridAddon.prototype), {
    logger: createLogger('test'),
  }) as {
    searchFallbackQueries: (
      parsedId: ParsedId,
      metadata: SearchMetadata,
      results: Release[],
      options: object
    ) => Promise<Release[] | undefined>;
  };

  /** Runs the fallbacks over an indexer answering each query from `index`. */
  async function run(
    index: Record<string, Release[] | Error>,
    {
      results = [] as Release[],
      id = parsedId,
      meta = metadata,
      ...options
    }: {
      results?: Release[];
      id?: ParsedId;
      meta?: SearchMetadata;
      confirmed?: boolean;
      tried?: string[];
    } = {}
  ) {
    const queries: string[] = [];
    const found = await addon.searchFallbackQueries(id, meta, results, {
      search: async (batch: string[]) => {
        queries.push(...batch);
        return batch.flatMap((query) => {
          const answer = index[query] ?? [];
          if (answer instanceof Error) throw answer;
          return answer;
        });
      },
      nameOf: (release: Release) => release.title,
      titleLanguages: ['default'],
      ...options,
    });
    return { queries, found: found?.map((release) => release.title) };
  }

  it('is off by default', async () => {
    stored = [];
    await settingsStore.reload({ emit: false });
    assert.deepEqual(await run({}), { queries: [], found: undefined });
  });

  it('searches the air date first and stops when it finds a release', async () => {
    const release = 'Test.Show.2024.05.13.GERMAN.1080p.WEB.H264-GRP';
    assert.deepEqual(await run({ 'Test Show 2024 05 13': releases(release) }), {
      queries: ['Test Show 2024 05 13'],
      found: [release],
    });
  });

  it('goes on to the title when the air date finds nothing', async () => {
    const release = 'Test.Show.INTEGRALE.2021.MULTI.1080p.WEB.H264-GRP';
    assert.deepEqual(await run({ 'Test Show': releases(release) }), {
      queries: ['Test Show 2024 05 13', 'Test Show'],
      found: [release],
    });
  });

  it('runs only the enabled fallbacks', async () => {
    await enableFallbacks('airDate');
    assert.deepEqual((await run({})).queries, ['Test Show 2024 05 13']);
    await enableFallbacks('title');
    assert.deepEqual((await run({})).queries, ['Test Show']);
  });

  it('drops releases of other shows, episodes and dates', async () => {
    const release = 'Test.Show.13.05.2024.GERMAN.1080p.WEB.H264-GRP';
    const { found } = await run({
      'Test Show': releases(
        'Another.Programme.2024.05.13.1080p.WEB.H264-GRP',
        'Test.Show.S2024E11.1080p.WEB.H264-GRP',
        'Test.Show.S2023E12.1080p.WEB.H264-GRP',
        'Test.Show.2024.05.06.GERMAN.1080p.WEB.H264-GRP',
        release
      ),
    });
    assert.deepEqual(found, [release]);
  });

  it('keeps out dated releases when the air date is unknown', async () => {
    assert.deepEqual(
      await run(
        { 'Test Show': releases('Test.Show.2024.05.13.1080p.WEB.H264-GRP') },
        { meta: { ...metadata, episodeLocalAirDate: undefined } }
      ),
      { queries: ['Test Show'], found: undefined }
    );
  });

  it('does not run when a result is a release of the episode', async () => {
    const results = releases('Test.Show.S2024E12.1080p.WEB.H264-GRP');
    assert.deepEqual((await run({}, { results })).queries, []);
  });

  it('runs when the results are all of something else', async () => {
    const results = releases('Test.Show.S2024E11.1080p.WEB.H264-GRP');
    assert.equal((await run({}, { results })).queries.length, 2);
  });

  it('trusts the titles of ID search results', async () => {
    const results = releases('Le.Magazine.S2024E12.1080p.WEB.H264-GRP');
    assert.equal((await run({}, { results })).queries.length, 2);
    assert.equal(
      (await run({}, { results, confirmed: true })).queries.length,
      0
    );
  });

  it('does not repeat queries that already ran', async () => {
    assert.deepEqual(
      (await run({}, { tried: ['Test Show 2024 05 13'] })).queries,
      ['Test Show']
    );
  });

  it('goes on when a fallback fails', async () => {
    const release = 'Test.Show.COMPLETE.1080p.WEB.H264-GRP';
    const { found } = await run({
      'Test Show 2024 05 13': new Error('indexer down'),
      'Test Show': releases(release),
    });
    assert.deepEqual(found, [release]);
    assert.equal(
      (await run({ 'Test Show': new Error('indexer down') })).found,
      undefined
    );
  });

  it('skips the air date for anime, and movies entirely', async () => {
    assert.deepEqual(
      (await run({}, { meta: { ...metadata, isAnime: true } })).queries,
      ['Test Show']
    );
    const id = { ...parsedId, mediaType: 'movie' };
    assert.deepEqual((await run({}, { id })).queries, []);
  });
});

describe('BaseNabAddon fallback queries', () => {
  type Search = { fn: string; params: Record<string, string> };

  /** Searches an indexer whose text searches return `text` and others `other`. */
  async function search(
    tvParams: string[],
    { text = [] as Release[], other = [] as Release[] }
  ) {
    const searches: Search[] = [];
    const addon = Object.assign(Object.create(BaseNabAddon.prototype), {
      logger: createLogger('test'),
      id: 'newznab',
      userData: {
        url: 'https://indexer.test',
        seasonEpisodeStrategy: 'episode',
      },
      api: {
        style: { search: ['*'], caps: ['*'] },
        getCapabilities: async () => ({
          server: { title: 'Test' },
          limits: { max: 100 },
          categories: [],
          searching: {
            search: { available: true, supportedParams: ['q'] },
            'tv-search': { available: true, supportedParams: tvParams },
          },
        }),
        search: async (fn: string, params: Record<string, string>) => {
          searches.push({ fn, params });
          const results = params.q && !params.ep ? text : other;
          return { results, offset: 0, total: results.length };
        },
      },
    }) as {
      performSearch: (
        parsedId: ParsedId,
        metadata: SearchMetadata
      ) => Promise<{ results: Release[]; meta: { searchType: string } }>;
    };
    const { results, meta } = await addon.performSearch(parsedId, metadata);
    return { searches, results, searchType: meta.searchType };
  }

  const dated = releases('Test.Show.2024.05.13.GERMAN.1080p.WEB.H264-GRP');

  it('searches by text without IDs, season or episode', async () => {
    const { searches, results, searchType } = await search(
      ['q', 'tvdbid', 'season', 'ep'],
      { text: dated }
    );
    assert.equal(searches.length, 2);
    assert.equal(searches[0].params.tvdbid, '1');
    assert.equal(searches[0].params.ep, '12');
    assert.deepEqual(searches[1], {
      fn: 'tvsearch',
      params: { limit: '100', extended: '1', q: 'Test Show 2024 05 13' },
    });
    assert.deepEqual(results, dated);
    // not found by ID, so the title checks still apply
    assert.equal(searchType, 'query');
  });

  it('uses the plain search when the TV search takes no text', async () => {
    const { searches } = await search(['tvdbid', 'season', 'ep'], {
      text: dated,
    });
    assert.equal(searches[1].fn, 'search');
  });

  it('leaves an ID search that found the episode alone', async () => {
    const other = releases('Test.Show.S2024E12.1080p.WEB.H264-GRP');
    const { searches, results, searchType } = await search(
      ['q', 'tvdbid', 'season', 'ep'],
      { other, text: dated }
    );
    assert.equal(searches.length, 1);
    assert.deepEqual(results, other);
    assert.equal(searchType, 'id');
  });

  it('keeps the original results when the fallbacks find nothing', async () => {
    const other = releases('Test.Show.S2024E11.1080p.WEB.H264-GRP');
    const { searches, results, searchType } = await search(
      ['q', 'tvdbid', 'season', 'ep'],
      { other }
    );
    assert.equal(searches.length, 3);
    assert.deepEqual(results, other);
    assert.equal(searchType, 'id');
  });
});
