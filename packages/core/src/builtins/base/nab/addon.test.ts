import { before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the builtins' dependency graph.
import '../../../index.js';
import { settingsStore } from '../../../config/index.js';
import { SettingsRepository } from '../../../db/repositories/settings.js';
import { createLogger } from '../../../logging/logger.js';
import type { ParsedId } from '../../../utils/id-parser.js';
import type { SearchMetadata } from '../debrid.js';
import { BaseNabAddon } from './addon.js';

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

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => [
    {
      key: 'builtins.scrape.fallbackQueries',
      value: JSON.stringify(['airDate', 'title']),
    },
  ]);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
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
      isUsable: () => true,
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
    const { results, meta } = await addon.performSearch(parsedId, {
      ...metadata,
    });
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
