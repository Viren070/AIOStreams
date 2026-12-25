import { before, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the builtins' dependency graph.
import '../../index.js';
import { settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { createLogger } from '../../logging/logger.js';
import type { ParsedId } from '../../utils/id-parser.js';
import { BaseDebridAddon, type SearchMetadata } from './debrid.js';
import { filterMatchingReleases } from '../utils/debrid.js';
import StreamParser from '../../parser/streams.js';
import type { Stream, ParsedStream } from '../../db/schemas.js';
import {
  parseFileNames,
  selectFileInTorrentOrNZB,
  type TorrentWithSelectedFile,
  type NZBWithSelectedFile,
} from '../../debrid/utils.js';

type SelectedFile = TorrentWithSelectedFile | NZBWithSelectedFile;

// Exercise stream creation and parsing without starting addon searches.
const addon = Object.assign(Object.create(BaseDebridAddon.prototype), {
  name: 'Test',
  userData: {},
}) as {
  _createStream: (
    result: SelectedFile,
    metadataId: string,
    encryptedStoreAuths: {}
  ) => Stream;
};
const parser = Object.create(StreamParser.prototype) as {
  getSeeders: (stream: Stream, parsed: ParsedStream) => number | undefined;
};

function makeTorrent(): TorrentWithSelectedFile {
  return {
    type: 'torrent',
    title: 'Test.1080p.WEB-DL',
    hash: '0'.repeat(40),
    sources: [],
    size: 1024,
    file: { index: 0, name: 'Test.1080p.WEB-DL.mkv', size: 1024 },
  };
}

function assertSeeders(result: SelectedFile, expected: number | undefined) {
  const stream = addon._createStream(result, 'tt0000001', {});
  assert.equal(parser.getSeeders(stream, {} as ParsedStream), expected);
  if (expected === undefined) {
    assert.doesNotMatch(stream.description ?? '', /👤/u);
  } else {
    assert.ok(stream.description?.includes(`👤 ${expected}`));
  }
}

describe('BaseDebridAddon seeder metadata', () => {
  it('preserves an explicitly reported zero through stream parsing', () => {
    assertSeeders({ ...makeTorrent(), seeders: 0 }, 0);
  });

  it('preserves a positive seeder count through stream parsing', () => {
    assertSeeders({ ...makeTorrent(), seeders: 42 }, 42);
  });

  it('does not invent a zero when the seeder property is absent', () => {
    assertSeeders(makeTorrent(), undefined);
  });

  it('omits an explicitly undefined seeder count', () => {
    assertSeeders({ ...makeTorrent(), seeders: undefined }, undefined);
  });

  it('does not add seeder metadata to a Usenet result without it', () => {
    assertSeeders(
      {
        type: 'usenet',
        title: 'Test.1080p.WEB-DL',
        hash: '0'.repeat(40),
        nzb: 'https://example.com/test.nzb',
        size: 1024,
        file: { index: 0, name: 'Test.1080p.WEB-DL.mkv', size: 1024 },
      },
      undefined
    );
  });
});

describe('BaseDebridAddon fallback queries', () => {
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
      meta = { ...metadata },
      ...options
    }: {
      results?: Release[];
      id?: ParsedId;
      meta?: SearchMetadata;
      confirmed?: boolean;
      tried?: string[];
      isFatal?: (error: unknown) => boolean;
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

  it('runs when the results are only of another date', async () => {
    const results = releases('Test.Show.2024.05.06.1080p.WEB.H264-GRP');
    assert.equal((await run({}, { results })).queries.length, 2);
    const dated = releases('Test.Show.2024.05.13.1080p.WEB.H264-GRP');
    assert.deepEqual((await run({}, { results: dated })).queries, []);
  });

  it('accepts any of the air dates of a date-based show', async () => {
    const results = releases('Test.Show.2024.05.14.1080p.WEB.H264-GRP');
    const meta = {
      ...metadata,
      isDateBased: true,
      episodeAirDate: '2024-05-13',
      airDates: ['2024-05-13', '2024-05-14'],
    };
    assert.deepEqual((await run({}, { results, meta })).queries, []);
  });

  it('takes only releases that name the episode from the air date', async () => {
    await enableFallbacks('airDate');
    const undated = 'Test.Show.1080p.WEB.H264-GRP';
    const dated = 'Test.Show.13.05.24.1080p.WEB.H264-GRP';
    const numbered = 'Test.Show.S2024E12.1080p.WEB.H264-GRP';
    const { found } = await run({
      'Test Show 2024 05 13': releases(undated, dated, numbered),
    });
    assert.deepEqual(found, [dated, numbered]);
  });

  const pack = 'Test.Show.COMPLETE.1080p.WEB.H264-GRP';
  const numberedOtherDate = 'Test.Show.S2024E12.2024.05.12.1080p.WEB.H264-GRP';

  /** The file picked from a pack in which another date's file is larger. */
  async function pickFromPack(meta: SearchMetadata) {
    const files = [
      { index: 0, name: 'Test.Show.2024.05.13.1080p.mkv', size: 1024 },
      { index: 1, name: 'Test.Show.2024.05.14.1080p.mkv', size: 2048 },
    ];
    const file = await selectFileInTorrentOrNZB(
      { ...makeTorrent(), title: pack },
      { id: 1, status: 'cached', files },
      await parseFileNames([pack, ...files.map(({ name }) => name)]),
      meta
    );
    return file?.index;
  }

  it('picks the file of the air date out of a pack it found', async () => {
    const meta = { ...metadata };
    await run({ 'Test Show': releases(pack) }, { meta });
    assert.equal(await pickFromPack(meta), 0);
  });

  it('picks it when a numbered match is dated otherwise too', async () => {
    const meta = { ...metadata };
    const { found } = await run(
      { 'Test Show': releases(pack, numberedOtherDate) },
      { meta }
    );
    assert.deepEqual(found, [pack, numberedOtherDate]);
    assert.equal(await pickFromPack(meta), 0);
  });

  it('keeps numbered releases of another search dated otherwise', async () => {
    const meta = { ...metadata };
    await run({ 'Test Show': releases(pack) }, { meta });
    const otherDate = 'Test.Show.2024.05.12.1080p.WEB.H264-GRP';
    assert.deepEqual(
      filterMatchingReleases(
        releases(numberedOtherDate, otherDate),
        ({ title }) => title,
        meta
      ),
      releases(numberedOtherDate)
    );
  });

  it('leaves the air date unset when nothing matches', async () => {
    const meta = { ...metadata };
    await run({}, { meta });
    assert.deepEqual(meta, metadata);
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

  it('fails the search on a fatal error', async () => {
    await assert.rejects(
      run({ 'Test Show': new Error('bad login') }, { isFatal: () => true }),
      /bad login/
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
