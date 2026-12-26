import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../../torznab/addon.js';
import { extractTorznabInfoHash, TorznabSearchResultItem } from './api.js';

const VALID_HASH = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
/** Base32 BTIH encoding of VALID_HASH, per BEP 3. */
const VALID_HASH_BASE32 = 'VKVKVKVKVKVKVKVKVKVKVKVKVKVKVKVK';

function makeResult(overrides: {
  infohash?: string;
  magneturl?: string;
  enclosure?: { url: string; type: string }[];
}): TorznabSearchResultItem {
  return {
    title: 'Test.Release.1080p',
    link: undefined,
    guid: 'guid-1',
    pubDate: new Date().toUTCString(),
    prowlarrindexer: undefined,
    jackettindexer: undefined,
    type: undefined,
    size: undefined,
    enclosure: (overrides.enclosure ?? []).map((e) => ({
      url: e.url,
      type: e.type,
      length: 0,
    })),
    torznab: {
      infohash: overrides.infohash,
      magneturl: overrides.magneturl,
    },
  };
}

describe('extractTorznabInfoHash', () => {
  const cases: Array<
    [string, Parameters<typeof makeResult>[0], string | undefined]
  > = [
    ['returns a valid infohash attr directly', { infohash: VALID_HASH }, VALID_HASH],
    [
      'lowercases an uppercase infohash',
      { infohash: VALID_HASH.toUpperCase() },
      VALID_HASH,
    ],
    [
      'falls back to magneturl when infohash is present but invalid',
      {
        infohash: 'not-a-real-hash',
        magneturl: `magnet:?xt=urn:btih:${VALID_HASH}&dn=test`,
      },
      VALID_HASH,
    ],
    [
      'falls back to a magnet enclosure when infohash and magneturl are both absent',
      {
        enclosure: [
          {
            url: `magnet:?xt=urn:btih:${VALID_HASH}&dn=test`,
            type: 'application/x-bittorrent',
          },
        ],
      },
      VALID_HASH,
    ],
    [
      'accepts the magnet-specific enclosure type from the torznab torrent-support spec',
      {
        enclosure: [
          {
            url: `magnet:?xt=urn:btih:${VALID_HASH}&dn=test`,
            type: 'application/x-bittorrent;x-scheme-handler/magnet',
          },
        ],
      },
      VALID_HASH,
    ],
    [
      'uses a later magnet enclosure when the first hash is invalid',
      {
        enclosure: [
          {
            url: 'magnet:?xt=urn:btih:not-a-real-hash',
            type: 'application/x-bittorrent',
          },
          {
            url: `magnet:?xt=urn:btih:${VALID_HASH}&dn=test`,
            type: 'application/x-bittorrent',
          },
        ],
      },
      VALID_HASH,
    ],
    [
      'ignores a non-magnet .torrent enclosure',
      {
        enclosure: [
          {
            url: 'https://example.com/download.torrent',
            type: 'application/x-bittorrent',
          },
        ],
      },
      undefined,
    ],
    ['returns undefined when nothing usable is present', {}, undefined],
    [
      'converts a base32 infohash attr to canonical hex',
      { infohash: VALID_HASH_BASE32 },
      VALID_HASH,
    ],
    [
      'converts a base32 BTIH in magneturl to canonical hex',
      { magneturl: `magnet:?xt=urn:btih:${VALID_HASH_BASE32}&dn=test` },
      VALID_HASH,
    ],
  ];

  for (const [name, overrides, expected] of cases) {
    it(name, () => {
      assert.equal(extractTorznabInfoHash(makeResult(overrides)), expected);
    });
  }
});
