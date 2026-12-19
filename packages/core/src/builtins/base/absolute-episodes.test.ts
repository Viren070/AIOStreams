import assert from 'node:assert/strict';
import { it } from 'node:test';
import { AnimeDatabase, IdParser } from '../../utils/index.js';
import { settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { MetadataService } from '../../metadata/service.js';
import { createLogger } from '../../logging/logger.js';
import {
  BaseDebridAddon,
  BaseDebridConfigSchema,
  type BaseDebridConfig,
  type SearchMetadata,
} from './debrid.js';

import type { AnimeEntry } from '../../anime-database/types.js';
import {
  precedingEpisodes,
  resolveAnimeEpisodes,
} from '../../anime-database/episode-numbers.js';
import {
  mapExternalEpisodeToTmdb,
  mapExternalEpisodeToTvdb,
} from '../../anime-database/episode-coordinates.js';
import { matchAnimeAbsolute } from '../../anime-database/episode-pairs.js';
import { parseTorrentTitleCached } from '../../parser/title.js';
import { StreamContext } from '../../streams/context.js';
import StreamFilterer from '../../streams/filterer.js';
import type { UserData, ParsedStream } from '../../db/schemas.js';
import { StreamSelector } from '../../parser/streamExpression.js';
import { isItemMatch } from '../library/matching.js';
import {
  processTorrents,
  processNZBs,
  processTorrentsForP2P,
  filterTorrentsBeforeFetch,
} from '../utils/debrid.js';
import { TorboxDebridService } from '../../debrid/torbox.js';
import { SeaDexAddon } from '../seadex/addon.js';
import { SeaDexDataset } from '../seadex/dataset.js';
import { NativeService } from '../../debrid/aiostreams.js';
import { StremThruService } from '../../debrid/stremthru.js';
import { resolveServiceWrappedStreams } from '../../main/serviceWrapper.js';
import FileParser from '../../parser/file.js';
import {
  hashNzbUrl,
  metadataStore,
  fileInfoStore,
} from '../../debrid/utils.js';
import type { TestContext } from 'node:test';
class SearchProbe extends BaseDebridAddon<BaseDebridConfig> {
  readonly id = 'probe';
  readonly name = 'probe';
  readonly version = '1';
  readonly logger = createLogger('test');
  protected async _searchTorrents() {
    return [];
  }
  protected async _searchNzbs() {
    return [];
  }
  metadata(id: string) {
    return this._getSearchMetadata(IdParser.parse(id, 'series')!, 'series');
  }
  queries(id: string, metadata: SearchMetadata, titleLanguages = ['all']) {
    return this.buildQueries(IdParser.parse(id, 'series')!, metadata, {
      titleLanguages,
    });
  }
}

const counts = (...sizes: number[]) =>
  sizes.map((episode_count, i) => ({ season_number: i + 1, episode_count }));
const saint = {
  title: 'Saint Seiya',
  mappings: { imdbId: 'tt0161952', thetvdbId: 72775, themoviedbId: 42444 },
  imdb: { seasonNumber: 1, fromEpisode: 1 },
  tvdb: { seasonNumber: 1 },
  tmdb: { seasonNumber: 1 },
  episodeMappings: [
    { anidbSeason: 1, tvdbSeason: 2, start: 74, end: 99, offset: -73 },
    { anidbSeason: 1, tvdbSeason: 3, start: 100, end: 114, offset: -99 },
  ],
} as AnimeEntry;
const onePiece = {
  title: 'One Piece',
  mappings: {
    imdbId: 'tt0388629',
    thetvdbId: 81797,
    themoviedbId: 37854,
    anilistId: 21,
  },
  imdb: { seasonNumber: 1, fromEpisode: 1, nonImdbEpisodes: [590] },
  episodeMappings: [
    { anidbSeason: 1, tvdbSeason: 10, start: 196, end: 226, offset: -195 },
    { anidbSeason: 1, tvdbSeason: 12, start: 326, end: 381, offset: -325 },
    { anidbSeason: 1, tmdbSeason: 7, start: 196, end: 228, offset: -195 },
    { anidbSeason: 1, tmdbSeason: 10, start: 337, end: 381, offset: -336 },
  ],
} as AnimeEntry;
const aired = counts(8, 22, 17, 13, 9, 22, 39, 13, 52, 31, 99, 56);
const fixtures = new (class extends StreamSelector {
  make(overrides: Partial<ParsedStream>) {
    return this.createTestStream(overrides);
  }
})({});
async function setup(t: TestContext, entry: AnimeEntry, seasons: typeof aired) {
  t.mock.method(SettingsRepository, 'getAll', async () => []);
  t.mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
  t.mock.method(AnimeDatabase, 'getInstance', () => ({
    getEntryById: async () => entry,
  }));
  t.mock.method(MetadataService.prototype, 'getMetadata', async () => ({
    title: entry.title,
    titles: [{ title: entry.title }],
    seasons,
  }));
  const probe = new SearchProbe({ services: [] }, BaseDebridConfigSchema);
  const config = {
    seasonEpisodeMatching: { enabled: true, strict: true },
    titleMatching: {
      enabled: true,
      mode: 'exact',
      similarityThreshold: 0.96,
      ambiguousResults: 'discard',
    },
  } as UserData;
  return async (id: string, expected: number) => {
    const meta = await probe.metadata(id);
    const context = await StreamContext.create('series', id, config);
    const filter = await context.getMetadata();
    for (const m of [meta, filter]) {
      assert.equal(m?.absoluteEpisode, expected, id);
      assert.equal(m?.animeAbsoluteEpisode, expected, id);
    }
    return {
      meta,
      queries: probe.queries(id, meta),
      async keep(
        names: string[],
        type: ParsedStream['type'],
        folderName?: string
      ) {
        const streams = names.map((filename, i) =>
          fixtures.make({
            id: String(i),
            filename,
            folderName,
            type,
            parsedFile: { ...parseTorrentTitleCached(filename) },
          })
        );
        return (await new StreamFilterer(config).filter(streams, context)).map(
          (s) => s.filename
        );
      },
    };
  };
}

it('uses bounded TVDB rules when the catalog flattens all seasons', async (t) => {
  const request = await setup(t, saint, counts(114));
  for (const [season, episode, correct, wrong] of [
    [2, 19, 92, 133],
    [3, 15, 114, 129],
  ]) {
    for (const prefix of ['tt0161952', 'tvdb:72775']) {
      const id = prefix + ':' + season + ':' + episode;
      const parsed = IdParser.parse(id, 'series')!;
      assert.deepEqual(mapExternalEpisodeToTmdb(parsed, saint), {
        seasonNumber: 1,
        episodeNumber: correct,
      });
      if (prefix.startsWith('tt'))
        assert.deepEqual(mapExternalEpisodeToTvdb(parsed, saint), {
          seasonNumber: season,
          episodeNumber: episode,
        });
      const { meta, queries, keep } = await request(id, correct);
      assert.equal(meta.relativeAbsoluteEpisode, correct);
      assert.ok(
        queries.some((q) => q.endsWith(' ' + correct)),
        JSON.stringify(queries)
      );
      assert.ok(!queries.some((q) => q.includes(String(wrong))));
      const names = [
        'Saint Seiya S0' + season + 'E' + episode + '.mkv',
        ...[correct, wrong, 132].flatMap((n) => [
          'Saint Seiya - ' + n + ' 1080p.mkv',
          'Saint Seiya S01E' + n + ' 1080p.mkv',
        ]),
      ];
      for (const type of ['usenet', 'debrid'] as const)
        assert.deepEqual(await keep(names, type), names.slice(0, 3), id);
    }
  }
});

const batch =
  '[A&C] One Piece - [0207-0336] [WEB] [Multi-Audio-Subs] [Batch 03]';
const filename =
  '[A&C] One Piece S07E12 (0207) (WEB HEVC 1080p) [Multi-Audio-Subs] [4ED88C18].mkv';
const collision = filename.replace('S07E12 (0207)', 'S10E12 (0348)');
const next = filename.replace('S07E12 (0207)', 'S07E13 (0208)');
const plain = 'One Piece S10E12.mkv';
const files = [collision, next, plain, filename].map((name, index) => ({
  name,
  index,
  size: (5 - index) * 1e9,
}));
it('selects explicit absolutes across providers without treating an ID as episode proof', async (t) => {
  const request = await setup(t, onePiece, aired);
  const hash = 'b'.repeat(40);
  const nzb = 'https://indexer.example/batch.nzb';
  const services = [{ id: 'torbox' as const, credential: 'test-only' }];
  for (const kind of ['checkMagnets', 'checkNzbs'] as const) {
    t.mock.method(TorboxDebridService.prototype, kind, async () => [
      {
        id: 'test',
        hash: kind === 'checkMagnets' ? hash : hashNzbUrl(nzb, false),
        name: batch,
        status: 'cached',
        files,
      },
    ]);
  }
  const torrent = {
    type: 'torrent' as const,
    title: batch,
    hash,
    sources: [],
    files,
  };
  for (const id of [
    'tt0388629:10:12',
    'tvdb:81797:10:12',
    'tmdb:37854:7:12',
    'kitsu:12:207',
    'mal:21:207',
  ]) {
    const { meta, keep } = await request(id, 207);
    const parsed = IdParser.parse(id, 'series')!;
    assert.equal(isItemMatch(filename, meta, parsed), true, id);
    assert.equal(isItemMatch(collision, meta, parsed), false, id);
    for (const confirmed of [true, false]) {
      const item = { ...torrent, confirmed };
      assert.deepEqual(
        filterTorrentsBeforeFetch(
          [filename, collision].map((title) => ({ ...item, title })),
          meta
        ).map((r) => r.title),
        [filename],
        id
      );
      const p2p = await processTorrentsForP2P([item], meta);
      const magnets = await processTorrents([item], services, id, meta);
      const nzbs = await processNZBs(
        [
          {
            type: 'usenet',
            nzb,
            title: batch,
            hash: hashNzbUrl(nzb),
            confirmed,
          },
        ],
        services,
        id,
        meta
      );
      for (const results of [p2p, magnets.results, nzbs.results])
        assert.deepEqual(
          results.map((r) => r.file?.name),
          [filename],
          id
        );
      assert.deepEqual(
        await processTorrentsForP2P(
          [{ ...item, files: files.slice(0, 2) }],
          meta
        ),
        []
      );
    }
    for (const type of ['debrid', 'usenet', 'p2p'] as const) {
      assert.deepEqual(
        await keep([filename, collision, next], type, batch),
        [filename],
        id + ' ' + type
      );
    }
  }
  for (const id of [
    'tmdb:37854:10:12',
    'tvdb:81797:12:23',
    'tt0388629:12:23',
    'kitsu:12:348',
  ]) {
    const native = await request(id, 348);
    assert.deepEqual(await native.keep([filename, collision], 'debrid'), [
      collision,
    ]);
  }
  const imdb = await request('tt0388629:10:12', 207);
  const bare = 'One Piece - 0207.mkv';
  assert.deepEqual(await imdb.keep([plain, bare], 'debrid'), [plain, bare]);
  const previous = await request('kitsu:12:131', 131);
  const name =
    '[A&C] One Piece - 0131 [R2J DVDrip] [Multi-Audio-Subs] [55073B41].mkv';
  assert.deepEqual(await previous.keep([name], 'debrid'), [name]);
  assert.deepEqual(parseTorrentTitleCached(filename).episodes, [12]);
});

it('does not invent an absolute across holes, duplicate rows, specials or split entries', () => {
  const parsed = IdParser.parse('tt0161952:3:15', 'series')!;
  const flat = counts(114);
  const noRules = { ...saint, episodeMappings: undefined };
  assert.equal(
    resolveAnimeEpisodes(parsed, noRules, flat).absoluteEpisode,
    undefined
  );
  assert.equal(
    resolveAnimeEpisodes(
      parsed,
      { ...saint, imdb: { seasonNumber: 2, fromEpisode: 5 } },
      flat
    ).absoluteEpisode,
    undefined
  );
  assert.equal(
    resolveAnimeEpisodes(
      parsed,
      {
        ...saint,
        episodeMappings: [
          ...saint.episodeMappings!,
          { anidbSeason: 1, tvdbSeason: 3, start: 101, end: 116, offset: -100 },
        ],
      },
      flat
    ).absoluteEpisode,
    undefined
  );
  const rows = counts(73, 26, 15);
  assert.equal(precedingEpisodes(rows.slice().reverse(), 1, 3), 99);
  for (const table of [
    [rows[0], rows[2]],
    rows.concat(rows[0]),
    counts(0, 26, 15),
    counts(73, -1, 15),
    flat,
  ])
    assert.equal(precedingEpisodes(table, 1, 3), undefined);
  assert.equal(
    resolveAnimeEpisodes(
      IdParser.parse('tt0161952:0:1', 'series')!,
      saint,
      rows
    ).animeAbsoluteEpisode,
    undefined
  );
});

it('recognizes single-file labels and ignores ambiguous tags and unrelated titles', () => {
  const match = (name: string, n?: number) =>
    matchAnimeAbsolute(name, parseTorrentTitleCached(name), n, [
      'One Piece',
      'Detective Conan',
    ]);
  for (const name of [
    'One Piece S07E12.207.1080p.mkv',
    'One Piece S07E12 [0207].mkv',
    'One Piece S07E12 207 WEB-DL.mkv',
    filename,
  ]) {
    assert.equal(match(name, 207), true, name);
    assert.equal(match(name, 348), false, name);
    assert.equal(match(name), undefined);
  }
  assert.equal(
    match(
      'Detective.Conan.1996.S05E10.116.1080p.BDRip.FLAC2.0.H.264-Group.mkv',
      116
    ),
    true
  );
  for (const tail of [
    '(2024)',
    '(1080)',
    '720p',
    '1080p',
    '207-209',
    '207.5',
    '[0207AD12]',
    '(0207-0208)',
    '-207',
    '[4ED88C18]',
    'S07E13 (0208)',
    'E13 (0208)',
    '(0207) [0348]',
  ])
    assert.equal(
      match('One Piece S07E12 ' + tail + '.mkv', 207),
      undefined,
      tail
    );
  assert.notEqual(match('Another Show S07E12 (0207).mkv', 207), true);
});
it('keeps continuous numbering, split entries and IMDb insertions distinct', () => {
  const id = IdParser.parse('tt0161952:2:19', 'series')!;
  const alternate = {
    ...saint,
    episodeMappings: undefined,
    imdb: { seasonNumber: 1, nonImdbEpisodes: [30] },
  };
  const rows = counts(73, 26);
  assert.equal(resolveAnimeEpisodes(id, alternate, rows).absoluteEpisode, 93);
  assert.equal(
    resolveAnimeEpisodes(
      IdParser.parse('tvdb:72775:2:19', 'series')!,
      alternate,
      rows
    ).absoluteEpisode,
    92
  );
  assert.equal(
    resolveAnimeEpisodes(
      IdParser.parse('tt0161952:2:92', 'series')!,
      alternate,
      rows,
      undefined,
      true
    ).absoluteEpisode,
    92
  );
  const split = {
    ...saint,
    imdb: { seasonNumber: 2, fromEpisode: 12 },
    episodeMappings: undefined,
  };
  const result = resolveAnimeEpisodes(id, split, rows);
  assert.equal(result.relativeAbsoluteEpisode, 8);
  assert.equal(result.animeAbsoluteEpisode, 92);
  assert.equal(
    resolveAnimeEpisodes(id, split, []).animeAbsoluteEpisode,
    undefined
  );
});

it('round trip SeaDex, TorBox and native Usenet with no network', async (t) => {
  const req = await setup(t, onePiece, aired);
  const save = t.mock.method(metadataStore(), 'set', async () => {});
  const store = fileInfoStore();
  if (store) {
    t.mock.method(store, 'set', async () => {});
    t.mock.method(store, 'flush', async () => {});
  }
  t.mock.method(SeaDexDataset, 'getInstance', () => ({
    initialise: async () => {},
    getTorrents: () => [
      { infoHash: 'b'.repeat(40), tracker: 'test', size: 200e9 },
      { infoHash: 'd'.repeat(40), tracker: 'test', size: 169e9 },
    ],
  }));
  const picks = [
    filename,
    next,
    filename.replace('S07E12 (0207)', 'S07E14 (0209)'),
  ];
  const realFiles = picks.map((name, index) => ({
    name,
    index,
    size: (index + 2) * 1e9,
  }));
  for (const provider of [TorboxDebridService, StremThruService])
    t.mock.method(provider.prototype, 'checkMagnets', async (hashes) =>
      hashes.map((hash) => ({
        hash,
        status: 'cached',
        name:
          hash[0] === 'b' ? batch : '[A&C] One Piece - [0337-0381] [Batch 04]',
        files: hash[0] === 'b' ? realFiles : [files[0]],
        size: 200e9,
      }))
    );
  t.mock.method(NativeService.prototype, 'checkNzbs', async (items) =>
    items.map(({ hash }) => ({
      hash,
      name: batch,
      status: 'cached',
      files: realFiles,
      size: 200e9,
    }))
  );
  for (const id of ['kitsu:12:207', 'tt0388629:10:12']) {
    const { meta, keep } = await req(id, 207);
    const addon = new SeaDexAddon({
      services: [{ id: 'torbox', credential: 'test-only' }],
    });
    const results = await addon.getStreams('series', id);
    assert.deepEqual(
      results.map((r) => r.behaviorHints?.filename),
      [filename],
      id + ' ' + JSON.stringify(results.map((r) => r.name))
    );
    assert.deepEqual(await keep([filename], 'debrid', batch), [filename]);
    const nzb = 'https://example.org/test.nzb';
    const resp = await processNZBs(
      [{ type: 'usenet', title: batch, nzb, hash: hashNzbUrl(nzb) }],
      [
        {
          id: 'aiostreams',
          credential: Buffer.from(
            JSON.stringify({ aiostreamsAuth: 'test-only' })
          ).toString('base64url'),
        },
      ],
      id,
      meta
    );
    assert.deepEqual(resp.errors, []);
    assert.deepEqual(
      resp.results.map((r) => r.file?.name),
      [filename]
    );
    const config = {
      services: [{ id: 'torbox', credentials: { apiKey: 'test-only' } }],
      serviceWrap: { enabled: true },
      titleMatching: {
        enabled: true,
        mode: 'exact',
        similarityThreshold: 0.96,
        ambiguousResults: 'discard',
      },
      seasonEpisodeMatching: { enabled: true, strict: true },
    } as UserData;
    const ctx = await StreamContext.create('series', id, config);
    const old = 'One Piece S09E01 (0264).mkv';
    const source = fixtures.make({
      id: 'p2p',
      type: 'p2p',
      filename: old,
      folderName: batch,
      parsedFile: { ...FileParser.parse(old), title: 'Wrong Folder' },
      torrent: { infoHash: 'b'.repeat(40), fileIdx: 57 },
    });
    const wrapped = await resolveServiceWrappedStreams(
      [source],
      ctx,
      config,
      []
    );
    const fresh = wrapped.streams.find((s) => s.type === 'debrid');
    assert.ok(fresh);
    assert.equal(fresh.filename, filename);
    assert.deepEqual(
      [
        fresh?.parsedFile?.title,
        fresh?.parsedFile?.episodes,
        fresh?.torrent?.fileIdx,
      ],
      ['One Piece', [12], 0]
    );
    assert.equal(
      (await new StreamFilterer(config).filter([fresh], ctx)).length,
      1
    );
    assert.equal(source.torrent?.fileIdx, 57);
    assert.ok(save.mock.calls.length);
    for (const call of save.mock.calls)
      assert.equal(call.arguments[1].animeAbsoluteEpisode, 207);
  }
});
it('translates provider-specific ranges in both directions and declines overlapping targets', () => {
  const parse = (id: string) => IdParser.parse(id, 'series')!;
  assert.deepEqual(mapExternalEpisodeToTvdb(parse('tmdb:42444:1:92'), saint), {
    seasonNumber: 2,
    episodeNumber: 19,
  });
  assert.deepEqual(
    mapExternalEpisodeToTmdb(parse('tvdb:81797:10:12'), onePiece),
    { seasonNumber: 7, episodeNumber: 12 }
  );
  assert.deepEqual(
    mapExternalEpisodeToTvdb(parse('tmdb:37854:10:12'), onePiece),
    { seasonNumber: 12, episodeNumber: 23 }
  );
  assert.equal(
    mapExternalEpisodeToTmdb(parse('tvdb:81797:10:12'), {
      ...onePiece,
      episodeMappings: [
        ...onePiece.episodeMappings!,
        { anidbSeason: 1, tmdbSeason: 8, start: 200, end: 210, offset: -199 },
      ],
    }),
    undefined
  );
});
