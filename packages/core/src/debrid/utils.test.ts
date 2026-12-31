import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// Initialise the debrid services through the normal core entry point.
import '../index.js';
import {
  filterUnprocessedTorrentsPreDownload,
  processTorrentsForP2P,
} from '../builtins/utils/debrid.js';
import type { ParsedResult } from '@aiostreams/release-parser';
import type { DebridDownload, TitleMetadata } from './base.js';
import {
  parseFileNames,
  selectFileInTorrentOrNZB,
  type Torrent,
} from './utils.js';

const pack: Torrent = {
  type: 'torrent',
  title: 'Example Anime Seasons 1–5',
  size: 200,
  sources: [],
  hash: 'fixture',
};
const episode: TitleMetadata = {
  titles: ['Example Anime'],
  year: 2008,
  seasonYear: 2008,
  season: 5,
  episode: 38,
  absoluteEpisode: 139,
};
const wrong = {
  name: 'Example Anime (2008) - S05E11.mkv',
  size: 100,
  index: 17,
};
const correct = {
  name: 'Example Anime - 139.mkv',
  size: 90,
  index: 42,
};
const unknown = {
  name: 'Example Anime (2008) - S05 - Untitled.mkv',
  size: 90,
  index: 21,
};
const files: NonNullable<DebridDownload['files']> = [wrong, unknown, correct];
const matches = (entries: [string, Partial<ParsedResult>][]) =>
  new Map<string, ParsedResult>(
    entries.map(([name, parsed]) => [name, parsed as ParsedResult])
  );
const wrongParsed = {
  title: 'Example Anime',
  seasons: [5],
  episodes: [11],
  year: '2008',
};
const unknownParsed = { title: 'Example Anime', seasons: [5] };

function download(
  entries: NonNullable<DebridDownload['files']>
): DebridDownload {
  return { id: 'fixture', status: 'downloaded', files: entries };
}

describe('selectFileInTorrentOrNZB episode recovery', () => {
  const parsedFiles = matches([
    [pack.title!, { seasons: [1, 2, 3, 4, 5] }],
    [wrong.name, wrongParsed],
    [unknown.name, unknownParsed],
    [correct.name, { episodes: [139] }],
  ]);

  it('recovers a lower-scoring absolute episode from the same pack', async () => {
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download(files),
      parsedFiles,
      episode
    );
    assert.equal(selected, correct);
  });

  it('prefers the correct file when the pack is already marked confirmed', async () => {
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download(files),
      parsedFiles,
      episode,
      { skipSeasonEpisodeCheck: true }
    );
    assert.equal(selected, correct);
  });

  it('does not guess from an unnumbered file after an explicit mismatch', async () => {
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download([wrong, unknown]),
      parsedFiles,
      episode
    );
    assert.equal(selected, undefined);
  });

  it('keeps the existing fallback for a confirmed release without an alternative', async () => {
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download([wrong, unknown]),
      parsedFiles,
      episode,
      { skipSeasonEpisodeCheck: true }
    );
    assert.equal(selected, wrong);
  });

  it('keeps an unnumbered file when no filename contradicts the episode', async () => {
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download([unknown]),
      parsedFiles,
      episode
    );
    assert.equal(selected, unknown);
  });

  it('checks explicit file mismatch even when pack metadata is missing', async () => {
    const withoutPack = new Map(parsedFiles);
    withoutPack.delete(pack.title!);
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download(files),
      withoutPack,
      episode
    );
    assert.equal(selected, correct);
  });

  it('uses mapped season and episode numbers as positive evidence', async () => {
    const mapped = {
      ...episode,
      season: 1,
      episode: 139,
      tvdbSeason: 5,
      tvdbEpisode: 38,
    };
    const mappedFile = { ...correct, name: 'Example Anime S05E38.mkv' };
    const parsed = matches([
      [pack.title!, { seasons: [1, 2, 3, 4, 5] }],
      [wrong.name, { ...wrongParsed, seasons: [1] }],
      [mappedFile.name, { seasons: [5], episodes: [38] }],
    ]);
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download([wrong, mappedFile]),
      parsed,
      mapped
    );
    assert.equal(selected, mappedFile);
  });

  it('recovers the correct file when a different season repeats its episode number', async () => {
    const otherSeason = { ...wrong, name: 'Example Anime (2008) - S04E38.mkv' };
    const parsed = matches([
      [pack.title!, { seasons: [1, 2, 3, 4, 5] }],
      [otherSeason.name, { ...wrongParsed, seasons: [4], episodes: [38] }],
      [correct.name, { episodes: [139] }],
    ]);
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download([otherSeason, correct]),
      parsed,
      episode
    );
    assert.equal(selected, correct);
  });

  it('does not change the existing rejection of a conflicting pack title', async () => {
    const packConflict = new Map(parsedFiles);
    packConflict.set(pack.title!, {
      seasons: [5],
      episodes: [11],
    } as ParsedResult);
    const selected = await selectFileInTorrentOrNZB(
      pack,
      download(files),
      packConflict,
      episode
    );
    assert.equal(selected, undefined);
  });
});

const pokemon: TitleMetadata = {
  titles: ['Pokémon', 'Pocket Monsters'],
  year: 1997,
  season: 1,
  episode: 2,
  absoluteEpisode: 2,
};
const mixedPack: Torrent = { ...pack, title: 'Pokemon Complete Series' };

async function chooseEpisode(
  torrent: Torrent,
  entries: NonNullable<DebridDownload['files']>,
  metadata: TitleMetadata
) {
  return selectFileInTorrentOrNZB(
    torrent,
    download(entries),
    await parseFileNames([
      torrent.title ?? '',
      ...entries.map((file) => file.name ?? ''),
    ]),
    metadata
  );
}

describe('selectFileInTorrentOrNZB series identity', () => {
  const horizons = {
    name: 'Pokemon Horizons S01E02 - The Pendant That Starts It All Part Two.mkv',
    path: 'Pokemon Horizons S01/Pokemon Horizons S01E02 - The Pendant That Starts It All Part Two.mkv',
    size: 200,
    index: 2,
  };
  const indigo = {
    name: '[Anime Time] Pokemon - 002 - Pokemon Emergency.mkv',
    path: 'Season 01 - Indigo League Episodes/[Anime Time] Pokemon - 002 - Pokemon Emergency.mkv',
    size: 100,
    index: 61,
  };

  it('keeps the right absolute-episode file in a franchise pack even when a sequel has S01E02', async () => {
    assert.equal(
      await chooseEpisode(mixedPack, [horizons, indigo], pokemon),
      indigo
    );
  });

  const rangeEpisode = {
    ...indigo,
    name: 'Pokemon S01E02 - Pokemon Emergency.mkv',
    path: 'Pokemon S01 - Indigo League/Pokemon S01E02 - Pokemon Emergency.mkv',
    index: 41,
  };

  it('preserves the pack through preliminary filtering and resolves the correct file in the built-in pipeline', async () => {
    const release = {
      ...mixedPack,
      title: 'Pokemon S01E01-S25E54',
      files: [horizons, rangeEpisode],
    };
    assert.equal(
      await chooseEpisode(release, release.files, pokemon),
      rangeEpisode
    );
    assert.deepEqual(filterUnprocessedTorrentsPreDownload([release], pokemon), [
      release,
    ]);
    const results = await processTorrentsForP2P([release], pokemon);
    assert.deepEqual(
      results.map((result) => result.file.index),
      [41]
    );
  });

  it('still filters a pack when the requested episode is outside its advertised range', () => {
    const release = { ...mixedPack, title: 'Pokemon S01E01-S25E54' };
    assert.deepEqual(
      filterUnprocessedTorrentsPreDownload([release], {
        ...pokemon,
        season: 25,
        episode: 55,
      }),
      []
    );
  });

  it('distinguishes identical generic basenames using the nearest series directory', async () => {
    const generic = { name: 'S01E02.mkv', size: 200, index: 2 };
    const wrongSeries = {
      ...generic,
      path: 'Pokemon/Pokemon Horizons/Season 1/S01E02.mkv',
    };
    const rightSeries = {
      ...generic,
      path: 'Pokemon/Pocket Monsters/Season 1/S01E02.mkv',
      size: 100,
      index: 41,
    };
    assert.equal(
      await chooseEpisode(mixedPack, [wrongSeries, rightSeries], pokemon),
      rightSeries
    );
  });

  it('can use a title in a Windows-style full path when the source does not split the path', async () => {
    const wrongSeries = {
      name: 'Pokemon\\Pokemon Horizons\\Season 1\\S01E02.mkv',
      size: 200,
      index: 2,
    };
    const rightSeries = {
      name: 'Pokemon\\Season 1\\S01E02.mkv',
      size: 100,
      index: 41,
    };
    assert.equal(
      await chooseEpisode(mixedPack, [wrongSeries, rightSeries], pokemon),
      rightSeries
    );
  });

  it('does not assume that a bare franchise name in a sequel directory identifies the original', async () => {
    const wrongSeries = {
      ...horizons,
      name: 'Pokemon S01E02.mkv',
      path: 'Pokemon/Pokemon Horizons/Pokemon S01E02.mkv',
    };
    assert.equal(
      await chooseEpisode(mixedPack, [wrongSeries, indigo], pokemon),
      indigo
    );
  });

  it('does not treat a shared series and sequel title prefix as confirmation', async () => {
    const naruto = { ...pokemon, titles: ['Naruto'], year: 2002 };
    const torrent = { ...pack, title: 'Naruto Complete' };
    const wrongSeries = {
      name: 'Naruto Shippuden S01E02.mkv',
      size: 200,
      index: 1,
    };
    const rightSeries = {
      name: '[Release] Naruto - 002.mkv',
      size: 100,
      index: 42,
    };
    assert.equal(
      await chooseEpisode(torrent, [wrongSeries, rightSeries], naruto),
      rightSeries
    );
  });

  it('preserves the 1080p Koten_Gars release for Indigo League S01E01', async () => {
    const torrent = {
      ...pack,
      title:
        '[Koten_Gars] Pokemon - US Season 1 [BD][Hi10][1080p][FLAC][CC] (English Dubbed)',
    };
    const release = {
      name: '[Koten_Gars] Pokémon - 0001 - Pokémon, I Choose You! [BD][Hi10][1080p][FLAC] [FEC83C9F].mkv',
      size: 100,
      index: 5,
    };
    assert.equal(
      await chooseEpisode(torrent, [release], {
        ...pokemon,
        episode: 1,
        absoluteEpisode: 1,
      }),
      release
    );
  });

  it('keeps an existing match when neither filename nor parent directory confirms the series', async () => {
    const file = {
      name: 'S01E02.mkv',
      path: 'Archive/title unavailable/Season 1/S01E02.mkv',
      size: 100,
      index: 9,
    };
    assert.equal(await chooseEpisode(mixedPack, [file], pokemon), file);
  });

  it('does not let the series name override a mismatched episode', async () => {
    const differentEpisode = {
      ...indigo,
      name: 'Pokemon S01E09.mkv',
      path: 'Pokemon/Pokemon S01E09.mkv',
    };
    assert.equal(
      await chooseEpisode(mixedPack, [horizons, differentEpisode], pokemon),
      horizons
    );
  });
});
