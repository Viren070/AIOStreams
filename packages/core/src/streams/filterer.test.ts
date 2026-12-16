import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the stream modules and utils import each other.
import '../index.js';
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
