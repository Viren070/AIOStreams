import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the parser's dependency graph.
import '../index.js';
import StreamParser from './streams.js';

const parser = Object.create(StreamParser.prototype) as {
  convertISO6392ToLanguage: (code: string) => string | undefined;
  getAge: (stream: object, parsedStream: object) => number | undefined;
};

describe('convertISO6392ToLanguage', () => {
  it('maps ISO 639-2/B codes to the same language as their T codes', () => {
    assert.equal(parser.convertISO6392ToLanguage('ger'), 'German');
    assert.equal(parser.convertISO6392ToLanguage('fre'), 'French');
    assert.equal(parser.convertISO6392ToLanguage('dut'), 'Dutch');
  });
});

describe('getAge', () => {
  const ageOf = (msAgo: number) =>
    parser.getAge(
      {
        behaviorHints: {
          publishDate: new Date(Date.now() - msAgo).toISOString(),
        },
      },
      {}
    );

  it('rounds a publishDate up to the next full hour', () => {
    assert.equal(ageOf(2.2 * 60 * 60 * 1000), 3);
  });

  it('treats a publishDate in the future as brand new', () => {
    assert.equal(ageOf(-60 * 60 * 1000), 0);
  });
});

describe('getStreamType of an HLS playlist', () => {
  const typeFor = (request?: { type: string; id: string }) =>
    (
      new StreamParser({} as never, request) as unknown as {
        getStreamType: (...args: unknown[]) => string;
      }
    ).getStreamType(
      { url: 'https://example.com/video/master.m3u8?token=1' },
      undefined,
      {}
    );

  it('is not live for a movie or an episode', () => {
    for (const [type, id] of [
      ['movie', 'tt0111161'],
      ['movie', 'tmdb:278'],
      ['series', 'tt0944947:1:2'],
      ['anime', 'kitsu:1:3'],
    ]) {
      assert.equal(typeFor({ type, id }), 'http', id);
    }
  });

  it('stays live for a channel or an unknown id', () => {
    for (const [type, id] of [
      ['tv', 'ustv:abc-news'],
      ['movie', 'custom.1'],
      // An id that looks like a title does not make a channel one.
      ['tv', 'tt0111161'],
      ['channel', 'tmdb:278'],
    ]) {
      assert.equal(typeFor({ type, id }), 'live', `${type} ${id}`);
    }
    assert.equal(typeFor(), 'live');
  });
});
