import assert from 'node:assert/strict';
import { test, describe } from 'node:test';
import type { ParsedStream } from '../db/schemas.js';
import {
  extractNzbGuid,
  matchEntry,
  resolveRemuxDbIndexer,
  toWireMediaInfo,
} from './adapter.js';
import { MediaProbeVersionSchema } from './client.js';
import type { MediaProbeVersion, TrackDetail } from './client.js';

function track(overrides: Partial<TrackDetail> = {}): TrackDetail {
  return {
    kind: 'video',
    idx: 0,
    is_default: true,
    is_forced: false,
    is_hearing_impaired: false,
    is_external: false,
    is_anamorphic: false,
    hdr10_plus_present: false,
    ...overrides,
  };
}

function version(
  overrides: Partial<MediaProbeVersion> = {}
): MediaProbeVersion {
  return { sources: [], tracks: [], has_chapters: false, ...overrides };
}

function stream(overrides: Partial<ParsedStream> = {}): ParsedStream {
  return { id: 's1', type: 'debrid', ...overrides } as ParsedStream;
}

describe('matchEntry', () => {
  test('matches by torrent hash + fileIdx', () => {
    const v = version({
      sources: [
        { kind: 'torrent', torrent_info_hash: 'abc', torrent_file_idx: 1 },
      ],
    });
    const s = stream({ torrent: { infoHash: 'ABC', fileIdx: 1 } });
    assert.equal(matchEntry([v], s), v);
  });

  test('season-pack fileIdx mismatch does not match', () => {
    const v = version({
      sources: [
        { kind: 'torrent', torrent_info_hash: 'abc', torrent_file_idx: 1 },
      ],
    });
    const s = stream({ torrent: { infoHash: 'abc', fileIdx: 2 } });
    assert.equal(matchEntry([v], s), undefined);
  });

  test('matches nzb by id query param', () => {
    const v = version({
      sources: [{ kind: 'nzb', indexer: 'nzbnest', indexer_guid: 'guid123' }],
    });
    const s = stream({
      nzbUrl: 'https://nzbnest.com/api?t=get&id=guid123&apikey=x',
    });
    assert.equal(matchEntry([v], s), v);
  });

  test('matches hex guid embedded in path', () => {
    const guid = '1abc9603eb172f3e63ca5970f6518dd9';
    const v = version({
      sources: [{ kind: 'nzb', indexer: 'nzbnest', indexer_guid: guid }],
    });
    const s = stream({
      nzbUrl: `https://nzbnest.com/getnzb/${guid}.nzb&i=136164&r=key`,
    });
    assert.equal(matchEntry([v], s), v);
  });

  test('does not match when the indexer differs', () => {
    const v = version({
      sources: [{ kind: 'nzb', indexer: 'althub', indexer_guid: 'guid123' }],
    });
    const s = stream({
      nzbUrl: 'https://nzbnest.com/api?t=get&id=guid123&apikey=x',
    });
    assert.equal(matchEntry([v], s), undefined);
  });

  test('does not match when the indexer cannot be resolved', () => {
    const v = version({
      sources: [{ kind: 'nzb', indexer: 'nzbnest', indexer_guid: 'guid123' }],
    });
    const s = stream({
      nzbUrl: 'https://unknown-indexer.example/api?t=get&id=guid123&apikey=x',
    });
    assert.equal(matchEntry([v], s), undefined);
  });

  test('no identity fields yields no match', () => {
    const v = version({
      sources: [{ kind: 'torrent', torrent_info_hash: 'abc' }],
    });
    assert.equal(matchEntry([v], stream()), undefined);
  });
});

describe('extractNzbGuid', () => {
  test('id query param', () => {
    assert.equal(
      extractNzbGuid('https://indexer.example/api?t=get&id=guid123&apikey=x'),
      'guid123'
    );
  });

  test('guid in path, no query separator before the trailing params', () => {
    const guid = '1abc9603eb172f3e63ca5970f6518dd9';
    assert.equal(
      extractNzbGuid(
        `https://indexer.example/getnzb/${guid}.nzb&i=136164&r=key`
      ),
      guid
    );
  });

  test('guid in path, followed by a query string', () => {
    const guid = '29774b14147f37e383534f7d6e158575';
    assert.equal(
      extractNzbGuid(`https://indexer.example/getnzb/${guid}?r=key`),
      guid
    );
  });

  test('bare guid (not a URL)', () => {
    assert.equal(extractNzbGuid('raw-guid'), 'raw-guid');
  });
});

describe('resolveRemuxDbIndexer', () => {
  test('resolves a known indexer by hostname', () => {
    assert.equal(
      resolveRemuxDbIndexer('https://nzbnest.com/api?t=get&id=guid123'),
      'nzbnest'
    );
  });

  test('ignores a www. prefix', () => {
    assert.equal(
      resolveRemuxDbIndexer('https://www.nzbnest.com/api?t=get&id=guid123'),
      'nzbnest'
    );
  });

  test('unknown hostname resolves to undefined', () => {
    assert.equal(
      resolveRemuxDbIndexer('https://unknown-indexer.example/api'),
      undefined
    );
  });

  test('not a URL resolves to undefined', () => {
    assert.equal(resolveRemuxDbIndexer('raw-guid'), undefined);
  });
});

describe('toWireMediaInfo', () => {
  const hdrCases: Array<[string, Partial<TrackDetail>, string[]]> = [
    [
      'derives dv over hdr10+ and color_transfer',
      { dv_profile: 5, hdr10_plus_present: true, color_transfer: 'smpte2084' },
      ['dv'],
    ],
    [
      'derives hdr10+ when no dv profile',
      { hdr10_plus_present: true },
      ['hdr10+'],
    ],
    [
      'derives hdr10 from color_transfer smpte2084',
      { color_transfer: 'smpte2084' },
      ['hdr10'],
    ],
    [
      'derives hlg from color_transfer arib-std-b67',
      { color_transfer: 'arib-std-b67' },
      ['hlg'],
    ],
    ['no hdr tags when nothing indicates hdr', {}, []],
  ];

  for (const [name, overrides, expectedHdr] of hdrCases) {
    test(name, () => {
      const v = version({ tracks: [track(overrides)] });
      assert.deepEqual(toWireMediaInfo(v).video?.hdr, expectedHdr);
    });
  }

  test('maps audio and subtitle tracks', () => {
    const v = version({
      tracks: [
        track({
          kind: 'audio',
          language: 'eng',
          channels: 6,
          channel_layout: '5.1',
          codec: 'eac3',
          bit_rate: 640_000,
          sample_rate: 48_000,
        }),
        track({ kind: 'subtitle', language: 'fre', title: 'French' }),
      ],
    });
    const wire = toWireMediaInfo(v);
    assert.equal(wire.audio?.length, 1);
    assert.partialDeepStrictEqual(wire.audio?.[0], {
      codec: 'eac3',
      lang: 'eng',
      ch_layout: '5.1',
      ch: 6,
      br: 640_000,
      sample_rate: 48_000,
    });
    assert.partialDeepStrictEqual(wire.subtitle?.[0], {
      lang: 'fre',
      title: 'French',
    });
  });

  test('converts duration from seconds to nanoseconds', () => {
    const v = version({ duration: 120, size: 1000, bitrate: 500 });
    const wire = toWireMediaInfo(v);
    assert.equal(wire.format?.dur, 120 * 1_000_000_000);
    assert.equal(wire.format?.s, 1000);
    assert.equal(wire.format?.br, 500);
  });

  test('has_chapters reflects chapters length', () => {
    const parse = (chapters?: unknown[]) =>
      MediaProbeVersionSchema.parse({ sources: [], tracks: [], chapters });
    assert.equal(toWireMediaInfo(parse()).has_chapters, false);
    assert.equal(toWireMediaInfo(parse([{}])).has_chapters, true);
    assert.equal('chapters' in parse([{}]), false);
  });

  test('drops attachments', () => {
    const parse = (attachments: unknown[] | null) =>
      MediaProbeVersionSchema.parse({ sources: [], tracks: [], attachments });
    assert.equal('attachments' in parse([{ idx: 3 }]), false);
    assert.equal('attachments' in parse(null), false);
  });
});
