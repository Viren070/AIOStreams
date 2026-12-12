import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StreamContext } from './context.js';
import { AnimeRepository } from '../db/repositories/anime.js';
import { AnimeType } from '../anime-database/types.js';
import StreamFilterer from './filterer.js';
import { AnimeDatabase, type AnimeEntry } from '../utils/index.js';
import { MetadataService } from '../metadata/service.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

const entry = {
  title: 'Example Anime',
  synonyms: ['Known Alias'],
  mappings: { kitsuId: 1 },
  imdb: { seasonNumber: 2, fromEpisode: 41 },
} as AnimeEntry;

describe('entry-relative request coordinates', () => {
  for (const [id, localEpisode, enrichedEpisode] of [
    ['kitsu:1:4', 4, '44'],
    ['mal:1:4', 4, '44'],
    ['kitsu:1:0', 0, '40'],
    ['mal:1:0', 0, '40'],
  ] as const) {
    it(`preserves the local episode through enrichment for ${id}`, async (t) => {
      t.mock.method(SettingsRepository, 'getAll', async () => []);
      t.mock.method(SettingsRepository, 'getVersion', async () => 0);
      await settingsStore.initialise();
      t.mock.method(AnimeDatabase, 'getInstance', () => ({
        getEntryById: async () => entry,
      }));
      t.mock.method(MetadataService.prototype, 'getMetadata', async () => ({
        title: entry.title,
        titles: [{ title: entry.title }],
      }));
      const context = await StreamContext.create('series', id, {} as UserData);
      assert.equal(context.animeEpisode, localEpisode);
      assert.equal(context.parsedId?.episode, enrichedEpisode);
      assert.equal(
        (await context.getMetadata())?.relativeAbsoluteEpisode,
        localEpisode
      );
    });
  }
  it('does not invent a local coordinate for an IMDb request', async (t) => {
    t.mock.method(AnimeDatabase, 'getInstance', () => ({
      getEntryById: async () => entry,
    }));
    const context = await StreamContext.create(
      'series',
      'tt1:2:44',
      {} as UserData
    );
    assert.equal(context.animeEpisode, undefined);
  });
});

describe('entry-relative strict filtering', () => {
  for (const fixture of [
    {
      name: 'folder episode cannot override wrong file',
      episode: 4,
      folderName: 'Example Anime 04',
      filename: '105.mkv',
      keep: false,
    },
    {
      name: 'folder episode with correct file',
      episode: 4,
      folderName: 'Example Anime 04',
      filename: '04.mkv',
      keep: true,
    },
    {
      name: 'folder-only release remains supported',
      episode: 4,
      folderName: 'Example Anime 04',
      filename: undefined,
      keep: true,
    },
    {
      name: 'full path cannot override wrong basename',
      episode: 4,
      filename: 'Example Anime 04/105.mkv',
      keep: false,
    },
    {
      name: 'zero local episode',
      episode: 0,
      filename: 'Example Anime 00.mkv',
      keep: true,
    },
    {
      name: 'bare local episode',
      episode: 4,
      filename: 'Example Anime 04.mkv',
      keep: true,
    },
    {
      name: 'fractional episode',
      episode: 1.5,
      filename: 'Example Anime 1.5.mkv',
      keep: true,
    },
    {
      name: 'fractional episode with version',
      episode: 1.5,
      filename: 'Example Anime 1.5v2.mkv',
      keep: true,
    },
    {
      name: 'integer lookalike',
      episode: 1.5,
      filename: 'Example Anime 105.mkv',
      keep: false,
    },
    {
      name: 'wrong local episode',
      episode: 4,
      filename: 'Example Anime 05.mkv',
      keep: false,
    },
    {
      name: 'a shared suffix cannot override a different series title',
      episode: 4,
      filename: 'Another Example Anime 04.mkv',
      keep: false,
    },
    {
      name: 'a release group may precede the entry',
      episode: 4,
      filename: '[Group] Example Anime 04.mkv',
      keep: true,
    },
    {
      name: 'wrong anime entry',
      episode: 4,
      filename: 'Other Anime 04.mkv',
      keep: false,
    },
    {
      name: 'a sequel folder cannot qualify a bare filename',
      episode: 4,
      folderName: 'Example Anime Sequel',
      filename: '04.mkv',
      keep: false,
    },
    ...['Season 1', 'Other Anime'].map((folder) => ({
      name: `checks the nearest series folder through ${folder}`,
      episode: 4,
      filename: `Example Anime/${folder}/04.mkv`,
      keep: folder === 'Season 1',
    })),
    ...['04', '105'].map((number) => ({
      name: `checks tagged bare episode ${number} against the requested episode`,
      episode: 4,
      folderName: 'Example Anime',
      filename: `[Group] ${number}.mkv`,
      keep: number === '04',
    })),
    ...['10bit', '10-bit'].map((tag) => ({
      name: `a ${tag} release folder can qualify a bare filename`,
      episode: 4,
      folderName: `Example Anime [${tag}]`,
      filename: '04.mkv',
      keep: true,
    })),
    {
      name: 'a tagged release folder can qualify a bare filename',
      episode: 4,
      folderName: '[Group] Example Anime 04 [1080p]',
      filename: '04.mkv',
      keep: true,
    },
    {
      name: 'wrapped folder and filename',
      episode: 4,
      folderName: 'Known Alias',
      filename: '04.mkv',
      keep: true,
    },
  ]) {
    it(fixture.name, async (t) => {
      t.mock.method(SettingsRepository, 'getAll', async () => []);
      t.mock.method(SettingsRepository, 'getVersion', async () => 0);
      await settingsStore.initialise();
      t.mock.method(AnimeDatabase, 'getInstance', () => ({
        getEntryById: async () => entry,
      }));
      const userData = {
        seasonEpisodeMatching: { enabled: true, strict: true },
        titleMatching: { enabled: true, mode: 'exact' },
      } as UserData;
      const context = await StreamContext.create(
        'series',
        'kitsu:1:4',
        userData
      );
      // Fractional release matching is also used with externally supplied coordinates.
      Object.defineProperty(context, 'animeEpisode', {
        value: fixture.episode,
      });
      t.mock.method(context, 'getMetadata', async () => ({
        title: 'Example Anime',
        titles: [{ title: 'Example Anime' }, { title: 'Known Alias' }],
        relativeAbsoluteEpisode: fixture.episode,
      }));
      t.mock.method(context, 'getReleaseDates', async () => undefined);
      t.mock.method(context, 'getEpisodeAirDate', async () => undefined);
      t.mock.method(context, 'getEpisodeRuntime', async () => undefined);
      const stream = {
        id: 'test',
        type: 'p2p',
        filename: fixture.filename,
        folderName: fixture.folderName,
        addon: { name: 'Test', preset: { id: 'test' } },
        parsedFile: {
          title: (fixture.filename ?? fixture.folderName ?? '').replace(
            /\.mkv$/,
            ''
          ),
          audioChannels: [],
          visualTags: [],
          audioTags: [],
          languages: [],
          subtitles: [],
        },
      } as ParsedStream;
      const result = await new StreamFilterer(userData).filter(
        [stream],
        context
      );
      assert.equal(result.length, fixture.keep ? 1 : 0);
    });
  }
});

describe('overlapping bare-episode aliases', () => {
  it('preserves the full release identity when a shorter suffix appears first', async (t) => {
    t.mock.method(SettingsRepository, 'getAll', async () => []);
    t.mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    const context = {
      type: 'series',
      id: 'kitsu:1:4',
      isAnime: true,
      animeEpisode: 4,
      animeEntry: {
        title: 'Original Title',
        synonyms: ['Shared Name', 'Distinctive Shared Name'],
      },
      parsedId: { season: '1', episode: '4' },
      getMetadata: async () => ({
        title: 'Distinctive Shared Name',
        titles: [{ title: 'Distinctive Shared Name' }],
        relativeAbsoluteEpisode: 4,
      }),
      getReleaseDates: async () => undefined,
      getEpisodeAirDate: async () => undefined,
      getEpisodeRuntime: async () => undefined,
      getPermittedPatterns: async () => ({
        permitted: new Set<string>(),
        unrestricted: true,
      }),
      toExpressionContext: () => ({}),
    } as unknown as StreamContext;
    const streams = [
      'Distinctive Shared Name 04.mkv',
      'Shared Name 04.mkv',
    ].map((filename, i) => ({
      id: String(i),
      type: 'p2p',
      filename,
      parsedFile: {
        title: filename.replace(/\.mkv$/, ''),
        audioChannels: [],
        visualTags: [],
        audioTags: [],
        languages: [],
        subtitles: [],
      },
      addon: { name: 'Test', preset: { id: 'test' } },
    })) as ParsedStream[];
    const result = await new StreamFilterer({
      titleMatching: { enabled: true, mode: 'exact', similarityThreshold: 1 },
      seasonEpisodeMatching: { enabled: true, strict: true },
    } as UserData).filter(streams, context);
    assert.deepEqual(
      result.map((stream) => stream.id),
      ['0']
    );
  });
});

it('requires part evidence for an entry-local episode with a shared synonym', async (t) => {
  t.mock.method(SettingsRepository, 'getAll', async () => []);
  t.mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
  const part = {
    rid: 2,
    title: 'Bleach Part 4',
    synonyms: ['Bleach'],
    type: AnimeType.TV,
    ids: { malId: 91234, thetvdbId: 74796 },
    tvdb: { seasonNumber: 17, fromEpisode: 41 },
  };
  t.mock.method(AnimeRepository, 'findCandidates', async (key) =>
    key === 'malId'
      ? [part]
      : [
          part,
          {
            rid: 1,
            title: 'Bleach',
            type: AnimeType.TV,
            ids: { thetvdbId: 74796 },
          },
        ]
  );
  t.mock.method(MetadataService.prototype, 'getMetadata', async () => ({
    title: 'Bleach',
    titles: [{ title: 'Bleach' }, { title: part.title }],
  }));
  const userData = {
    seasonEpisodeMatching: { enabled: true, strict: true },
    titleMatching: { enabled: true, mode: 'exact' },
  } as UserData;
  const context = await StreamContext.create('series', 'mal:91234:8', userData);
  const streams = ['Bleach', 'Bleach Part 4'].map(
    (title) =>
      ({
        id: title,
        type: 'p2p',
        filename: title + ' - 08 [1080p].mkv',
        parsedFile: { title, episodes: [8] },
        addon: { name: 'Test', preset: { id: 'test' } },
      }) as ParsedStream
  );
  streams.push({ ...streams[0], id: 'batch', folderName: part.title });
  assert.deepEqual(
    (await new StreamFilterer(userData).filter(streams, context)).map(
      (s) => s.id
    ),
    [part.title, 'batch']
  );
});
