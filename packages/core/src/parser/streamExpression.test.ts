import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Parser } from 'expr-eval-fork';
// Load the core entry point first; the parser and utils import each other.
import '../index.js';
import { StreamSelector } from './streamExpression.js';
import type { ParsedStream } from '../db/schemas.js';

const context = { queryType: 'series', genres: ['Drama'] };

function makeStreams(selector: StreamSelector): ParsedStream[] {
  const build = (
    selector as unknown as {
      createTestStream: (o: Partial<ParsedStream>) => ParsedStream;
    }
  ).createTestStream.bind(selector);
  const file = (o: Partial<NonNullable<ParsedStream['parsedFile']>>) => ({
    visualTags: [],
    audioTags: [],
    audioChannels: [],
    languages: [],
    subtitles: [],
    ...o,
  });
  return [
    build({
      id: 'a',
      type: 'debrid',
      parsedFile: file({
        resolution: '2160p',
        quality: 'WEB-DL',
        visualTags: ['HDR10'],
        languages: ['Japanese'],
      }),
    }),
    build({
      id: 'b',
      type: 'usenet',
      parsedFile: file({ resolution: '1080p', quality: 'BluRay' }),
    }),
    build({ id: 'c', type: 'usenet', parsedFile: undefined }),
  ];
}

const ids = (streams: ParsedStream[]) => streams.map((s) => s.id);

describe('StreamSelector', () => {
  it('parses an expression once and reuses it across selectors', async () => {
    const selector = new StreamSelector(context);
    const streams = makeStreams(selector);
    const expression = `/* unique to this test */ count(streams) > 1`;
    const parse = mock.method(Parser.prototype, 'parse');
    try {
      await selector.select(streams, expression);
      await selector.select(streams, expression);
      await new StreamSelector(context).select(streams, expression);
      assert.equal(parse.mock.callCount(), 1);
    } finally {
      parse.mock.restore();
    }
  });

  it("does not bake one request's values into the cached parse", async () => {
    const first = new StreamSelector(context);
    const streams = makeStreams(first);
    const expression = `type(streams, 'usenet')`;
    assert.deepEqual(ids(await first.select(streams, expression)), ['b', 'c']);
    assert.deepEqual(ids(await first.select(streams.slice(2), expression)), [
      'c',
    ]);
    const second = new StreamSelector({ ...context, queryType: 'movie' });
    const isMovie = `queryType == 'movie' ? streams : []`;
    assert.deepEqual(await second.select(streams, isMovie), streams);
    assert.deepEqual(await first.select(streams, isMovie), []);
  });

  it('evaluates member access like streams.length', async () => {
    const selector = new StreamSelector(context);
    const streams = makeStreams(selector);
    assert.deepEqual(
      await selector.select(
        streams,
        `streams.length == 3 and genres.length == 1 ? streams : []`
      ),
      streams
    );
  });

  it('reads ongoingSeason as false when the next episode is unknown', async () => {
    const selector = new StreamSelector({ queryType: 'series' });
    const streams = makeStreams(selector);
    assert.deepEqual(
      await selector.select(streams, `ongoingSeason ? streams : []`),
      []
    );
  });

  it('matches filter arguments case-insensitively', async () => {
    const selector = new StreamSelector(context);
    const streams = makeStreams(selector);
    const cases: [string, string[]][] = [
      [`resolution(streams, '2160P')`, ['a']],
      [`quality(streams, 'web-dl')`, ['a']],
      [`type(streams, 'USENET')`, ['b', 'c']],
      [`visualTag(streams, 'hdr10')`, ['a']],
      [`language(streams, 'japanese')`, ['a']],
    ];
    for (const [expression, expected] of cases) {
      assert.deepEqual(
        ids(await selector.select(streams, expression)),
        expected,
        expression
      );
    }
  });
});
