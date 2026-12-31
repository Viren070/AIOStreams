import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  convertFlagToLanguage,
  getLanguagesAfterMarker,
  getRegexForTextAfterEmojis,
  extractInfoHashFromMagnet,
  parseAgeString,
} from './utils.js';

const VALID_HASH = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('extractInfoHashFromMagnet', () => {
  it('extracts a hex BTIH followed by another param', () => {
    assert.equal(
      extractInfoHashFromMagnet(`magnet:?xt=urn:btih:${VALID_HASH}&dn=test`),
      VALID_HASH
    );
  });

  it('extracts a hex BTIH at the end of the string', () => {
    assert.equal(
      extractInfoHashFromMagnet(`magnet:?xt=urn:btih:${VALID_HASH}`),
      VALID_HASH
    );
  });

  it('rejects a BTIH with a trailing character instead of truncating it', () => {
    assert.equal(
      extractInfoHashFromMagnet(`magnet:?xt=urn:btih:${VALID_HASH}a&dn=test`),
      undefined
    );
  });
});

describe('parseAgeString', () => {
  it('converts ages to hours', () => {
    assert.equal(parseAgeString('5h'), 5);
    assert.equal(parseAgeString('2d'), 48);
  });

  it('rounds minutes up to the next full hour', () => {
    assert.equal(parseAgeString('46m'), 1);
    assert.equal(parseAgeString('90m'), 2);
  });
});

describe('convertFlagToLanguage', () => {
  it('maps a recognized flag to its language', () => {
    assert.equal(convertFlagToLanguage('🇬🇧'), 'English');
    assert.equal(convertFlagToLanguage('🇫🇷'), 'French');
  });

  it('returns undefined for a flag with no mapped language', () => {
    assert.equal(convertFlagToLanguage('🇦🇶'), undefined);
  });
});

describe('getLanguagesAfterMarker', () => {
  it('returns undefined when the marker is not present', () => {
    assert.equal(getLanguagesAfterMarker('hello world', '🎙️'), undefined);
  });

  it('extracts languages for flags after the marker', () => {
    assert.deepEqual(getLanguagesAfterMarker('🎙️ 🇬🇧 🇫🇷 rest', '🎙️'), [
      'English',
      'French',
    ]);
  });

  it('handles non-space whitespace between flags', () => {
    assert.deepEqual(getLanguagesAfterMarker('🎙️ 🇬🇧\t\n🇫🇷 rest', '🎙️'), [
      'English',
      'French',
    ]);
  });

  it('returns an empty array when the marker is present but no flag maps to a language', () => {
    assert.deepEqual(getLanguagesAfterMarker('🎙️ 🇦🇶 rest', '🎙️'), []);
  });

  it('escapes regex metacharacters in the indicator', () => {
    // unescaped '.' would wrongly match any character as a stand-in marker
    assert.equal(getLanguagesAfterMarker('x🇬🇧🇫🇷 rest', '.'), undefined);
    assert.deepEqual(getLanguagesAfterMarker('x.🇩🇪🇮🇹 rest', '.'), [
      'German',
      'Italian',
    ]);
  });
});

describe('getRegexForTextAfterEmojis', () => {
  const cases: Array<{
    name: string;
    emojis: string[];
    checks: Array<[input: string, expected: string]>;
    trim?: boolean;
  }> = [
    {
      name: 'stops at a default-presentation emoji',
      emojis: ['🎞️'],
      checks: [['🎞️ HEVC🎧 DD', 'HEVC']],
    },
    {
      name: 'stops at a text-presentation emoji forced via U+FE0F (e.g. gear)',
      emojis: ['🏷️'],
      checks: [['🏷️ Extended Edition ⚙️ GROUP', 'Extended Edition']],
      trim: true,
    },
    {
      name: 'stops at end of string',
      emojis: ['🏷️'],
      checks: [['🏷️ Extended Edition', 'Extended Edition']],
    },
    {
      name: 'stops at a newline',
      emojis: ['🏷️'],
      checks: [['🏷️ Extended Edition\n📄 movie.mkv', 'Extended Edition']],
    },
    {
      name: 'matches any of multiple given emojis',
      emojis: ['📄', '📁'],
      checks: [
        ['📄 file.mkv\n👤 5', 'file.mkv'],
        ['📁 folder\n👤 5', 'folder'],
      ],
    },
    {
      name: 'does not bleed into the next line for a marker-only line',
      emojis: ['🏷️'],
      checks: [['🏷️\n\nActual Text\n📄 movie.mkv', '']],
    },
    {
      name: 'does not leave a trailing \\r on CRLF input',
      emojis: ['🏷️'],
      checks: [['🏷️ Extended Edition\r\n📄 movie.mkv', 'Extended Edition']],
    },
    {
      name: 'stops at U+2028/U+2029 line terminators',
      emojis: ['🏷️'],
      checks: [
        ['🏷️ Extended Edition\u2028Bonus Text\n📄 movie.mkv', 'Extended Edition'],
        ['🏷️ Extended Edition\u2029Bonus Text\n📄 movie.mkv', 'Extended Edition'],
      ],
    },
    {
      name: 'does not throw for an emoji containing regex metacharacters',
      emojis: ['*️⃣'],
      checks: [['*️⃣ Extended Edition\n📄 movie.mkv', 'Extended Edition']],
    },
  ];

  for (const { name, emojis, checks, trim } of cases) {
    it(name, () => {
      const re = getRegexForTextAfterEmojis(emojis);
      for (const [input, expected] of checks) {
        const match = input.match(re)?.[1];
        assert.equal(trim ? match?.trim() : match, expected);
      }
    });
  }
});
