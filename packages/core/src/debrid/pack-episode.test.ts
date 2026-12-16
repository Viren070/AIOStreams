import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the debrid services import each other.
import '../index.js';
import {
  parseFileNames,
  selectFileInTorrentOrNZB,
  selectableFileNames,
} from './utils.js';
import type { DebridFile, TitleMetadata } from './base.js';

const PACK = 'Some Show (2020) [TV] [1-12 of 12] [WEB-DL 720p]';

/** The size that makes `largest` the pack's largest file. */
function sizeOf(n: number, largest: number): number {
  return n === largest ? 2_000_000_000 : 1_000_000_000 + n;
}

/** A pack of episodes `from`..`to`, each named by `name`, its largest file `largest`. */
function pack(
  name: (n: number) => string,
  largest: number,
  from = 1,
  to = 12
): DebridFile[] {
  const files: DebridFile[] = [];
  for (let n = from; n <= to; n++) {
    files.push({ index: n, name: name(n), size: sizeOf(n, largest) });
  }
  return files;
}

const pad = (n: number) => String(n).padStart(2, '0');

const show = (
  episode: number,
  extra: Partial<TitleMetadata> = {}
): TitleMetadata => ({
  titles: ['Some Show'],
  year: 2020,
  season: 1,
  episode,
  absoluteEpisode: episode,
  ...extra,
});

/** With `parseTitle` false, only the file names are parsed, as for P2P. */
async function select(
  files: DebridFile[],
  metadata: TitleMetadata,
  title = PACK,
  parseTitle = true
) {
  const names = selectableFileNames(title, files);
  const parsed = await parseFileNames(parseTitle ? names : names.slice(1));
  const file = await selectFileInTorrentOrNZB(
    { title, hash: '0'.repeat(40), size: 0, type: 'torrent', sources: [] },
    { id: -1, status: 'cached', files },
    parsed,
    metadata
  );
  return file?.name;
}

describe('selectFileInTorrentOrNZB, a pack numbered only by its file names', () => {
  it('reads a number followed by a word that is no quality', async () => {
    const files = pack(
      (n) => `Some_Show_0${pad(n)}_crunchyroll_web-dl_720p.mp4`,
      9
    );
    assert.equal(
      await select(files, show(5)),
      'Some_Show_005_crunchyroll_web-dl_720p.mp4'
    );
  });

  it('reads a number at the end of the name', async () => {
    const files = [
      ...pack((n) => `Some Show ${pad(n)}.mkv`, 9),
      { index: 100, name: 'Some Show 05.ass', size: 60_000 },
    ];
    assert.equal(await select(files, show(5)), 'Some Show 05.mkv');
  });

  it('reads the first number of "N of M", not a range up to it', async () => {
    const iz = pack((n) => `Some.Show.${pad(n)}.iz.12.avi`, 9);
    assert.equal(await select(iz, show(5)), 'Some.Show.05.iz.12.avi');
    const of = pack(
      (n) => `[Grp] Some Show [TV] [${pad(n)} of 12] [1280x720 x264].mkv`,
      9
    );
    assert.equal(
      await select(of, show(5)),
      '[Grp] Some Show [TV] [05 of 12] [1280x720 x264].mkv'
    );
  });

  it('takes the file of the absolute number in a later season', async () => {
    const files = pack((n) => `Some Show ${pad(n)}.mkv`, 20, 13, 24);
    assert.equal(
      await select(files, show(3, { season: 2, absoluteEpisode: 15 })),
      'Some Show 15.mkv'
    );
  });

  it("takes tvdb's episode in a pack of tvdb's season", async () => {
    const files = pack(
      (n) => `Some_Show_S02_0${pad(n)}_crunchyroll_web-dl_720p.mp4`,
      9,
      1,
      24
    );
    assert.equal(
      await select(
        files,
        show(3, { absoluteEpisode: 27, tvdbSeason: 2, tvdbEpisode: 15 }),
        'Some Show S02 [WEB-DL 720p]'
      ),
      'Some_Show_S02_015_crunchyroll_web-dl_720p.mp4'
    );
  });

  it('keeps out a file of a shape of its own', async () => {
    const files = [
      ...pack((n) => `Some_Show_${pad(n)}_RU_HD.mp4`, 9, 2, 12),
      { index: 1, name: 'Some_Show_01_RU_HD_V2.mp4', size: 3_000_000_000 },
    ];
    assert.equal(await select(files, show(5)), 'Some_Show_05_RU_HD.mp4');
  });
});

describe('selectFileInTorrentOrNZB, a pack its names do not number', () => {
  it('keeps the largest file when the episode is not in the pack', async () => {
    // The title gives no range either, which would refuse episode 20.
    const files = pack((n) => `Some Show ${pad(n)}.mkv`, 9);
    assert.equal(
      await select(files, show(20), 'Some Show (2020) [WEB-DL 720p]'),
      'Some Show 09.mkv'
    );
  });

  it('keeps the largest file when two numbers differ in every name', async () => {
    const files = pack((n) => `Disc${100 + n}_Some Show ${pad(n)}.mkv`, 9);
    assert.equal(await select(files, show(5)), 'Disc109_Some Show 09.mkv');
  });

  it('keeps the largest file when the names are episode titles', async () => {
    const titles = ['Pilot', 'The Road', 'A Storm', 'Home', 'Ashes'];
    const files = titles.map((title, i) => ({
      index: i,
      name: `${pad(i + 1)}.${title}(Some Show)2020.BDRip.mkv`,
      size: sizeOf(i, 3),
    }));
    assert.equal(
      await select(files, show(2)),
      '04.Home(Some Show)2020.BDRip.mkv'
    );
  });

  it('keeps the largest file when the number repeats across seasons', async () => {
    const files = [
      ...pack((n) => `Some Show ${pad(n)}.mkv`, 0, 1, 6),
      ...pack((n) => `Some Show ${pad(n)}.mkv`, 4, 1, 6),
    ].map((file, index) => ({ ...file, index }));
    assert.equal(await select(files, show(5)), 'Some Show 04.mkv');
  });

  it('keeps the largest file of a pack of another season', async () => {
    const files = pack((n) => `Some Show ${pad(n)}.mkv`, 9);
    assert.equal(
      await select(
        files,
        show(5, { season: 2, absoluteEpisode: 17 }),
        'Some Show S01 [WEB-DL 720p]'
      ),
      'Some Show 09.mkv'
    );
  });

  it('keeps the largest file when two files have the absolute and the season number', async () => {
    const files = pack((n) => `Some Show ${pad(n)}.mkv`, 9, 1, 24);
    assert.equal(
      await select(files, show(3, { season: 2, absoluteEpisode: 15 })),
      'Some Show 09.mkv'
    );
  });
});

describe('selectFileInTorrentOrNZB, a pack of several seasons numbered by its file names', () => {
  const SEASONS = 'Some Show S01-S02 [WEB-DL 720p]';
  /** Season 1 named `Some_Show_NN_…`, season 2 `Some_Show_Second_NN_…`. */
  const twoSeasons = (first: number, second: number, largest: number) =>
    [
      ...pack((n) => `Some_Show_${pad(n)}_crunchyroll_720p.mp4`, -1, 1, first),
      ...pack(
        (n) => `Some_Show_Second_${pad(n)}_crunchyroll_720p.mp4`,
        largest,
        1,
        second
      ),
    ].map((file, index) => ({ ...file, index }));

  it('takes the file of the absolute number when one numbering runs through the pack', async () => {
    const files = pack((n) => `Some.Show.${pad(n)}.of.24.avi`, 9, 1, 24);
    assert.equal(
      await select(files, show(5), SEASONS),
      'Some.Show.05.of.24.avi'
    );
  });

  it('takes the absolute number over the season one in a later season', async () => {
    const files = pack(
      (n) => `Some_Show_${pad(n)}_crunchyroll_720p.mp4`,
      30,
      1,
      50
    );
    const title = 'Some Show S01-S03 [WEB-DL 720p]';
    assert.equal(
      await select(files, show(5, { season: 2, absoluteEpisode: 17 }), title),
      'Some_Show_17_crunchyroll_720p.mp4'
    );
    assert.equal(
      await select(files, show(2, { season: 3, absoluteEpisode: 40 }), title),
      'Some_Show_40_crunchyroll_720p.mp4'
    );
    const of = pack((n) => `Some.Show.${pad(n)}.of.25.avi`, 9, 1, 25);
    assert.equal(
      await select(
        of,
        show(5, { season: 2, absoluteEpisode: 18 }),
        'Some Show / Сезон: 1-2 / Серии: 1-25 из 25 [2020, WEB-DL 720p]'
      ),
      'Some.Show.18.of.25.avi'
    );
  });

  it('takes the file of the absolute number beside a feature of its own', async () => {
    const files = pack(
      (n) => `Some_Show_${pad(n)}_crunchyroll_720p.mp4`,
      9,
      1,
      37
    );
    const title = 'Some Show S01-S03 [WEB-DL 720p]';
    const movie = { index: 100, name: 'Some Show The Movie.mkv', size: 3e9 };
    assert.equal(
      await select([...files, movie], show(5), title),
      'Some_Show_05_crunchyroll_720p.mp4'
    );
    const specials = ['OVA', 'SP'].map((kind, i) => ({
      index: 101 + i,
      name: `Some_Show_${kind}_crunchyroll_720p.mp4`,
      size: 1_500_000_000,
    }));
    assert.equal(
      await select([...files, ...specials], show(5), title),
      'Some_Show_05_crunchyroll_720p.mp4'
    );
  });

  it('keeps the largest file when the number is the season episode, not the absolute one', async () => {
    const files = pack(
      (n) => `Some_Show_${pad(n)}_crunchyroll_web-dl_720p.mp4`,
      14,
      1,
      24
    );
    assert.equal(
      await select(
        files,
        show(5, { season: 3, absoluteEpisode: 29 }),
        'Some Show S01-S03 [WEB-DL 720p]'
      ),
      'Some_Show_14_crunchyroll_web-dl_720p.mp4'
    );
  });

  it("keeps the largest file when the number is another season's", async () => {
    assert.equal(
      await select(
        twoSeasons(13, 12, 1),
        show(5, { season: 2, absoluteEpisode: 18 }),
        SEASONS
      ),
      'Some_Show_Second_01_crunchyroll_720p.mp4'
    );
  });

  it('keeps the largest file when another season is numbered beside the one asked for', async () => {
    assert.equal(
      await select(twoSeasons(13, 12, 1), show(5), SEASONS),
      'Some_Show_Second_01_crunchyroll_720p.mp4'
    );
  });

  it('keeps the largest file when the numbering runs through one season of the pack', async () => {
    assert.equal(
      await select(twoSeasons(12, 13, 1), show(5), SEASONS),
      'Some_Show_Second_01_crunchyroll_720p.mp4'
    );
  });

  it('keeps the largest file when each season is numbered by a name of its own', async () => {
    const files = (['Alpha', 'Beta', 'Gamma', 'Delta', 'Omega'] as const)
      .flatMap((name, i) =>
        pack(
          (n) => `Some_Show_${name}_${pad(n)}_bd.mkv`,
          i === 4 ? 6 : -1,
          1,
          i === 0 ? 8 : 6
        )
      )
      .map((file, index) => ({ ...file, index }));
    assert.equal(
      await select(
        files,
        show(2, { season: 3, absoluteEpisode: 16 }),
        'Some Show S01-S05 [BD 1080p]'
      ),
      'Some_Show_Omega_06_bd.mkv'
    );
  });

  it("takes the season's file when only the file names are parsed", async () => {
    const files = [
      ...pack((n) => `Some_Show_0${pad(n)}_crunchyroll_720p.mp4`, -1, 1, 12),
      ...pack((n) => `Some_Show_S2_0${pad(n)}_crunchyroll_720p.mp4`, -1, 1, 10),
    ].map((file, index) => ({ ...file, index }));
    assert.equal(
      await select(
        files,
        show(1, { season: 2, absoluteEpisode: 14 }),
        SEASONS,
        false
      ),
      'Some_Show_S2_010_crunchyroll_720p.mp4'
    );
  });

  it('takes no number the files differ by when the parser reads each as another episode', async () => {
    const files = [1, 2, 3].map((season) => ({
      index: season,
      name: `Some.Show.S0${season}E05.1080p.WEB-DL.mkv`,
      size: sizeOf(season, 3),
    }));
    assert.equal(
      await select(
        files,
        show(2, { season: 2, absoluteEpisode: 14 }),
        'Some Show S01-S03 1080p WEB-DL'
      ),
      undefined
    );
  });

  it('takes no number the files differ by when the parser reads each as other episodes', async () => {
    const files = [1, 2, 3].map((season) => ({
      index: season,
      name: `Some.Show.S0${season}E05-E06.1080p.WEB-DL.mkv`,
      size: sizeOf(season, 2),
    }));
    assert.equal(
      await select(
        files,
        show(2, { season: 2, absoluteEpisode: 14 }),
        'Some Show S01-S03 1080p WEB-DL'
      ),
      undefined
    );
  });
});

describe('selectFileInTorrentOrNZB, a pack of one season its title gives a range of', () => {
  // The parser reads the range of episodes in these titles as seasons 1-N.
  it('takes the file of the season episode', async () => {
    const files = pack((n) => `Some_Show_${pad(n)}_crunchyroll_720p.mp4`, 9);
    for (const title of [
      '[Grp] Some Show 2nd Season (01-12) (1080p) [Batch]',
      'Some Show 2nd Season [01-12]',
    ]) {
      assert.equal(
        await select(files, show(5, { season: 2, absoluteEpisode: 17 }), title),
        'Some_Show_05_crunchyroll_720p.mp4'
      );
    }
    const final = pack(
      (n) => `Some_Show_${pad(n)}_crunchyroll_720p.mp4`,
      9,
      1,
      16
    );
    assert.equal(
      await select(
        final,
        show(5, { season: 4, absoluteEpisode: 65 }),
        'Some Show Final Season [01-16]'
      ),
      'Some_Show_05_crunchyroll_720p.mp4'
    );
  });
});

describe('selectFileInTorrentOrNZB, clips and small files beside a pack', () => {
  const titled = ['Pilot', 'The Road', 'A Storm', 'Home', 'Ashes', 'End'];

  it('reads no number of creditless clips', async () => {
    const files = [
      ...titled.map((title, i) => ({
        index: i,
        name: `Some Show - ${title}.mkv`,
        size: sizeOf(i, 3),
      })),
      ...[1, 2, 3, 4].map((n) => ({
        index: 10 + n,
        name: `Some Show NCOP${n}.mkv`,
        size: 90_000_000 + n,
      })),
    ];
    assert.equal(await select(files, show(3)), 'Some Show - Home.mkv');
  });

  it('reads no number of samples', async () => {
    const files = [
      ...titled.map((title, i) => ({
        index: i,
        name: `Some Show ${title}.mkv`,
        size: sizeOf(i, 3),
      })),
      ...[1, 2, 3, 4].map((n) => ({
        index: 10 + n,
        name: `Sample ${pad(n)}.mkv`,
        size: 1_500_000_000 + n,
      })),
    ];
    assert.equal(await select(files, show(3)), 'Some Show Home.mkv');
  });

  it('reads no number of files far smaller than the largest', async () => {
    // The episodes are every fourth file, the rest are menus.
    const files = Array.from({ length: 12 }, (_, i) => ({
      index: i,
      name: `Some Show ${pad(i + 1)}.mkv`,
      size: (i + 1) % 4 === 0 ? 1_500_000_000 + i : 20_000_000 + i,
    }));
    assert.equal(await select(files, show(5)), 'Some Show 12.mkv');
  });

  it("reads no number of a disc's streams", async () => {
    const files = Array.from({ length: 17 }, (_, i) => ({
      index: i,
      name: `${String(i + 1).padStart(5, '0')}.m2ts`,
      size: sizeOf(i + 1, 11),
    }));
    for (const episode of [4, 8]) {
      assert.equal(
        await select(files, show(episode), 'Some Show S01 BDMV'),
        '00011.m2ts'
      );
    }
  });
});

describe('selectFileInTorrentOrNZB, a pack the parser numbers', () => {
  it('still takes the episode the parser reads', async () => {
    const files = pack((n) => `Some.Show.S01E${pad(n)}.1080p.WEB-DL.mkv`, 9);
    assert.equal(
      await select(files, show(5)),
      'Some.Show.S01E05.1080p.WEB-DL.mkv'
    );
  });
});
