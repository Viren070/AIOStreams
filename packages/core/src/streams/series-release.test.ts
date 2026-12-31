import { describe, it, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { RegexAccess } from '../utils/regex-access.js';
import { filterTorrentsBeforeFetch } from '../builtins/utils/debrid.js';
import FileParser from '../parser/file.js';
import { parseTorrentTitleCached } from '../parser/title.js';
import { recoverSeriesRelease } from '../parser/series-release.js';
import StreamFilterer from './filterer.js';
import type { ParsedStream, UserData } from '../db/schemas.js';
import type { StreamContext } from './context.js';

const show = 'Jeen-Yuhs: A Kanye Trilogy';
const full =
  'jeen-yuhs.A.Kanye.Trilogy.S01E03.act.iii.AWAKENING.1080p.NF.WEB-DL.DDP5.1.x264-TEPES.mkv';
const raven = 'Extrapolations.S01E01.2037.A.Raven.Story.1080p.ATVP.WEB-DL.mkv';
const episode = '2037: A Raven Story';
const config = {
  titleMatching: {
    enabled: true,
    mode: 'exact',
    similarityThreshold: 1,
    ambiguousResults: 'discard',
  },
  episodeTitleMatching: { enabled: true, similarityThreshold: 1 },
  seasonEpisodeMatching: { enabled: true, strict: true },
  yearMatching: { enabled: true, tolerance: 0 },
} as UserData;
function filter(
  names: string[],
  title: string,
  episodeTitle: string,
  number = 1,
  type = 'usenet',
  options = config
) {
  const context = {
    type: 'series',
    id: 'tt1234567:1:' + number,
    isAnime: false,
    parsedId: { season: 1, episode: number },
    getMetadata: async () => ({
      title,
      titles: [{ title, language: 'en' }],
      year: 2023,
      releaseYears: [2023],
      episodeTitles: [{ title: episodeTitle, language: 'en' }],
    }),
    getEpisodeRuntime: async () => undefined,
    getReleaseDates: async () => undefined,
    getEpisodeAirDate: async () => undefined,
    getPermittedPatterns: async () => ({ allowed: [], denied: [] }),
    toExpressionContext: () => ({}),
  } as unknown as StreamContext;
  return new StreamFilterer(options).filter(
    names.map(
      (filename) =>
        ({
          filename,
          id: filename,
          type,
          parsedFile: FileParser.parse(filename),
          addon: { name: 'Test', preset: { id: 'newznab' } },
        }) as ParsedStream
    ),
    context
  );
}

describe('metadata-confirmed series release recovery', () => {
  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    mock.method(RegexAccess, 'isRegexAllowed', async () => false);
  });
  after(() => mock.restoreAll());
  it('keeps a collection word in the title across sources without rewriting the shared parse', async () => {
    const original = parseTorrentTitleCached(full);
    for (const type of ['usenet', 'stremio-usenet', 'debrid', 'p2p', 'http']) {
      const kept = await filter(
        [
          full,
          full.replace('E03', 'E02'),
          full.replace('Trilogy', 'Trilogy.Returns'),
          full.replace('Trilogy', 'Trilogy.2011'),
        ],
        show,
        'act iii AWAKENING',
        3,
        type
      );
      assert.deepEqual(
        kept.map((s) => s.filename),
        [full],
        type
      );
      assert.equal(kept[0].parsedFile?.title, show);
    }
    assert.equal(original.title, 'jeen-yuhs A Kanye');
    const joined = full.replace('jeen-yuhs', 'JeenYuhs');
    assert.equal(
      (await filter([joined], show, 'act iii AWAKENING', 3))[0]?.parsedFile
        ?.title,
      show
    );
  });
  it('handles accents on either side of strict series and episode matching', async () => {
    for (const [raw, known] of [
      ['Seven', 'Sevën'],
      ['Sevën', 'Seven'],
      ['Seve\u0308n', 'Seven'],
    ]) {
      const filename =
        raw + '.Trilogy.S01E01.2037.A.Cafe.Story.1080p.WEB-DL.mkv';
      const title = known + ' Trilogy';
      const original = structuredClone(parseTorrentTitleCached(filename));
      const kept = await filter([filename], title, '2037: A Café Story');
      assert.equal(kept[0]?.parsedFile?.title, title);
      assert.equal(kept[0]?.parsedFile?.episodeTitle, '2037: A Café Story');
      assert.deepEqual(parseTorrentTitleCached(filename), original);
      const torrent = { type: 'torrent' as const, title: filename };
      assert.deepEqual(
        await filterTorrentsBeforeFetch([torrent], {
          titles: [title],
          season: 1,
          episode: 1,
        }),
        [torrent]
      );
    }
  });
  it('keeps digits, script changes, extra words and word boundaries significant', () => {
    for (const raw of [
      'Se7en',
      'Sev\u0435n',
      'Sev.en',
      'Seven.Returns',
      'Seven+',
    ]) {
      const name = raw + '.Trilogy.S01E01.Pilot.1080p.mkv';
      const parsed = FileParser.parse(name);
      assert.equal(
        recoverSeriesRelease(name, parsed, {
          titles: ['Seven Trilogy'],
          season: 1,
          episode: 1,
        }),
        parsed,
        raw
      );
    }
  });
  it('also recovers season packs and titles before torrent fetch', async () => {
    const pack =
      'Jeen-yuhs A Kanye Trilogy S01 1080p NF WEBRip DDP5 1 x264-TEPES';
    const request = { titles: [show], season: 1, episode: 3 };
    assert.equal(
      recoverSeriesRelease(pack, FileParser.parse(pack), request).title,
      show
    );
    const torrents = [
      full,
      pack,
      full.replace('E03', 'E02'),
      'Unrelated.S01E03.1080p',
    ].map((title) => ({ type: 'torrent' as const, title }));
    assert.deepEqual(
      (await filterTorrentsBeforeFetch(torrents, request)).map((t) => t.title),
      [full, pack]
    );
  });
  it('recovers the episode year and keeps genuine release-year and episode checks', async () => {
    for (const type of ['usenet', 'debrid']) {
      const kept = await filter(
        [
          raven,
          raven.replace('2037.A.Raven.Story', '2037'),
          raven.replace('Raven', 'Crow'),
          raven.replace('E01', 'E02'),
          raven.replace('S01', '2011.S01'),
          raven.replace('Story', 'Story.Part.2'),
        ],
        'Extrapolations',
        episode,
        1,
        type
      );
      assert.deepEqual(
        kept.map((s) => s.filename),
        [raven]
      );
      assert.equal(kept[0].parsedFile?.episodeTitle, episode);
      assert.equal(kept[0].parsedFile?.year, undefined);
    }
    assert.equal(parseTorrentTitleCached(raven).year, '2037');
  });
  it('does not fabricate a release year under strict series matching', async () => {
    const options = {
      ...config,
      yearMatching: {
        ...config.yearMatching,
        strict: true,
        strictTypes: ['series'],
      },
    } as UserData;
    assert.deepEqual(
      await filter([raven], 'Extrapolations', episode, 1, 'usenet', options),
      []
    );
  });
  it('restores a trailing language or year only as part of the expected episode', async () => {
    for (const title of [
      'Speaking English',
      'The German',
      'Lost in French',
      'A Raven Story 2037',
    ]) {
      const name =
        'Demo.Show.S01E01.' + title.replaceAll(' ', '.') + '.1080p.WEB-DL.mkv';
      const original = FileParser.parse(name);
      const kept = await filter([name], 'Demo Show', title);
      assert.equal(kept[0]?.parsedFile?.episodeTitle, title);
      assert.deepEqual(kept[0].parsedFile?.languages, original.languages);
    }
  });
  it('preserves year suffix reconciliation for the series itself', async () => {
    const name = 'Harbour.2037.S01E01.Pilot.1080p.WEB-DL.mkv';
    const kept = await filter([name], 'Harbour 2037', 'Pilot');
    assert.equal(kept[0]?.parsedFile?.title, 'Harbour 2037');
    assert.equal(kept[0]?.parsedFile?.year, undefined);
  });
  it('does not treat a trailing audio tag as evidence for a different title', async () => {
    const name = 'Demo.Show.S01E01.Speaking.English.1080p.WEB-DL.mkv';
    const parsed = FileParser.parse(name);
    assert.equal(
      recoverSeriesRelease(name, parsed, {
        titles: ['Demo Show'],
        season: 1,
        episode: 1,
        episodeTitles: [{ title: 'Speaking German' }],
      }),
      parsed
    );
  });
  it('leaves uncertain, conflicting or merged evidence untouched', () => {
    const request = {
      titles: ['Extrapolations'],
      season: 1,
      episode: 1,
      episodeTitles: [{ title: episode }],
    };
    const parsed = FileParser.parse(raven);
    for (const filename of [
      raven.replace('S01E01', 'S01E01E02'),
      raven.replace('Extrapolations', 'Other'),
      raven.replace('2037', '2038'),
      raven.replace('S01', 'S02'),
      raven.replace('Story', 'Story.2017'),
      raven.replace('Story', 'Story.Returns'),
    ]) {
      assert.equal(
        recoverSeriesRelease(filename, parsed, request),
        parsed,
        filename
      );
    }
    for (const year of ['2019', '2023']) {
      assert.equal(
        recoverSeriesRelease(
          raven,
          parsed,
          request,
          'Extrapolations.' + year + '.S01'
        ).year,
        year
      );
    }
    assert.equal(
      recoverSeriesRelease(raven.replaceAll('.', '_'), parsed, request).year,
      undefined
    );
    assert.equal(
      recoverSeriesRelease(raven, parsed, { ...request, episodeTitles: [] }),
      parsed
    );
    for (const override of [
      { episodes: [2] },
      { seasons: [2] },
      { episodeTitle: 'Other Episode' },
      { year: '2019' },
    ]) {
      const merged = { ...parsed, ...override };
      assert.equal(recoverSeriesRelease(raven, merged, request), merged);
    }
  });
});
