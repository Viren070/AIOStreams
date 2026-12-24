import { existsSync } from 'node:fs';
import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the parser's dependency graph.
import '../index.js';
import type { Addon, Stream } from '../db/schemas.js';
import StreamParser from './streams.js';

const parser = Object.create(StreamParser.prototype) as {
  convertISO6392ToLanguage: (code: string) => string | undefined;
};

describe('convertISO6392ToLanguage', () => {
  it('maps ISO 639-2/B codes to the same language as their T codes', () => {
    assert.equal(parser.convertISO6392ToLanguage('ger'), 'German');
    assert.equal(parser.convertISO6392ToLanguage('fre'), 'French');
    assert.equal(parser.convertISO6392ToLanguage('dut'), 'Dutch');
  });
});

const dist = new URL('../../dist/', import.meta.url);
const built = (module: string) => import(new URL(module + '.js', dist).href);

it(
  'warms only the selected files, folders and description lines in input order',
  {
    skip: !existsSync(new URL('offload/worker.js', dist)),
  },
  async () => {
    await built('index');
    const { default: Parser } = await built('parser/streams');
    const { PARSE_REGEX } = await built('parser/regex');
    const { uncachedTitles, parseTorrentTitleCached, setRepostSuffixes } =
      await built('parser/title');
    const { default: File } = await built('parser/file');
    const { DEFAULT_REPOST_SUFFIXES } = await built('utils/constants');
    const addon = { instanceId: 'batch', preset: { options: {} } } as Addon;
    const inputs = Array.from({ length: 90 }, (_, i) => ({
      infoHash: 'abc',
      description: 'Example.' + i + '.S01E02.WEB-DL.mkv\nNever.' + i,
      behaviorHints: {
        filename: i % 2 ? 'Hint.' + i + '.S01E03.mkv' : undefined,
        folderName: 'Folder.' + i + '.S01.2160p.HDR',
      },
    })) as Stream[];
    const serial = new StreamParser(addon);
    const expected = structuredClone(inputs).map((s) => serial.parse(s));
    const parser = new Parser(addon);
    const [probe] = Object.values(PARSE_REGEX.visualTags) as RegExp[];
    const test = mock.method(probe, 'test');
    try {
      assert.deepEqual(await parser.parseMany(inputs), expected);
      const unused = ['Never.0', 'Example.1.S01E02.WEB-DL.mkv'];
      assert.deepEqual(uncachedTitles(unused), unused);
      assert.equal(test.mock.callCount(), 0);

      setRepostSuffixes(['REPOST']);
      const files = inputs.map(
        (_, i) => 'Example.' + i + '.S01E02.WEB-DL-REPOST.mkv'
      );
      const { warmFiles } = await built('offload/titles');
      await warmFiles([...files, ...files]);
      const parsed = File.parse(files[0]);
      assert.equal(parsed.episodes, parseTorrentTitleCached(files[0]).episodes);
      assert.equal(
        parsed.episodes,
        File.parse('Example.0.S01E02.WEB-DL.mkv').episodes
      );
      assert.equal(test.mock.callCount(), 0);
    } finally {
      test.mock.restore();
      setRepostSuffixes(DEFAULT_REPOST_SUFFIXES);
    }
  }
);

it(
  'skips unavailable downloads before warming library titles',
  {
    skip: !existsSync(new URL('offload/worker.js', dist)),
  },
  async () => {
    await built('index');
    const { matchTorrents, matchNzbs } = await built(
      'builtins/library/matching'
    );
    const { uncachedTitles } = await built('parser/title');
    const items = Array.from({ length: 90 }, (_, i) => ({
      id: i,
      name: 'Library.' + i + '.2024.mkv',
      hash: i % 3 ? 'abc' : undefined,
      status: i % 3 === 1 ? 'downloading' : 'cached',
    }));
    const names = items.map((item) => item.name);
    await matchTorrents(items, { titles: ['Library'] }, { mediaType: 'movie' });
    assert.deepEqual(
      uncachedTitles(names),
      names.filter((_, i) => i % 3 !== 2)
    );
    await matchNzbs(items, { titles: ['Library'] }, { mediaType: 'movie' });
    assert.deepEqual(
      uncachedTitles(names),
      names.filter((_, i) => i % 3 === 1)
    );
  }
);
