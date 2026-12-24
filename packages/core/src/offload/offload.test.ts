import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { parseTorrentTitle } from '@aiostreams/release-parser';
import '../utils/index.js';
import { jobs, join, unjoin } from './jobs.js';
import { compileRegexSync } from '../utils/regex.js';
import { offload } from './index.js';
import { warmTitles } from './titles.js';
import { packInfos, warmInfos } from './records.js';
import { packInfo, unpackInfo } from '../db/repositories/media-info-codec.js';
import {
  cacheParsedTitle,
  parseTorrentTitleCached,
  uncachedTitles,
} from '../parser/title.js';

const texts = Array.from({ length: 30 }, (_, i) =>
  JSON.stringify({ chapters: false, tracks: [{ index: i, codec: 'h264é' }] })
);

describe('offload', () => {
  it('leaves the work to the caller when there is no built worker', async () => {
    assert.equal(await offload('parseTitles', ['A.2020.mkv']), undefined);
    const names = Array.from({ length: 30 }, (_, i) => `Show.S01E${i}.1080p`);
    await warmTitles(names);
    assert.deepEqual(
      parseTorrentTitleCached(names[3]),
      parseTorrentTitle(names[3])
    );
  });

  it('packs records the same way as one at a time', async () => {
    const expected = texts.map(packInfo);
    assert.deepEqual(await packInfos(texts), expected);
    const deflated = unjoin(jobs.deflateRecords(texts));
    deflated.forEach((d, i) => assert.ok(d.equals(expected[i].subarray(1))));
    assert.deepEqual(jobs.inflateRecords(join(deflated)), texts);
    await warmInfos(expected);
    assert.deepEqual(expected.map(unpackInfo), texts);
  });

  it('joins buffers, empty and pooled ones included', () => {
    const parts = [Buffer.from('ab'), Buffer.alloc(0), deflateRawSync('x')];
    const back = unjoin(join(parts));
    parts.forEach((part, i) => assert.ok(part.equals(back[i])));
  });

  it('matches patterns as testing them one by one does', () => {
    const patterns = ['/remux/i', '/\\b2160p\\b/g', 'web-?dl', '/^x/y'].map(
      compileRegexSync
    );
    const names = ['A.2160p.REMUX', 'x.web-dl.2160p', 'none', 'A.2160p'];
    assert.deepEqual(jobs.matchPatterns({ patterns, names }), [
      [0, 1],
      [1, 2, 3],
      [],
      [1],
    ]);
  });

  it('lists each name not parsed yet once, without its repost suffix', () => {
    const name = 'Uncached.Movie.2021.1080p.WEB-DL.H.264-GRP';
    assert.deepEqual(uncachedTitles([name, name]), [name]);
    const parsed = parseTorrentTitle(name);
    cacheParsedTitle(name, parsed);
    assert.deepEqual(uncachedTitles([name]), []);
    assert.equal(parseTorrentTitleCached(name), parsed);
  });
});
