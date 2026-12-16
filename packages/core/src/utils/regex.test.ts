import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compileRegex, compileRegexSync, regexTest } from './regex.js';

describe('compileRegex', () => {
  it('shares one instance per pattern and stays bounded', async () => {
    const compiled = Array.from({ length: 1_500 }, (_, i) =>
      compileRegexSync(`/bounded-${i}/i`)
    );
    // check the hits first, since a miss can evict
    assert.equal(await compileRegex('/bounded-1499/i'), compiled[1_499]);
    assert.equal(compileRegexSync('/bounded-509/i'), compiled[509]);
    assert.notEqual(compileRegexSync('/bounded-0/i'), compiled[0]);
  });
});

describe('regexTest', () => {
  it('tests g and y patterns against every string from the start', () => {
    const names = ['Movie.REMUX.mkv', 'Other.REMUX.mkv', 'Third.REMUX.mkv'];
    const global = compileRegexSync('/remux/gi');
    assert.deepEqual(
      names.map((name) => regexTest(global, name)),
      [true, true, true]
    );
    const sticky = compileRegexSync('/movie|other/yi');
    assert.deepEqual(
      names.map((name) => regexTest(sticky, name)),
      [true, true, false]
    );
  });
});
