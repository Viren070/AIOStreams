import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnimeDatabase, IdParser } from '../utils/index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { AnimeRepository } from '../db/repositories/anime.js';
import {
  AnimeSeason,
  AnimeType,
  type AnimeRecord,
} from '../anime-database/types.js';
import { buildAnimeEntry } from '../anime-database/builder.js';
import { isTvTmdbMapping } from '../anime-database/enrich.js';
import { mergeSources } from '../anime-database/merger.js';
import { fribbSource } from '../anime-database/sources/fribb.js';
import { animeListXmlSource } from '../anime-database/sources/anime-list-xml.js';
import { animeApiSource } from '../anime-database/sources/animeapi.js';
import { MetadataService } from './service.js';
import { IMDBMetadata } from './imdb.js';
import { IdMappingDataset } from './id-mappings.js';
import { TMDBMetadata } from './tmdb.js';
import { resolveCrossProviderIds } from './id-resolution.js';
import { DistributedLock } from '../utils/distributed-lock.js';
import { StreamContext } from '../streams/context.js';
import {
  BaseDebridAddon,
  BaseDebridConfigSchema,
  type BaseDebridConfig,
} from '../builtins/base/debrid.js';
import { createLogger } from '../logging/logger.js';
import type { ParsedStream, UserData } from '../db/schemas.js';
import { StreamSelector } from '../parser/streamExpression.js';
import { parseTorrentTitleCached } from '../parser/title.js';
import StreamFilterer from '../streams/filterer.js';

const leadingManId = 'tt0116845';
const sharedTmdbId = 46338;

const films = [
  {
    imdbId: 'tt0102928',
    tmdbId: 51415,
    anidbId: 2334,
    title: 'Silent Mobius',
    year: 1991,
  },
  {
    imdbId: 'tt0160869',
    tmdbId: 77527,
    anidbId: 2638,
    title: 'Silent Mobius 2',
    year: 1992,
  },
] as const;

class MovieSearch extends BaseDebridAddon<BaseDebridConfig> {
  readonly id = 'movie-test';
  readonly name = 'Movie Test';
  readonly version = '1';
  readonly logger = createLogger('test');

  protected async _searchTorrents() {
    return [];
  }
  protected async _searchNzbs() {
    return [];
  }

  async queries(imdbId: string) {
    const id = IdParser.parse(imdbId, 'movie')!;
    const metadata = await this._getSearchMetadata(id, 'movie');
    return this.buildQueries(id, metadata, { titleLanguages: ['all'] });
  }
}

async function initSettings(t: TestContext, mappings = true) {
  // Keep provider requests and the crosswalk completely controlled by tests.
  for (const [key, value] of Object.entries({
    ID_MAPPINGS_ENABLED: String(mappings),
    FETCH_TRAKT_ALIASES: 'false',
    TITLE_CONFLICTS_ENABLED: 'false',
    SCENE_MAPPINGS_ENABLED: 'false',
  })) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  t.mock.method(SettingsRepository, 'getAll', async () => []);
  t.mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
  t.mock.method(DistributedLock, 'getInstance', () => ({
    withLock: async (key: string, fn: () => Promise<unknown>) => {
      assert.ok(key.endsWith(':movie-tmdb-v1'));
      return { result: await fn(), cached: false };
    },
  }));
  t.mock.method(
    IMDBMetadata.prototype,
    'getCinemetaData',
    async () => undefined
  );
  t.mock.method(
    IMDBMetadata.prototype,
    'getImdbSuggestionData',
    async () => undefined
  );
}

function tmdbMock(t: TestContext) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const dispatcher = getGlobalDispatcher();
  setGlobalDispatcher(agent);
  t.after(async () => {
    try {
      agent.assertNoPendingInterceptors();
    } finally {
      setGlobalDispatcher(dispatcher);
      await agent.close();
    }
  });
  return agent.get('https://api.themoviedb.org');
}

function mockMovie(
  pool: ReturnType<typeof tmdbMock>,
  movie: { tmdbId: number; imdbId?: string; title: string; year: number }
) {
  const path = `/3/movie/${movie.tmdbId}`;
  pool.intercept({ path: `${path}?api_key=test` }).reply(200, {
    id: movie.tmdbId,
    imdb_id: movie.imdbId,
    title: movie.title,
    release_date: `${movie.year}-08-01`,
    status: 'Released',
  });
  pool
    .intercept({ path: `${path}/alternative_titles?api_key=test` })
    .reply(200, { titles: [] });
  pool.intercept({ path: `${path}/translations?api_key=test` }).reply(200, {
    id: movie.tmdbId,
    translations: [],
  });
}

it('preserves TV and movie namespaces through actual anime source parsing and merge', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'aios-movie-identity-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fribb = join(dir, 'fribb.json');
  const xml = join(dir, 'anime-list.xml');
  const api = join(dir, 'animeapi.json');
  await Promise.all([
    writeFile(
      fribb,
      JSON.stringify([
        {
          type: 'MOVIE',
          anidb_id: 2334,
          themoviedb_id: { tv: sharedTmdbId },
          season: { tmdb: 0 },
        },
        { type: 'MOVIE', anidb_id: 2638, themoviedb_id: { movie: [77527] } },
        {
          type: 'MOVIE',
          anidb_id: 3001,
          themoviedb_id: { tv: 3001 },
          season: { tmdb: 1 },
        },
      ])
    ),
    writeFile(
      xml,
      '<anime-list><anime anidbid="2334" tmdbtv="46338" tmdbseason="0"></anime></anime-list>'
    ),
    writeFile(
      api,
      JSON.stringify([
        { anidb: 2334, themoviedb: sharedTmdbId, themoviedb_type: null },
        { anidb: 3001, themoviedb: 3002, themoviedb_type: null },
        { anidb: 4001, themoviedb: 4001, themoviedb_type: 'movie' },
        { anidb: 4001, themoviedb: 4002, themoviedb_season_id: 9 },
      ])
    ),
  ]);
  const [fribbEntries, xmlEntries, apiEntries] = await Promise.all([
    Array.fromAsync(fribbSource.parse(fribb)),
    Array.fromAsync(animeListXmlSource.parse(xml)),
    Array.fromAsync(animeApiSource.parse(api)),
  ]);
  assert.equal(fribbEntries[0].tmdb?.type, 'tv');
  assert.equal(xmlEntries[0].tmdb?.type, 'tv');

  const records = mergeSources([
    { sourceId: 'fribb', entries: fribbEntries },
    { sourceId: 'anime-list-xml', entries: xmlEntries },
    { sourceId: 'animeapi', entries: apiEntries },
  ]);
  const entries = records.map(buildAnimeEntry);
  assert.deepEqual(
    entries.map((entry) => [entry.mappings.themoviedbId, entry.tmdb.type]),
    [
      [sharedTmdbId, 'tv'],
      [77527, 'movie'],
      [3002, null],
      [4002, 'tv'],
    ]
  );
  assert.equal(entries[0].tmdb.seasonNumber, 0);
  assert.equal(entries[2].tmdb.seasonNumber, 1);
  assert.equal(isTvTmdbMapping(entries[2].tmdb), false);
});

it('fixes both Silent Mobius searches with a legacy database and preserves direct movie and series IDs', async (t) => {
  await initSettings(t);
  const records: AnimeRecord[] = films.map((film, rid) => ({
    rid,
    type: AnimeType.MOVIE,
    ids: {
      imdbId: film.imdbId,
      themoviedbId: sharedTmdbId,
      anidbId: film.anidbId,
    },
    title: film.title,
    animeSeason: { year: film.year, season: AnimeSeason.SUMMER },
    tmdb: { seasonNumber: 0 },
  }));
  t.mock.method(AnimeRepository, 'findCandidates', async (provider, value) =>
    records.filter((record) => record.ids[provider] === value)
  );
  const dataset = IdMappingDataset.getInstance();
  t.mock.method(dataset, 'resolve', (mediaType, ids) => {
    assert.equal(mediaType, 'movie');
    const film = films.find((entry) => entry.imdbId === ids.imdbId);
    return film && !ids.tmdbId ? { tmdbId: film.tmdbId } : {};
  });
  const pool = tmdbMock(t);
  for (const film of films) mockMovie(pool, film);
  mockMovie(pool, {
    imdbId: leadingManId,
    tmdbId: sharedTmdbId,
    title: 'The Leading Man',
    year: 1996,
  });

  const auth = { tmdbApiKey: 'test' };
  const service = new MetadataService(auth);
  const search = new MovieSearch(
    { ...auth, services: [] },
    BaseDebridConfigSchema
  );
  const userData: UserData = {
    ...auth,
    services: [],
    yearMatching: { enabled: true, tolerance: 0, strict: true },
    titleMatching: { enabled: true, similarityThreshold: 0.96 },
  };
  const streamFactory = new (class extends StreamSelector {
    stream(overrides: Partial<ParsedStream>) {
      return this.createTestStream(overrides);
    }
  })({});
  for (const film of films) {
    const id = IdParser.parse(film.imdbId, 'movie')!;
    const metadata = await service.getMetadata(id, 'movie');
    assert.equal(metadata.tmdbId, film.tmdbId);
    assert.equal(metadata.year, film.year);
    assert.equal(metadata.title, film.title);
    const queries = await search.queries(film.imdbId);
    assert.ok(queries.includes(`${film.title.toLowerCase()} ${film.year}`));
    assert.ok(queries.every((query) => !query.includes('leading man')));
    const release = `${film.title} ${film.year} 1080p BluRay x264 FLAC 2 0-Beatrice`;
    const wrongRelease =
      'The Leading Man 1996 1080p BluRay x264 FLAC 2 0-Beatrice';
    const streams = [release, wrongRelease].map((filename) =>
      streamFactory.stream({
        id: filename,
        filename,
        parsedFile: parseTorrentTitleCached(filename),
      })
    );
    const context = await StreamContext.create('movie', film.imdbId, userData);
    assert.deepEqual(
      (await new StreamFilterer(userData).filter(streams, context)).map(
        (stream) => stream.id
      ),
      [release]
    );
    assert.equal(
      (await new MetadataService({}).getMetadata(id, 'movie')).tmdbId,
      film.tmdbId
    );
  }

  const seriesId = IdParser.parse('tmdb:46338:0:1', 'series')!;
  const tvEntry = await AnimeDatabase.getInstance().getEntryById(
    'themoviedbId',
    sharedTmdbId,
    0,
    1,
    'series'
  );
  assert.ok(tvEntry);
  assert.equal(
    resolveCrossProviderIds(seriesId, tvEntry, 'series').tmdbId,
    sharedTmdbId
  );

  const collisionId = IdParser.parse('tmdb:46338', 'movie')!;
  const movie = await service.getMetadata(collisionId, 'movie');
  assert.equal(movie.title, 'The Leading Man');
  assert.deepEqual(
    movie.titles.map((title) => title.title),
    ['The Leading Man']
  );
  assert.equal(
    (await StreamContext.create('movie', 'tmdb:46338', { services: [] }))
      .isAnime,
    false
  );

  await assert.rejects(
    new TMDBMetadata({ apiKey: 'test' }).getMetadata(
      collisionId,
      films[0].imdbId
    ),
    /TMDB movie links to IMDb tt0116845/
  );
});

it('retries a same-year IMDb mismatch by IMDb and drops a rejected ID if lookup fails', async (t) => {
  await initSettings(t);
  const pool = tmdbMock(t);
  const cases = [
    {
      imdbId: 'tt9900001',
      mapped: 99001,
      imdbResult: 99002,
      title: 'Same Year Film',
      year: 2002,
    },
    {
      imdbId: 'tt9900003',
      mapped: 99003,
      imdbResult: null,
      title: 'IMDb Only Film',
      year: 2002,
    },
  ];
  const records: AnimeRecord[] = cases.map((fixture, rid) => ({
    rid: rid + 10,
    type: AnimeType.MOVIE,
    ids: { imdbId: fixture.imdbId, themoviedbId: fixture.mapped },
    title: fixture.title,
    animeSeason: { year: fixture.year, season: AnimeSeason.SUMMER },
    tmdb: { type: 'movie' },
  }));
  t.mock.method(AnimeRepository, 'findCandidates', async (_provider, id) =>
    records.filter((record) => record.ids.imdbId === id)
  );
  t.mock.method(IdMappingDataset.getInstance(), 'resolve', () => ({}));

  const service = new MetadataService({ tmdbApiKey: 'test' });
  for (const fixture of cases) {
    pool
      .intercept({ path: `/3/movie/${fixture.mapped}?api_key=test` })
      .reply(200, {
        id: fixture.mapped,
        imdb_id: 'tt9900000',
        title: 'Unrelated Same Year Film',
        release_date: '2002-08-01',
        status: 'Released',
      });
    pool
      .intercept({
        path: `/3/find/${fixture.imdbId}?external_source=imdb_id&api_key=test`,
      })
      .reply(200, {
        movie_results: fixture.imdbResult ? [{ id: fixture.imdbResult }] : [],
        tv_results: [{ id: fixture.mapped }],
      });
    if (fixture.imdbResult) {
      // The /find match provides identity even if the movie details omit IMDb.
      mockMovie(pool, {
        ...fixture,
        tmdbId: fixture.imdbResult,
        imdbId: undefined,
      });
    }
    const metadata = await service.getMetadata(
      IdParser.parse(fixture.imdbId, 'movie')!,
      'movie'
    );
    assert.equal(metadata.tmdbId, fixture.imdbResult);
    assert.equal(metadata.year, fixture.year);
    assert.equal(metadata.title, fixture.title);
    assert.deepEqual(
      metadata.titles.map(({ title }) => title),
      [fixture.title]
    );
  }
});

it('uses the selected anime film IMDb when a Kitsu lookup has only a parent TV mapping', async (t) => {
  await initSettings(t, false);
  const imdbId = 'tt9900004';
  const record: AnimeRecord = {
    rid: 34,
    type: AnimeType.MOVIE,
    ids: { kitsuId: 99004, imdbId, themoviedbId: 99004 },
    title: 'Film With TV Specials',
    animeSeason: { year: 2004, season: AnimeSeason.SUMMER },
    tmdb: { type: 'tv' },
  };
  t.mock.method(AnimeRepository, 'findCandidates', async () => [record]);
  const crosswalk = t.mock.method(
    IdMappingDataset.getInstance(),
    'resolve',
    () => ({})
  );
  const pool = tmdbMock(t);
  pool
    .intercept({
      path: `/3/find/${imdbId}?external_source=imdb_id&api_key=test`,
    })
    .reply(200, {
      movie_results: [{ id: 99005 }],
      tv_results: [{ id: 99004 }],
    });
  mockMovie(pool, { tmdbId: 99005, imdbId, title: record.title!, year: 2004 });
  const metadata = await new MetadataService({
    tmdbApiKey: 'test',
  }).getMetadata(IdParser.parse('kitsu:99004', 'movie')!, 'movie');
  assert.equal(metadata.tmdbId, 99005);
  assert.equal(metadata.title, record.title);
  assert.equal(crosswalk.mock.callCount(), 0);
});
