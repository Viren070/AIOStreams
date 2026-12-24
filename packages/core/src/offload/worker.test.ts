import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { it, mock } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { join } from './jobs.js';

const dist = new URL('../../dist/', import.meta.url);

it(
  'skips hanging patterns without charging queued jobs for their wait',
  {
    skip: !existsSync(new URL('offload/worker.js', dist)),
    timeout: 25000,
  },
  async () => {
    await import(new URL('utils/index.js', dist).href);
    const { offload } = await import(new URL('offload/index.js', dist).href);
    const { matchPatterns } = await import(
      new URL('offload/patterns.js', dist).href
    );
    const bad = /^(a+)+$/;
    const worse = /^(a+)+b$/;
    const test = mock.method(bad, 'test', () => {
      assert.fail('timed-out pattern ran on the main thread');
    });
    const names = Array.from({ length: 20 }, (_, i) => 'a'.repeat(40) + i);
    const patterns = [/^a/, bad, /0$/, worse];
    const start = performance.now();
    const [first, titles, records, second] = await Promise.all([
      matchPatterns(patterns, names),
      offload('parseTitles', ['Movie.2024.mkv']),
      offload('inflateRecords', join([deflateRawSync('record')])),
      matchPatterns(patterns, names),
    ]);
    assert.ok(performance.now() - start >= 10000);
    assert.equal(titles?.length, 1);
    assert.deepEqual(records, ['record']);
    assert.deepEqual([...first.skipped], [1, 3]);
    assert.deepEqual(first.found.get(names[0]), [0, 2]);
    assert.deepEqual(second.found, first.found);
    const small = await matchPatterns(patterns, ['aaa']);
    assert.deepEqual(small.found.get('aaa'), [0]);
    const { default: Filterer } = await import(
      new URL('streams/filterer.js', dist).href
    );
    const kept = await new Filterer({
      requiredRegexPatterns: [bad.toString()],
      excludedRegexPatterns: [worse.toString(), '/0$/'],
    }).filter(
      ['a1', 'a0'].map((filename) => ({
        id: filename,
        type: 'debrid',
        filename,
        addon: { preset: { id: 'test' } },
      })),
      {
        getPermittedPatterns: async () => ({
          permitted: new Set(),
          unrestricted: true,
        }),
        getMetadata: async () => undefined,
        getReleaseDates: async () => undefined,
        getEpisodeAirDate: async () => undefined,
        getEpisodeRuntime: async () => undefined,
        toExpressionContext: () => ({ queryType: 'movie' }),
      }
    );
    assert.deepEqual(
      kept.map((stream: { id: string }) => stream.id),
      ['a1']
    );
    assert.equal(test.mock.callCount(), 0);
  }
);
