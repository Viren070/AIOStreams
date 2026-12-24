import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the parser's dependency graph.
import '../index.js';
import FileParser from './file.js';
import { PARSE_REGEX } from './regex.js';
import {
  parseTorrentTitleCached,
  setParsedTitleCacheMaxEntries,
  setRepostSuffixes,
} from './title.js';
import { DEFAULT_REPOST_SUFFIXES } from '../utils/constants.js';

/** Counts full parses: each one tests every visual tag pattern once. */
function parseCounting(file: string) {
  const [probe] = Object.values(PARSE_REGEX.visualTags);
  const test = mock.method(probe, 'test');
  try {
    const result = FileParser.parse(file);
    return { result, parses: test.mock.callCount() };
  } finally {
    test.mock.restore();
  }
}

const name = (i: number) => `Movie.${i}.2024.1080p.WEB-DL.x265-GRP.mkv`;

describe('FileParser.parse memoisation', () => {
  afterEach(() => {
    setParsedTitleCacheMaxEntries(10_000);
    setRepostSuffixes(DEFAULT_REPOST_SUFFIXES);
  });

  it('returns an unmutated copy of a cached result', () => {
    const file =
      'Movie.2024.1080p.WEB-DL.DDP5.1.Atmos.HDR.H.265.English-GROUP.mkv';
    const first = FileParser.parse(file);
    const snapshot = structuredClone(first);
    first.seasonPack = true;
    first.resolution = '480p';
    first.languages.push('Klingon');
    first.subtitles!.push('French');
    first.audioChannels.push('2.0');
    first.visualTags.push('DV');
    first.audioTags.push('FLAC');

    const second = parseCounting(file);
    assert.equal(second.parses, 0);
    assert.notEqual(second.result, first);
    assert.deepEqual(second.result, snapshot);
  });

  it('re-parses names whose repost suffixes have changed', () => {
    const file = 'Movie.2024.1080p.BluRay.x264-REALGRP-CUSTOMTAG.mkv';

    setRepostSuffixes([]);
    const before = FileParser.parse(file);
    assert.equal(before.releaseGroup, 'CUSTOMTAG');

    setRepostSuffixes(['CUSTOMTAG']);
    const after = FileParser.parse(file);
    assert.equal(after.releaseGroup, 'REALGRP');
  });

  it('shrinks with the title cache limit when the setting is lowered', () => {
    // Leave only name 0 in both caches: neither holds fewer than one entry.
    setParsedTitleCacheMaxEntries(1);
    FileParser.parse(name(0));
    setParsedTitleCacheMaxEntries(10_000);
    for (let i = 1; i < 50; i++) FileParser.parse(name(i));
    // The title cache keeps 40-49 and 0-9, and the file cache 30-49.
    for (let i = 10; i < 60; i++) parseTorrentTitleCached(name(i % 50));
    setParsedTitleCacheMaxEntries(20);

    assert.equal(parseCounting(name(40)).parses, 0);
    assert.equal(parseCounting(name(0)).parses, 1);
  });
});
