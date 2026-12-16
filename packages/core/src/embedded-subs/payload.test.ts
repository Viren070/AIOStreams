import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { encryptString } from '../utils/index.js';
import {
  decodeEmbeddedSubsPayload,
  EmbeddedSubsError,
  encodeEmbeddedSubsPayload,
  parseRdDownloadId,
  type EmbeddedSubsPayload,
} from './payload.js';

const payload: EmbeddedSubsPayload = {
  target: 'https://example.com/playback/abc',
  iso6392: 'spa',
  name: 'Spanish',
  apiKey: 'secret-key',
};

function isBadPayload(e: unknown): boolean {
  return e instanceof EmbeddedSubsError && e.code === 'BAD_PAYLOAD';
}

describe('embedded subtitles payload', () => {
  it('payloadRoundTrip', () => {
    const encoded = encodeEmbeddedSubsPayload(payload);
    assert.ok(!encoded.includes('secret-key'));
    assert.deepEqual(decodeEmbeddedSubsPayload(encoded), payload);
  });

  it('badPayload', () => {
    assert.throws(
      () => decodeEmbeddedSubsPayload('not-a-payload'),
      isBadPayload
    );
    const wrongShape = encryptString(JSON.stringify({ target: 'x' })).data!;
    assert.throws(() => decodeEmbeddedSubsPayload(wrongShape), isBadPayload);
    const notJson = encryptString('{').data!;
    assert.throws(() => decodeEmbeddedSubsPayload(notJson), isBadPayload);
  });

  it('parsesRdDownloadId', () => {
    assert.equal(
      parseRdDownloadId(
        'https://abc1.download.real-debrid.com/d/XYZ123/file.mkv'
      ),
      'XYZ123'
    );
    assert.equal(
      parseRdDownloadId('https://example.com/d/XYZ123/file.mkv'),
      undefined
    );
    assert.equal(parseRdDownloadId('not a url'), undefined);
  });
});
