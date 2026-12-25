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
