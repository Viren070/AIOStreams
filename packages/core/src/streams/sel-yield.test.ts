import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the stream modules and utils import each other.
import '../index.js';
import StreamPrecomputer from './precomputer.js';
import type { StreamContext } from './context.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

const makeStreams = () =>
  Array.from(
    { length: 4 },
    (_, i) =>
      ({
        id: `s${i}`,
        type: i % 2 ? 'debrid' : 'usenet',
        service: { id: 'realdebrid', cached: i % 3 !== 0 },
        parsedFile: {
          audioChannels: [],
          visualTags: [],
          audioTags: [],
          languages: [],
          subtitles: [],
        },
        addon: { preset: { id: 'test-preset' } },
      }) as unknown as ParsedStream
  );

const context = {
  getPermittedPatterns: async () => ({
    permitted: new Set<string>(),
    unrestricted: true,
  }),
  toExpressionContext: () => ({ queryType: 'movie' }),
} as unknown as StreamContext;

/** Ranks with a clock that moves 10 ms per read, or stands still. */
async function rank(expressions: string[], slowClock: boolean) {
  const ranked = expressions.map((expression, i) => ({
    expression,
    enabled: true,
    score: i + 1,
  }));
  let clock = 0;
  const now = mock.method(performance, 'now', () =>
    slowClock ? (clock += 10) : clock
  );
  let yielded = false;
  setImmediate(() => (yielded = true));
  try {
    const streams = makeStreams();
    await new StreamPrecomputer({
      rankedStreamExpressions: ranked,
    } as unknown as UserData).precomputePreferred(streams, context);
    return { scores: streams.map((s) => s.streamExpressionScore), yielded };
  } finally {
    now.mock.restore();
  }
}

describe('SEL stages', () => {
  it('yield between expressions without changing results', async () => {
    const expressions = [`type(streams, 'usenet')`, `cached(streams)`];
    const sliced = await rank(expressions, true);
    const unsliced = await rank(expressions, false);
    assert.equal(sliced.yielded, true);
    assert.equal(unsliced.yielded, false);
    assert.deepEqual(sliced.scores, unsliced.scores);
  });

  it('do not yield after the last expression', async () => {
    assert.equal((await rank([`cached(streams)`], true)).yielded, false);
  });
});
