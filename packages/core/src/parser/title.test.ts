import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTorrentTitleCached,
  parsedTitleCacheSize,
  setParsedTitleCacheMaxEntries,
} from './title.js';

const parse = (i: number) =>
  parseTorrentTitleCached(`Movie.${i}.2024.1080p.WEB-DL`);

describe('parseTorrentTitleCached', () => {
  it('evicts the least recently used 1% when full', () => {
    // leave only name 0 cached: the cache never holds fewer than one entry
    setParsedTitleCacheMaxEntries(1);
    const results = [parse(0)];
    setParsedTitleCacheMaxEntries(500);
    for (let i = 1; i < 500; i++) results.push(parse(i));
    assert.equal(parsedTitleCacheSize(), 500);

    // refresh name 0, so name 1 is now the oldest
    assert.equal(parse(0), results[0]);
    parse(500);
    assert.equal(parsedTitleCacheSize(), 496);
    assert.equal(parse(0), results[0]);
    assert.notEqual(parse(1), results[1]);
  });
});
