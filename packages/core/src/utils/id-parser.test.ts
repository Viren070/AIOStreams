import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { IdParser, parseStremioCoordinate } from './id-parser.js';

describe('stremio coordinate parsing', () => {
  it('keeps season zero for Specials', () => {
    assert.equal(parseStremioCoordinate('0'), 0);
    assert.equal(parseStremioCoordinate(0), 0);

    const parsed = IdParser.parse('tt5679720:0:1', 'series');
    assert.equal(parsed?.season, '0');
    assert.equal(parsed?.episode, '1');
  });

  it('rejects malformed coordinates instead of returning NaN', () => {
    assert.equal(parseStremioCoordinate('*'), undefined);
    assert.equal(parseStremioCoordinate('abc'), undefined);
    assert.equal(parseStremioCoordinate('-1'), undefined);
  });
});
