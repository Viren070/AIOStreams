import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
// Load the core entry point first; the stream modules and utils import each other.
import '../index.js';
import StreamPrecomputer from './precomputer.js';
import StreamFilterer from './filterer.js';
import type { StreamContext } from './context.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

const makeStream = (id: string, type: string, filename: string) =>
  ({
    id,
    type,
    filename,
    parsedFile: {
      audioChannels: [],
      visualTags: [],
      audioTags: [],
      languages: [],
      subtitles: [],
    },
    addon: { preset: { id: 'test-preset' } },
  }) as unknown as ParsedStream;

const context = {
  getPermittedPatterns: async () => ({
    permitted: new Set<string>(),
    unrestricted: true,
  }),
  getMetadata: async () => undefined,
  getReleaseDates: async () => undefined,
  getEpisodeAirDate: async () => undefined,
  getEpisodeRuntime: async () => undefined,
  toExpressionContext: () => ({ queryType: 'movie' }),
} as unknown as StreamContext;

const streams = () => [
  makeStream('a', 'debrid', 'Movie.2160p.mkv'),
  makeStream('b', 'debrid', 'Movie.2160p.REMUX.mkv'),
  makeStream('c', 'usenet', 'Movie.1080p.mkv'),
  makeStream('d', 'debrid', 'Movie.1080p.mkv'),
];

const keptIds = async (userData: object) =>
  (
    await new StreamFilterer(userData as UserData).filter(streams(), context)
  ).map((s) => s.id);

describe('StreamFilterer.filter', () => {
  it('lets streams selected by an included expression skip the filters', async () => {
    const kept = await keptIds({
      requiredRegexPatterns: ['/2160p/'],
      includedStreamExpressions: [
        { expression: `type(streams, 'usenet')`, enabled: true },
      ],
    });
    assert.deepEqual(kept.sort(), ['a', 'b', 'c']);
  });

  it('keeps every stream a required /g pattern matches', async () => {
    const kept = await keptIds({ requiredRegexPatterns: ['/2160p/gi'] });
    assert.deepEqual(kept.sort(), ['a', 'b']);
  });
});

async function decisions(
  Filter: typeof StreamFilterer,
  Precompute: typeof StreamPrecomputer
) {
  const config = {
    includedRegexPatterns: ['/never/', '/VIP/iy'],
    includedKeywords: ['special'],
    excludedRegexPatterns: ['/bad/gi', '/^$/'],
    requiredRegexPatterns: ['/movie/iy'],
    excludedKeywords: ['cam'],
    requiredKeywords: ['web dl'],
    preferredRegexPatterns: [
      { name: 'Group', pattern: '/grp/igy' },
      { name: 'No cam', pattern: '/cam/in' },
    ],
    preferredKeywords: ['web dl'],
  } as UserData;
  const list = Array.from({ length: 120 }, (_, i) => {
    const stream = makeStream(String(i), 'debrid', 'Movie.WEB-DL.' + i);
    switch (i % 10) {
      case 0:
        stream.indexer = 'vIp';
        stream.filename = 'bad';
        break;
      case 1:
        stream.folderName = 'SPECIAL';
        stream.filename = 'cam';
        break;
      case 2:
        stream.parsedFile!.releaseGroup = 'BAD';
        break;
      case 3:
        stream.indexer = '';
        break;
      case 4:
        stream.filename = undefined;
        stream.parsedFile = undefined;
        break;
      case 5:
        stream.folderName = 'CAM';
        break;
      case 6:
        stream.filename = 'movie';
        break;
      case 7:
        stream.filename = 'a.Movie.WEB-DL';
        break;
      case 8:
        stream.parsedFile!.releaseGroup = 'Grp';
        break;
      case 9:
        stream.filename = 'mOVIE';
        stream.indexer = 'web.dl';
        break;
    }
    return stream;
  });
  const filter = new Filter(config);
  await new Precompute(config).precomputePreferred(list, context);
  const result = await filter.filter(list, context);
  return {
    ids: result.map((s) => s.id),
    stats: filter.getFilterStatistics(),
    preferred: list.map((s) => [s.regexMatched?.name, s.keywordMatched]),
  };
}

it('distinguishes absent and empty fields and negates across all attributes', async () => {
  const { ids, stats, preferred } = await decisions(
    StreamFilterer,
    StreamPrecomputer
  );
  assert.deepEqual(ids.slice(0, 4), ['0', '1', '8', '9']);
  assert.equal(ids.length, 48);
  assert.equal(stats.included.regex.details.never, 12);
  assert.equal(stats.removed.excludedRegex.total, 24);
  assert.equal(stats.removed.requiredRegex.total, 24);
  assert.equal(stats.removed.excludedKeywords.total, 12);
  assert.equal(stats.removed.requiredKeywords.total, 12);
  assert.deepEqual(preferred[4], ['No cam', false]);
  assert.deepEqual(preferred[5], [undefined, true]);
  assert.deepEqual(preferred[8], ['Group', true]);
});

const dist = new URL('../../dist/', import.meta.url);
it(
  'keeps order, reasons and preferred matches identical in the worker',
  {
    skip: !existsSync(new URL('offload/worker.js', dist)),
  },
  async () => {
    await import(new URL('index.js', dist).href);
    const { default: Filter } = await import(
      new URL('streams/filterer.js', dist).href
    );
    const { default: Precompute } = await import(
      new URL('streams/precomputer.js', dist).href
    );
    assert.deepEqual(
      await decisions(Filter, Precompute),
      await decisions(StreamFilterer, StreamPrecomputer)
    );
  }
);
