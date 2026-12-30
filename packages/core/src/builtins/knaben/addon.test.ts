import { before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the builtins' dependency graph.
import '../../index.js';
import { settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { createLogger } from '../../logging/logger.js';
import type { ParsedId } from '../../utils/id-parser.js';
import type { Torrent } from '../../debrid/index.js';
import type { SearchMetadata } from '../base/debrid.js';
import { KnabenAddon } from './addon.js';
import type { KnabenSearchHit } from './api.js';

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

const hit = (title: string, hash: string | null = null): KnabenSearchHit => ({
  title,
  hash,
  magnetUrl: null,
  link: null,
  bytes: 1024,
  categoryId: [],
  date: '2024-05-14T00:00:00.000Z',
  seeders: 0,
  tracker: 'Test',
});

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

describe('KnabenAddon fallback queries', () => {
  it('goes on to the next fallback when a match has no hash or link', async () => {
    const queries: string[] = [];
    const hash = 'a'.repeat(40);
    const titleSearch = 'Test.Show.13.05.2024.GERMAN.1080p.WEB.H264-GRP';
    const addon = Object.assign(Object.create(KnabenAddon.prototype), {
      id: 'knaben',
      logger: createLogger('test'),
      getSearchMetadata: async () => ({ ...metadata }),
      api: {
        search: async ({ query }: { query: string }) => {
          queries.push(query);
          const hits =
            query === 'Test Show 2024 05 13'
              ? [hit('Test.Show.2024.05.13.GERMAN.1080p.WEB.H264-GRP')]
              : query === 'Test Show'
                ? [hit(titleSearch, hash)]
                : [hit('Test.Show.S2024E12.1080p.WEB.H264-GRP')];
          return { hits };
        },
      },
    }) as {
      _searchTorrents: (parsedId: ParsedId) => Promise<Torrent[]>;
    };

    const torrents = await addon._searchTorrents(parsedId);

    assert.deepEqual(queries, [
      'Test Show S2024',
      'Test Show S2024E12',
      'Test Show 2024 05 13',
      'Test Show',
    ]);
    assert.deepEqual(
      torrents.map((t) => ({ title: t.title, hash: t.hash })),
      [{ title: titleSearch, hash }]
    );
  });
});
