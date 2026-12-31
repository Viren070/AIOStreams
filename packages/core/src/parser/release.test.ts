import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recoverMovieRelease, recoverNzbRelease } from './release.js';
import { parseTorrentTitleCached } from './title.js';

const title = 'Harbour Mystery: The Case of Room 30';
const metadata = { mediaType: 'movie', titles: [title] };
const releases = [
  '[Group] Harbour Mystery - The Case of Room 30 (1080p) [6BD3ED0A].mkv',
  '[Group] Harbour Mystery - The Case of Room 30 [720p][3B6CFA75].mkv',
  'Harbour Mystery - The Case of Room 30 480p',
  'SubsExample-Harbour Mystery-The Case of Room 30 (1080p) [6BD3ED0A].mkv',
  'ExampleSubs.Harbour.Mystery.The.Case.of.Room.30.1080p.mkv',
  'Example-Raws_Harbour_Mystery_The_Case_of_Room_30_[720p].mkv',
];

describe('exact metadata anchored movie release recovery', () => {
  it('recovers complete dated titles whose words were parsed as release tags', () => {
    const cases = [
      [
        'South Park: Bigger, Longer & Uncut',
        'South.Park.Bigger.Longer.and.Uncut.1999.2160p.UHD.BluRay.x265-BLOW.mkv',
      ],
      [
        'South Park: Bigger, Longer & Uncut',
        'South Park Bigger, Longer &amp; Uncut (1999) 1080p WEB-DL AAC2.0 H.264-GROUP',
      ],
      ['The Stereo Room', 'The.Stereo.Room.2020.1080p.WEB-DL.x264-GROUP'],
    ];
    for (const [title, name] of cases) {
      const parsed = parseTorrentTitleCached(name);
      const before = structuredClone(parsed);
      assert.notEqual(parsed.title, title);
      const result = recoverMovieRelease(name, parsed, {
        mediaType: 'movie',
        titles: [title],
      });
      assert.deepEqual(result, { ...before, title }, name);
      assert.deepEqual(parseTorrentTitleCached(name), before);
    }
  });

  it('requires the full dated title and a recognised tail', () => {
    const name =
      'South.Park.Bigger.Longer.And.Uncut.1999.2160p.UHD.BluRay.x265-BLOW.mkv';
    const metadata = {
      mediaType: 'movie',
      titles: ['South Park: Bigger, Longer & Uncut'],
    };
    for (const variant of [
      name.replace('Uncut.', ''),
      name.replace('Uncut.', 'Uncut.Returns.'),
      name.replace('1999.', '1999.Extra.'),
      name.replace('1999.', '1999.S01E08.'),
      name.replace('-BLOW', '-Trailer'),
      name.replace('.1999.', '.'),
      name.replace('.mkv', '.nfo'),
    ]) {
      const parsed = parseTorrentTitleCached(variant);
      assert.equal(
        recoverMovieRelease(variant, parsed, metadata),
        parsed,
        variant
      );
    }
  });

  for (const name of releases) {
    it(`recovers ${name} without mutating the parser cache`, () => {
      const parsed = parseTorrentTitleCached(name);
      const before = structuredClone(parsed);
      const recovered = recoverMovieRelease(name, parsed, metadata);
      assert.equal(recovered.title, title);
      assert.deepEqual(recovered.episodes, []);
      assert.equal(recovered.episodeTitle, undefined);
      assert.deepEqual(parsed, before);
      assert.equal(parseTorrentTitleCached(name), parsed);
    });
  }
  it('supports different numeric titles and separator-only aliases', () => {
    for (const known of [
      'Adventure 13',
      'Room 1408',
      'Mission 0',
      'Racing 30 Years',
    ]) {
      const name = `[Group] ${known} (1080p) [01234567].mkv`;
      const result = recoverMovieRelease(name, parseTorrentTitleCached(name), {
        mediaType: 'movie',
        titles: [known, known.replaceAll(' ', '.')],
      });
      assert.equal(result.title, known);
      assert.deepEqual(result.episodes ?? [], []);
    }
  });
  it('preserves explicit year and country evidence', () => {
    const name = `${title} 2019 1080p.mkv`;
    const parsed = { ...parseTorrentTitleCached(name), country: 'US' };
    const recovered = recoverMovieRelease(name, parsed, metadata);
    assert.equal(recovered.year, '2019');
    assert.equal(recovered.country, 'US');
  });
  it('does not guess a movie request or repair anime episode numbering here', () => {
    const name = releases[0];
    const parsed = parseTorrentTitleCached(name);
    for (const meta of [
      undefined,
      { titles: [title] },
      { ...metadata, mediaType: 'series' },
      { ...metadata, mediaType: 'anime', isAnime: true },
      { ...metadata, titles: [] },
      { ...metadata, titles: ['The Case of Room 30'] },
    ]) {
      assert.equal(recoverMovieRelease(name, parsed, meta), parsed);
    }
  });
  for (const name of [
    '[Group] Harbour Mystery - The Case of Room 31 (1080p).mkv',
    '[Group] Harbour Mystery - Another Case of Room 30 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 01 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 30 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 E30 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 S00E01 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 S01E30 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 30-31 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 30.5 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 v2 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 Vol 1 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 Extra (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 Sample (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 Trailer (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 Directors Cut (1080p).mkv',
    'Other Movie Harbour Mystery - The Case of Room 30 (1080p).mkv',
    'Unrelated-Harbour Mystery-The Case of Room 30 (1080p).mkv',
    '[Group] Harbour Mystery - The Case of Room 30 (1080p).txt',
    '[Group] Harbour Mystery - The Case of Room 30 (1080p).nzb',
  ]) {
    it(`does not reinterpret ${name}`, () => {
      const parsed = parseTorrentTitleCached(name);
      assert.equal(recoverMovieRelease(name, parsed, metadata), parsed);
    });
  }
  it('preserves conflicting parsed coordinates', () => {
    const name = releases[0];
    for (const evidence of [
      { seasons: [0] },
      { seasons: [1] },
      { episodes: [1] },
      { episodes: [30, 31] },
      { volumes: [30] },
      { date: '2026-10-02' },
    ]) {
      const parsed = { ...parseTorrentTitleCached(name), ...evidence };
      assert.equal(recoverMovieRelease(name, parsed, metadata), parsed);
    }
  });
  it('leaves genuinely different overlapping aliases ambiguous', () => {
    const name = 'OtherSubs Harbour Mystery 30 (1080p).mkv';
    const parsed = parseTorrentTitleCached(name);
    assert.equal(
      recoverMovieRelease(name, parsed, {
        mediaType: 'movie',
        titles: ['OtherSubs Harbour Mystery 30', 'Harbour Mystery 30'],
      }),
      parsed
    );
  });
  it('keeps anime NZB recovery and wrong-episode evidence independent', () => {
    const name = 'ExampleSubs Shared Adventure 111 720p';
    const parsed = parseTorrentTitleCached(name);
    const result = recoverNzbRelease(name, parsed, {
      mediaType: 'series',
      isAnime: true,
      titles: ['Shared Adventure'],
      episode: 110,
    });
    assert.equal(result.title, 'Shared Adventure');
    assert.deepEqual(result.episodes, [111]);
  });
});

it('matches a complete movie alias containing an encoded apostrophe', () => {
  const name = releases[0].replace('Harbour', 'Harbour&#039;s');
  const alias = title.replace('Harbour', "Harbour's");
  const parsed = recoverMovieRelease(name, parseTorrentTitleCached(name), {
    ...metadata,
    titles: [alias],
  });
  assert.equal(parsed.title, alias);
  assert.ok(!parsed.episodes?.length);
});

describe('accent differences in release recovery', () => {
  it('restores numbered and dated movie titles without changing metadata spelling', () => {
    const name = '[Group] Harbour Mystery - The Case of Room 30 [720p].mkv';
    const known = 'Harbour Mystéry: The Case of Room 30';
    const original = parseTorrentTitleCached(name);
    const result = recoverMovieRelease(name, original, {
      mediaType: 'movie',
      titles: [known, title],
    });
    assert.equal(result.title, known);
    assert.deepEqual(result.episodes, []);
    assert.equal(result.group, 'Group');

    const dated = 'Söuth.Park.Bigger.Longer.and.Uncut.1999.1080p.WEB-DL.mkv';
    const movie = 'South Park: Bigger, Longer & Uncut';
    const parsed = parseTorrentTitleCached(dated);
    assert.deepEqual(
      recoverMovieRelease(dated, parsed, {
        mediaType: 'movie',
        titles: [movie],
      }),
      { ...parsed, title: movie }
    );
  });
  it('keeps the bare anime number and checks accented numbered aliases', () => {
    const name = '[Group] Cafe\u0301 Tales 08 [720p].mkv';
    const parsed = parseTorrentTitleCached(name);
    const request = { isAnime: true, titles: ['Cafe Tales'], episode: 8 };
    const result = recoverNzbRelease(name, parsed, request);
    assert.equal(result.title, 'Cafe Tales');
    assert.deepEqual(result.episodes, [8]);
    assert.equal(
      recoverNzbRelease(name, parsed, {
        ...request,
        titles: ['Cafe Tales', 'Café Tales 08'],
      }),
      parsed
    );
  });
  it('does not fold release groups or technical tags into valid syntax', () => {
    for (const name of [
      '[Gröup] Cafe Tales 08 [720p]',
      '[Group] Cafe Tales 08 (BDRíp)',
    ]) {
      const parsed = parseTorrentTitleCached(name);
      assert.equal(
        recoverNzbRelease(name, parsed, {
          isAnime: true,
          titles: ['Cafe Tales'],
          episode: 8,
        }),
        parsed
      );
    }
  });
});
