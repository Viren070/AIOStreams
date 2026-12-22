import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the preset dependency graph.
import '../index.js';
import { hebsyncCacheKey, hebsyncManifestUrl } from './hebsync.js';

const DEFAULT = 'https://hebsync.vago.co.il';
const PERSONAL = 'https://hebsync.vago.co.il/u/SEALED/manifest.json';

describe('HebSync manifest URL', () => {
  it('uses the default base when nothing is set', () => {
    assert.equal(hebsyncManifestUrl({}, DEFAULT), `${DEFAULT}/manifest.json`);
  });

  it('falls back to HebSync when HEBSYNC_URL is set but empty', () => {
    assert.equal(hebsyncManifestUrl({}, ''), `${DEFAULT}/manifest.json`);
  });

  it('does not repeat /manifest.json for a full configured manifest', () => {
    assert.equal(
      hebsyncManifestUrl({}, `${DEFAULT}/manifest.json`),
      `${DEFAULT}/manifest.json`
    );
  });

  it('keeps the query string of a manifest override', () => {
    assert.equal(
      hebsyncManifestUrl({ url: 'https://self.example/hs/?x=1' }, DEFAULT),
      'https://self.example/hs/manifest.json?x=1'
    );
    assert.equal(
      hebsyncManifestUrl(
        { url: 'https://self.example/manifest.json?x=1' },
        DEFAULT
      ),
      'https://self.example/manifest.json?x=1'
    );
  });

  it('uses a personal link from the password field as given', () => {
    assert.equal(
      hebsyncManifestUrl({ installLink: ` ${PERSONAL} ` }, DEFAULT),
      PERSONAL
    );
  });

  it('rejects a personal link in the exportable URL field', () => {
    assert.throws(
      () => hebsyncManifestUrl({ url: PERSONAL }, DEFAULT),
      /Personal link field/
    );
  });

  it('rejects a personal link that is not https or not a manifest', () => {
    for (const installLink of [
      'hebsync.vago.co.il/configure',
      'http://hebsync.vago.co.il/u/X/manifest.json',
      'https://hebsync.vago.co.il/configure',
    ]) {
      assert.throws(
        () => hebsyncManifestUrl({ installLink }, DEFAULT),
        /personal link should be/
      );
    }
  });
});

describe('HebSync cache key', () => {
  const request = (installLink?: string) =>
    hebsyncCacheKey({
      resource: 'subtitles',
      type: 'series',
      id: 'tt0903747:1:1',
      extras: 'filename=a.mkv',
      headers: undefined,
      options: installLink ? { installLink } : {},
    });

  it('keeps the default key for the public manifest', () => {
    assert.equal(request(), undefined);
  });

  it('never contains the personal link, and keeps people apart', () => {
    const mine = request(PERSONAL);
    const theirs = request('https://hebsync.vago.co.il/u/OTHER/manifest.json');
    assert.ok(mine && !mine.includes('SEALED'));
    assert.notEqual(mine, theirs);
    assert.equal(mine, request(PERSONAL));
  });
});
