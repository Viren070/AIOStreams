import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import StreamFilterer from './filterer.js';
import FileParser from '../parser/file.js';
import { IdParser } from '../utils/index.js';
import type { ParsedStream, UserData } from '../db/schemas.js';
import type { ExtendedMetadata } from './context.js';

function makeStream(filename: string): ParsedStream {
  return {
    id: filename,
    type: 'p2p',
    filename,
    parsedFile: FileParser.parse(filename),
    addon: {
      instanceId: 'test-instance',
      resultPassthrough: false,
      preset: { id: 'test-preset' },
    },
  } as unknown as ParsedStream;
}

async function kept(
  filenames: string[],
  request: {
    type?: 'movie' | 'series';
    id: string;
    metadata?: Partial<ExtendedMetadata>;
    animeType?: string;
    strict?: boolean;
  }
): Promise<string[]> {
  const type = request.type ?? 'series';
  const filterer = new StreamFilterer({
    uuid: 'test',
    seasonEpisodeMatching: { enabled: true, strict: request.strict },
  } as unknown as UserData);
  const result = await filterer.filter(filenames.map(makeStream), {
    type,
    id: request.id,
    parsedId: IdParser.parse(request.id, type),
    isAnime: !!request.animeType,
    animeEntry: request.animeType ? { type: request.animeType } : null,
    queryType: type,
    getPermittedPatterns: async () => ({
      permitted: new Set(),
      unrestricted: true,
    }),
    getMetadata: async () =>
      request.metadata && {
        title: 'Show Name',
        titles: [{ title: 'Show Name' }],
        ...request.metadata,
      },
    getReleaseDates: async () => undefined,
    getEpisodeAirDate: async () => undefined,
    getEpisodeRuntime: async () => undefined,
    getSeaDex: async () => undefined,
    toExpressionContext: () => ({ type, id: request.id }),
  } as any);
  return result.map((s) => s.filename!);
}

const MOVIE_FILE = 'Show Name Movie (2019) BDRip 720p.mkv';

describe('season/episode matching of unnumbered single files', () => {
  it('drops a lone file but keeps one named by the absolute number', async () => {
    const files = [
      MOVIE_FILE,
      'Show Name 923.mkv',
      'Show Name S21E32 1080p.mkv',
    ];
    assert.equal(FileParser.parse(files[1]).episodes, undefined);
    const request = {
      id: 'tt0000001:21:32',
      metadata: {
        absoluteEpisode: 923,
        seasons: [{ season_number: 21, episode_count: 40 }],
      },
    };
    assert.deepEqual(await kept(files, request), files.slice(1));
    // strict drops the file the parser reads no number in, too
    assert.deepEqual(await kept(files, { ...request, strict: true }), [
      files[2],
    ]);
  });

  it('keeps a lone file for a movie and leaves dated files to the date check', async () => {
    assert.deepEqual(
      await kept([MOVIE_FILE], { type: 'movie', id: 'tt0000001' }),
      [MOVIE_FILE]
    );
    // a movie id can carry an episode too
    assert.deepEqual(
      await kept([MOVIE_FILE], { type: 'movie', id: 'kitsu:1:1' }),
      [MOVIE_FILE]
    );
    const dated = [
      'Show.Name.2024.05.17.1080p.mkv',
      'Show.Name.2024.05.10.1080p.mkv',
    ];
    assert.deepEqual(
      await kept([MOVIE_FILE, ...dated], {
        id: 'tt0000001:3:14',
        metadata: { episodeAirDates: ['2024-05-17'] },
      }),
      [dated[0]]
    );
  });

  it('keeps a lone file when the episode can be one', async () => {
    const files = [MOVIE_FILE, 'Show Name Christmas Special 720p.mkv'];
    // specials
    assert.deepEqual(await kept(files, { id: 'tt0000001:0:3' }), files);
    // the only episode of its season
    assert.deepEqual(
      await kept(files, {
        id: 'tt0000001:2:1',
        metadata: { seasons: [{ season_number: 2, episode_count: 1 }] },
      }),
      files
    );
    // an OVA anime entry
    assert.deepEqual(
      await kept(files, { id: 'kitsu:1:1', animeType: 'OVA' }),
      files
    );
    assert.deepEqual(
      await kept(files, { id: 'kitsu:1:1', animeType: 'TV' }),
      []
    );
  });
});
