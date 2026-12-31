import { describe, it, before, after, mock } from 'node:test';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { RegexAccess } from '../utils/regex-access.js';
import { NativeService } from '../debrid/aiostreams.js';
import { processNZBs } from '../builtins/utils/debrid.js';
import assert from 'node:assert/strict';
import '../index.js';
import StreamFilterer from './filterer.js';
import FileParser from '../parser/file.js';
import { parseTorrentTitleCached } from '../parser/title.js';
import {
  recoverAnimeRelease,
  isRecoveredAnimeEpisodeWrong,
} from '../parser/anime-release.js';
import {
  isTitleWrong,
  isEpisodeWrong,
  selectFileInTorrentOrNZB,
} from '../debrid/utils.js';
import type { ParsedStream, UserData } from '../db/schemas.js';
import type { StreamContext } from './context.js';
import type { DebridDownload } from '../debrid/base.js';

const names = [
  'HorribleSubs One Piece 110 1080p',
  'HorribleSubs One Piece 110 720p',
  '[K-F] One Piece 110 [3CD64B59]',
  '[K-F]_One_Piece_110_[3CD64B59].avi',
  'HorribleSubs One Piece 110 720p.mkv',
];
const metadata = {
  isAnime: true,
  titles: ['One Piece'],
  season: 7,
  episode: 19,
  absoluteEpisode: 110,
};
function stream(filename: string, id = filename): ParsedStream {
  return {
    id,
    filename,
    type: 'usenet',
    parsedFile: FileParser.parse(filename),
    addon: { name: 'Test', preset: { id: 'newznab' } },
  } as ParsedStream;
}
function context(kitsu: boolean): StreamContext {
  return {
    type: 'series',
    id: kitsu ? 'kitsu:12:110' : 'tt0388629:7:19',
    isAnime: true,
    parsedId: { season: kitsu ? 1 : 7, episode: kitsu ? 110 : 19 },
    getPermittedPatterns: async () => ({ allowed: [], denied: [] }),
    getMetadata: async () => ({
      title: 'One Piece',
      titles: [{ title: 'One Piece', language: 'en' }],
      year: 1999,
      absoluteEpisode: 110,
      relativeAbsoluteEpisode: 110,
    }),
    getReleaseDates: async () => undefined,
    getEpisodeAirDate: async () => undefined,
    getEpisodeRuntime: async () => undefined,
    toExpressionContext: () => ({}),
  } as unknown as StreamContext;
}
const userData = {
  titleMatching: {
    enabled: true,
    mode: 'exact',
    similarityThreshold: 0.96,
    ambiguousResults: 'discard',
  },
  seasonEpisodeMatching: { enabled: true, strict: true },
} as UserData;

describe('anime NZB recovery through validation, matching and selection', () => {
  it('recovers anime-typed requests without admitting wrong episodes or movie requests', async () => {
    const title = 'Harbour Adventure';
    const request = {
      ...context(true),
      getMetadata: async () => ({
        title,
        titles: [{ title, language: 'en' }],
        absoluteEpisode: 110,
        relativeAbsoluteEpisode: 110,
      }),
    } as unknown as StreamContext;
    const config = {
      ...userData,
      titleMatching: { ...userData.titleMatching, similarityThreshold: 1 },
    } as UserData;
    for (const type of ['series', 'anime']) {
      const releases = (['usenet', 'stremio-usenet'] as const).flatMap(
        (source) =>
          [110, 111].map((episode) => ({
            ...stream(
              `OtherSubs ${title} ${episode} 720p`,
              `${source}-${episode}`
            ),
            type: source,
          }))
      );
      const kept = await new StreamFilterer(config).filter(releases, {
        ...request,
        type,
      } as StreamContext);
      assert.equal(kept.length, 2, type);
      for (const item of kept) {
        assert.equal(item.parsedFile?.title, title);
        assert.deepEqual(item.parsedFile?.episodes, [110]);
      }
    }
    for (const overrides of [
      { type: 'anime', isAnime: false },
      { type: 'series', isAnime: false },
      { type: 'unknown', isAnime: true },
      { type: 'movie', isAnime: true },
    ]) {
      const input = stream(`OtherSubs ${title} 110 720p`);
      assert.deepEqual(
        await new StreamFilterer(config).filter([input], {
          ...request,
          ...overrides,
        } as StreamContext),
        []
      );
    }
  });

  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    mock.method(RegexAccess, 'isRegexAllowed', async () => false);
  });
  after(() => mock.restoreAll());

  it('keeps Hyouge Mono episode 08 through NZB validation and exact stream matching', async (t) => {
    t.mock.method(NativeService.prototype, 'checkNzbs', async () => []);
    const id = 'tt1865731:1:8';
    const title = 'Hyouge Mono';
    const name =
      '[mottoj] Hyouge Mono - 08 (BDRip 1280x720 x264 Hi10p AAC Chap)';
    const candidates = [
      name,
      name.replace(' - 08 ', ' - 09 '),
      name.replace(' - 08 ', ' - 08-09 '),
      name.replace(' Mono - ', ' Mono Returns - '),
      name.replace('AAC Chap', 'AAC Chap Movie'),
      name.replace(' - 08 ', ' S02E08 '),
    ];
    const found = await processNZBs(
      candidates.map((title, index) => ({
        type: 'usenet' as const,
        title,
        size: 500_000_000,
        hash: String(index),
        confirmed: false,
        nzb: `https://example.com/${index}.nzb`,
      })),
      [
        {
          id: 'aiostreams',
          credential: Buffer.from(
            JSON.stringify({ aiostreamsAuth: 'test-only' })
          ).toString('base64url'),
        },
      ],
      id,
      {
        isAnime: true,
        titles: [title],
        season: 1,
        episode: 8,
        absoluteEpisode: 8,
      }
    );
    assert.deepEqual(found.errors, []);
    assert.deepEqual(
      found.results.map((item) => item.title),
      [name]
    );
    const config = {
      ...userData,
      titleMatching: { ...userData.titleMatching, similarityThreshold: 1 },
    } as UserData;
    const kept = await new StreamFilterer(config).filter(
      [stream(name), stream(candidates[1])],
      {
        ...context(false),
        id,
        parsedId: { season: 1, episode: 8 },
        getMetadata: async () => ({
          title,
          titles: [{ title, language: 'ja' }],
          absoluteEpisode: 8,
        }),
      } as unknown as StreamContext
    );
    assert.deepEqual(
      kept.map((item) => item.filename),
      [name]
    );
  });

  for (const kitsu of [true, false]) {
    it(`recovers NZBs before native Usenet validation for ${kitsu ? 'Kitsu' : 'IMDb'}`, async (t) => {
      t.mock.method(NativeService.prototype, 'checkNzbs', async () => []);
      const candidates = [
        ...names,
        'HorribleSubs One Piece 111 720p',
        'HorribleSubs One Piece 19 720p',
        'Movie One Piece 110 1080p',
      ];
      const result = await processNZBs(
        candidates.map((title, index) => ({
          type: 'usenet' as const,
          title,
          hash: String(index),
          nzb: `https://example.com/${index}.nzb`,
        })),
        [
          {
            id: 'aiostreams',
            credential: Buffer.from(
              JSON.stringify({ aiostreamsAuth: 'test-only' })
            ).toString('base64url'),
          },
        ],
        kitsu ? 'kitsu:12:110' : 'tt0388629:7:19',
        { ...metadata, season: kitsu ? 1 : 7, episode: kitsu ? 110 : 19 }
      );
      assert.deepEqual(result.errors, []);
      assert.deepEqual(
        result.results.map((item) => item.title),
        names
      );
    });
  }

  it('passes early title checks while rejecting a wrong recovered episode', () => {
    for (const name of names) {
      const recovered = recoverAnimeRelease(
        name,
        parseTorrentTitleCached(name),
        metadata
      );
      assert.equal(isTitleWrong(recovered, metadata), false);
      assert.equal(isEpisodeWrong(recovered, metadata), false);
    }
    const relative = 'HorribleSubs One Piece 19 720p';
    assert.equal(
      isRecoveredAnimeEpisodeWrong(
        recoverAnimeRelease(
          relative,
          parseTorrentTitleCached(relative),
          metadata
        ),
        metadata
      ),
      true
    );
    const wrong = 'HorribleSubs One Piece 111 720p';
    assert.equal(
      isEpisodeWrong(
        recoverAnimeRelease(wrong, parseTorrentTitleCached(wrong), metadata),
        metadata
      ),
      true
    );
  });
  for (const kitsu of [true, false]) {
    it(`retains all release forms under strict ${kitsu ? 'Kitsu' : 'IMDb'} matching`, async () => {
      const result = await new StreamFilterer(userData).filter(
        names.map((name) => stream(name)),
        context(kitsu)
      );
      assert.equal(result.length, names.length);
      for (const item of result) {
        assert.equal(item.parsedFile?.title, 'One Piece');
        assert.deepEqual(item.parsedFile?.episodes, [110]);
      }
    });
    it(`rejects wrong episodes and unrelated titles under ${kitsu ? 'Kitsu' : 'IMDb'}`, async () => {
      const result = await new StreamFilterer(userData).filter(
        [
          stream('HorribleSubs One Piece 111 720p'),
          stream('HorribleSubs One Piece 19 720p'),
          stream('Movie One Piece 110 1080p'),
        ],
        context(kitsu)
      );
      assert.equal(result.length, 0);
    });
  }
  it('does not propagate a recovered mismatch across duplicate stream ids', async () => {
    const result = await new StreamFilterer(userData).filter(
      [
        stream('HorribleSubs One Piece 111 720p', 'duplicate-id'),
        stream('HorribleSubs One Piece 110 720p', 'duplicate-id'),
      ],
      context(true)
    );
    assert.equal(result.length, 1);
    assert.equal(result[0]?.filename, 'HorribleSubs One Piece 110 720p');
  });
  for (const kitsu of [true, false]) {
    it(`rejects filename episode mismatches while preserving merged ${kitsu ? 'Kitsu' : 'IMDb'} coordinates`, async () => {
      const title = 'Harbour Adventure';
      const base = context(kitsu);
      const request = {
        ...base,
        getMetadata: async () => ({
          ...(await base.getMetadata()),
          title,
          titles: [{ title, language: 'en' }],
        }),
      } as StreamContext;
      const season = kitsu ? 1 : 7;
      const episode = kitsu ? 110 : 19;
      const folder = `${title} S${season}E${episode}`;
      for (const type of ['series', 'anime']) {
        for (const source of ['usenet', 'stremio-usenet'] as const) {
          const releases = [110, 111, 19].map((rawEpisode) => ({
            ...stream(
              `OtherSubs ${title} ${rawEpisode} 720p`,
              `${source}-${rawEpisode}`
            ),
            type: source,
            folderName: folder,
            parsedFile: FileParser.parse(folder),
          }));
          // A matching raw filename must not erase a conflicting folder either.
          const conflicting = {
            ...stream(`OtherSubs ${title} 110 720p`, `${source}-conflicting`),
            type: source,
            folderName: `${title} S${season}E${episode + 1}`,
            parsedFile: FileParser.parse(`${title} S${season}E${episode + 1}`),
          };
          const inputs = [...releases, conflicting];
          const cached = inputs.map((item) =>
            structuredClone(parseTorrentTitleCached(item.filename!))
          );
          const result = await new StreamFilterer(userData).filter(inputs, {
            ...request,
            type,
          } as StreamContext);
          assert.deepEqual(
            result.map((item) => item.filename),
            [`OtherSubs ${title} 110 720p`]
          );
          for (const item of inputs) {
            assert.deepEqual(item.parsedFile?.seasons, [season]);
            assert.deepEqual(item.parsedFile?.episodes, [
              item === conflicting ? episode + 1 : episode,
            ]);
          }
          assert.deepEqual(
            inputs.map((item) => parseTorrentTitleCached(item.filename!)),
            cached
          );
        }
      }
    });
  }
  it('selects the matching inner video during playback without mutating parsing', async () => {
    const files = [19, 110, 111].map((ep, index) => ({
      name: `OtherSubs One Piece ${ep} 720p.mkv`,
      index,
      size: 100000000,
    }));
    const parsed = new Map(
      files.map((file) => [file.name, parseTorrentTitleCached(file.name)])
    );
    const original = structuredClone(parsed);
    const selected = await selectFileInTorrentOrNZB(
      {
        type: 'usenet',
        title: names[0],
        hash: 'test',
        nzb: 'https://example.com/test.nzb',
      },
      { files, status: 'cached' } as DebridDownload,
      parsed,
      metadata
    );
    assert.equal(selected?.index, 1);
    assert.deepEqual(parsed, original);
  });
});
