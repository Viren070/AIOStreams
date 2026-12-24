import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the stream modules and utils import each other.
import '../index.js';
import StreamPrecomputer from './precomputer.js';
import { compileRegexSync } from '../utils/regex.js';
import type { StreamContext } from './context.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

const context = {
  getPermittedPatterns: async () => ({
    permitted: new Set<string>(),
    unrestricted: true,
  }),
} as unknown as StreamContext;

const stream = (id: string, filename: string) =>
  ({
    id,
    type: 'debrid',
    filename,
    addon: { preset: { id: 'test-preset' } },
  }) as unknown as ParsedStream;

// Unique to this file, so other tests' entries do not interfere.
const tag = 'rrc-test';
const patterns = [
  { pattern: `/${tag}.*remux/i`, name: 'Remux', score: 50 },
  { pattern: `/${tag}.*2160p/i`, name: '4K', score: 20 },
];

async function rank(streams: ParsedStream[]) {
  await new StreamPrecomputer({
    rankedRegexPatterns: patterns,
  } as unknown as UserData).precomputePreferred(streams, context);
  return streams.map((s) => [s.id, s.rankedRegexesMatched, s.regexScore]);
}

/** Counts the regex tests a ranking runs; a cached pair runs none. */
async function countTests(streams: ParsedStream[]) {
  const tests = patterns.map((p) =>
    mock.method(compileRegexSync(p.pattern), 'test')
  );
  try {
    const result = await rank(streams);
    const count = tests.reduce((sum, test) => sum + test.mock.callCount(), 0);
    return { result, count };
  } finally {
    for (const test of tests) test.mock.restore();
  }
}

describe('ranked regex result cache', () => {
  it('reuses results across requests', async () => {
    const makeStreams = () => [
      stream('a', `${tag}.2160p.REMUX`),
      stream('b', `${tag}.720p.mkv`),
    ];
    const expected = [
      ['a', ['Remux', '4K'], 70],
      ['b', undefined, undefined],
    ];
    assert.deepEqual(await rank(makeStreams()), expected);
    const again = await countTests(makeStreams());
    assert.deepEqual(again.result, expected);
    assert.equal(again.count, 0);
  });

  it('stays bounded, evicting the oldest first', async () => {
    const name = (i: number) => `${tag}.bounded.${i}.REMUX`;
    await rank(
      Array.from({ length: 20_100 }, (_, i) => stream(`m${i}`, name(i)))
    );
    // between 19,801 and 20,000 of the newest pairs are kept; hits first,
    // since a miss can evict
    assert.equal((await countTests([stream('r', name(299))])).count, 0);
    assert.notEqual((await countTests([stream('r', name(99))])).count, 0);
  });
});
