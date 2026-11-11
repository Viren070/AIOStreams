import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ParsedStream } from '../db/schemas.js';
import { constants } from '../utils/index.js';
import {
  blockText,
  cuesFromBlocks,
  isCueIndexComplete,
  isEmbeddedSubsEligible,
  matchesLanguage,
  messageSrt,
  noticeSrt,
  preferFullTrack,
  preferredSubtitleLanguages,
} from './domain.js';

function stream(over: Record<string, unknown> = {}): ParsedStream {
  return {
    service: { id: constants.REALDEBRID_SERVICE, cached: true },
    url: 'https://example.com/x',
    filename: 'Movie.2020.mkv',
    ...over,
  } as unknown as ParsedStream;
}

describe('embedded-subs domain', () => {
  it('prefersSubtitleLanguagesThenAudio', () => {
    assert.deepEqual(
      preferredSubtitleLanguages({
        preferredSubtitles: ['Latino', 'Multi', 'English'],
        preferredLanguages: ['French'],
      }),
      [
        { name: 'Spanish', iso6392: 'spa' },
        { name: 'English', iso6392: 'eng' },
      ]
    );
    assert.deepEqual(
      preferredSubtitleLanguages({
        preferredSubtitles: [],
        preferredLanguages: ['Original', 'French'],
      }),
      [{ name: 'French', iso6392: 'fra' }]
    );
  });

  it('capsAtThree', () => {
    const out = preferredSubtitleLanguages({
      preferredSubtitles: ['English', 'French', 'German', 'Italian', 'Latino'],
    });
    assert.equal(out.length, 3);
  });

  it('eligibility', () => {
    assert.equal(isEmbeddedSubsEligible(stream()), true);
    assert.equal(
      isEmbeddedSubsEligible(stream({ filename: 'Movie.mp4' })),
      false
    );
    assert.equal(isEmbeddedSubsEligible(stream({ proxied: true })), false);
    assert.equal(
      isEmbeddedSubsEligible(
        stream({ service: { id: 'torbox', cached: true } })
      ),
      false
    );
    assert.equal(
      isEmbeddedSubsEligible(
        stream({ service: { id: constants.REALDEBRID_SERVICE, cached: false } })
      ),
      false
    );
    assert.equal(isEmbeddedSubsEligible(stream({ url: undefined })), false);
    assert.equal(isEmbeddedSubsEligible(stream({ filename: undefined })), true);
  });

  it('matchesLanguageForms', () => {
    for (const tag of ['spa', 'es', 'es-419', 'spa-ES']) {
      assert.equal(matchesLanguage(tag, 'spa'), true, tag);
    }
    assert.equal(matchesLanguage('fre', 'fra'), true);
    assert.equal(matchesLanguage('fra', 'fra'), true);
    assert.equal(matchesLanguage('eng', 'fra'), false);
  });

  it('assTextKeepsCommas', () => {
    const payload = new TextEncoder().encode(
      '0,0,Default,,0,0,0,,{\\i1}Hi, you{\\i0}\\Nthere'
    );
    assert.equal(blockText('S_TEXT/ASS', payload), 'Hi, you\nthere');
    assert.equal(
      blockText('S_TEXT/UTF8', new TextEncoder().encode('a, b')),
      'a, b'
    );
  });

  it('indexCompleteness', () => {
    assert.equal(isCueIndexComplete(270, 24 * 60_000), true);
    assert.equal(isCueIndexComplete(19, 45 * 60_000), false);
    assert.equal(isCueIndexComplete(0, 45 * 60_000), false);
    assert.equal(isCueIndexComplete(5, undefined), true);
    assert.equal(isCueIndexComplete(0, undefined), false);
  });

  it('noticeRepeatsEveryMinute', () => {
    const srt = noticeSrt(180_000);
    const times = [
      ...srt.matchAll(/(\d\d:\d\d:\d\d),000 --> (\d\d:\d\d:\d\d),000/g),
    ];
    assert.deepEqual(
      times.map((m) => [m[1], m[2]]),
      [
        ['00:00:00', '00:00:10'],
        ['00:01:00', '00:01:10'],
        ['00:02:00', '00:02:10'],
      ]
    );
  });

  it('cuesFromBlocksEnds', () => {
    const cues = cuesFromBlocks([
      { timeMs: 5000, text: 'b' },
      { timeMs: 1000, durationMs: 500, text: 'a' },
      { timeMs: 9000, text: 'c' },
      { timeMs: 7000, text: '  ' },
    ]);
    assert.deepEqual(cues, [
      { startMs: 1000, endMs: 1500, text: 'a' },
      { startMs: 5000, endMs: 9000, text: 'b' },
      { startMs: 9000, endMs: 12000, text: 'c' },
    ]);
  });

  it('cuesFromBlocksNeverZeroLength', () => {
    const cues = cuesFromBlocks([
      { timeMs: 1000, text: 'a' },
      { timeMs: 1000, text: 'b' },
      { timeMs: 5000, durationMs: 0, text: 'c' },
      { timeMs: 6000, durationMs: 0, text: 'd' },
    ]);
    assert.deepEqual(cues, [
      { startMs: 1000, endMs: 5000, text: 'a' },
      { startMs: 1000, endMs: 5000, text: 'b' },
      { startMs: 5000, endMs: 6000, text: 'c' },
      { startMs: 6000, endMs: 9000, text: 'd' },
    ]);
  });

  it('messagesWithoutUsableDurationUseTheDefault', () => {
    for (const bad of [0, -5, Number.NaN]) {
      assert.equal(messageSrt('x', bad), messageSrt('x'), String(bad));
      assert.equal(noticeSrt(bad), noticeSrt(), String(bad));
    }
    assert.match(messageSrt('x'), /00:00:00,000 --> 04:00:00,000/);
  });

  it('assDrawingsAreDropped', () => {
    const payload = new TextEncoder().encode(
      '0,0,Sign,,0,0,0,,{\\an7\\pos(10,10)\\p1}m 0 0 l 100 0 100 100{\\p0}Exit{\\p2}m 1 1'
    );
    assert.equal(blockText('S_TEXT/ASS', payload), 'Exit');
  });

  it('blankLinesInsideACueAreCollapsed', () => {
    const ass = new TextEncoder().encode(
      '0,0,Default,,0,0,0,,One\\N\\NTwo\\N\\h\\NThree\\N'
    );
    assert.equal(blockText('S_TEXT/ASS', ass), 'One\nTwo\nThree');
    const utf8 = new TextEncoder().encode('\r\nOne\r\n\r\nTwo\n\n');
    assert.equal(blockText('S_TEXT/UTF8', utf8), 'One\nTwo');
  });

  it('prefersAFullTrackOverAForcedOne', () => {
    const forced = { number: 2, forced: true };
    const named = { number: 3, forced: false, name: 'Español (Forzados)' };
    const signs = { number: 4, forced: false, name: 'Signs & Songs' };
    const full = { number: 5, forced: false, name: 'Español (Completos)' };
    assert.equal(preferFullTrack([forced, named, signs, full]), full);
    assert.equal(preferFullTrack([forced, named]), forced);
    assert.equal(preferFullTrack([]), undefined);
  });
});
