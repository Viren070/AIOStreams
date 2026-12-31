import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ParsedStream, UserData } from '../db/schemas.js';
import { constants } from '../utils/index.js';
import {
  addEmbeddedSubtitleTracks,
  buildEmbeddedSubtitleUrl,
  firstEligiblePayload,
  prewarmEmbeddedSubtitles,
} from './inject.js';
import { decodeEmbeddedSubsPayload } from './payload.js';

const BASE_URL = 'https://aio.example.com';

function stream(over: Record<string, unknown> = {}): ParsedStream {
  return {
    id: 's1',
    service: { id: constants.REALDEBRID_SERVICE, cached: true },
    url: 'https://example.com/playback/abc',
    filename: 'Show.S01E01.mkv',
    ...over,
  } as unknown as ParsedStream;
}

function userData(over: Record<string, unknown> = {}): UserData {
  return {
    embeddedSubtitles: true,
    preferredSubtitles: ['Spanish'],
    services: [
      {
        id: constants.REALDEBRID_SERVICE,
        enabled: true,
        credentials: { apiKey: 'rd-key' },
      },
    ],
    ...over,
  } as unknown as UserData;
}

describe('embedded subtitles listing', () => {
  it('buildsSubtitleUrl', () => {
    assert.equal(
      buildEmbeddedSubtitleUrl(BASE_URL, 'PAYLOAD', 'spa'),
      `${BASE_URL}/api/v1/debrid/subtitles/PAYLOAD/spa.srt`
    );
  });

  it('offReturnsSameArray', () => {
    const streams = [stream()];
    const before = structuredClone(streams);
    const out = addEmbeddedSubtitleTracks(
      streams,
      userData({ embeddedSubtitles: false }),
      BASE_URL
    );
    assert.equal(out, streams);
    assert.deepEqual(out, before);
  });

  it('addsOneEntryPerPreferredLanguage', () => {
    const original = stream();
    const out = addEmbeddedSubtitleTracks(
      [original],
      userData({ preferredSubtitles: ['Spanish', 'English'] }),
      BASE_URL
    );
    const subs = out[0].subtitles ?? [];
    assert.equal(subs.length, 2);
    const [spa, eng] = subs;
    assert.equal(spa.id, 'embedded-spa');
    assert.equal(spa.lang, 'spa');
    assert.equal(spa.label, 'Spanish (embedded)');
    assert.ok(spa.url.startsWith(`${BASE_URL}/api/v1/debrid/subtitles/`));
    assert.ok(spa.url.endsWith('/spa.srt'));
    assert.equal(eng.lang, 'eng');
    assert.equal(eng.label, 'English (embedded)');

    const encoded = spa.url.split('/').at(-2)!;
    assert.deepEqual(decodeEmbeddedSubsPayload(encoded), {
      target: original.url,
      iso6392: 'spa',
      name: 'Spanish',
      apiKey: 'rd-key',
    });
    // never mutated in place
    assert.equal(original.subtitles, undefined);
  });

  it('appendsToExistingSubtitles', () => {
    const existing = { id: 'addon-1', url: 'https://x/1.srt', lang: 'eng' };
    const original = stream({ subtitles: [existing] });
    const out = addEmbeddedSubtitleTracks([original], userData(), BASE_URL);
    assert.deepEqual(
      out[0].subtitles?.map((s) => s.id),
      ['addon-1', 'embedded-spa']
    );
    assert.equal(original.subtitles?.length, 1);
  });

  it('skipsIneligible', () => {
    const mp4 = stream({ id: 'mp4', filename: 'Show.S01E01.mp4' });
    const uncached = stream({
      id: 'uncached',
      service: { id: constants.REALDEBRID_SERVICE, cached: false },
    });
    const out = addEmbeddedSubtitleTracks(
      [mp4, uncached],
      userData(),
      BASE_URL
    );
    assert.equal(out[0], mp4);
    assert.equal(out[1], uncached);
  });

  it('noRdKeyNoChange', () => {
    const streams = [stream()];
    for (const services of [
      [],
      [
        {
          id: constants.REALDEBRID_SERVICE,
          enabled: false,
          credentials: { apiKey: 'rd-key' },
        },
      ],
    ]) {
      assert.equal(
        addEmbeddedSubtitleTracks(streams, userData({ services }), BASE_URL),
        streams
      );
    }
  });

  it('noPreferredLanguageNoChange', () => {
    const streams = [stream()];
    assert.equal(
      addEmbeddedSubtitleTracks(
        streams,
        userData({ preferredSubtitles: [], preferredLanguages: [] }),
        BASE_URL
      ),
      streams
    );
  });

  it('firstEligiblePayloadSkipsMp4', () => {
    const mp4 = stream({ url: 'https://example.com/mp4', filename: 'a.mp4' });
    const mkv = stream({ url: 'https://example.com/mkv' });
    assert.deepEqual(
      firstEligiblePayload(
        [mp4, mkv],
        userData({ preferredSubtitles: ['English', 'Spanish'] })
      ),
      {
        target: 'https://example.com/mkv',
        iso6392: 'eng',
        name: 'English',
        apiKey: 'rd-key',
      }
    );
    assert.equal(firstEligiblePayload([mp4], userData()), undefined);
  });

  it('prewarmWithoutEligibleStreamDoesNothing', () => {
    const mp4 = stream({ filename: 'a.mp4' });
    assert.doesNotThrow(() => prewarmEmbeddedSubtitles([], userData()));
    assert.doesNotThrow(() => prewarmEmbeddedSubtitles([mp4], userData()));
    assert.equal(firstEligiblePayload([mp4], userData()), undefined);
  });
});
