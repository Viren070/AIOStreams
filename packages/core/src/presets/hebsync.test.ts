import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the preset dependency graph.
import '../index.js';
import {
  hebsyncBaseOptions,
  hebsyncCacheKey,
  hebsyncManifestUrl,
} from './hebsync.js';
import { redactPresetOptions } from '../utils/index.js';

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

  it('encodes slashes in the query and drops the fragment', () => {
    assert.equal(
      hebsyncManifestUrl(
        { url: 'https://self.example/hs/?p=a/b#frag' },
        DEFAULT
      ),
      'https://self.example/hs/manifest.json?p=a%2Fb'
    );
  });

  it('accepts a public instance mounted at /u', () => {
    assert.equal(
      hebsyncManifestUrl({ url: 'https://self.example/u/' }, DEFAULT),
      'https://self.example/u/manifest.json'
    );
  });

  it('rejects a personal link under a mount prefix or a /u/<x>/ base', () => {
    for (const url of [
      'https://self.example/hs/u/SEALED/manifest.json',
      'https://self.example/u/hs/',
    ]) {
      assert.throws(
        () => hebsyncManifestUrl({ url }, DEFAULT),
        /Personal link field/
      );
    }
  });

  it('uses a personal link from the password field as given', () => {
    assert.equal(
      hebsyncManifestUrl({ installLink: ` ${PERSONAL} ` }, DEFAULT),
      PERSONAL
    );
  });

  it('encodes query slashes and drops the fragment of a personal link', () => {
    assert.equal(
      hebsyncManifestUrl({ installLink: `${PERSONAL}?p=a/b#/x` }, DEFAULT),
      `${PERSONAL}?p=a%2Fb`
    );
  });

  it('rejects a personal link in the exportable URL field', () => {
    assert.throws(
      () => hebsyncManifestUrl({ url: PERSONAL }, DEFAULT),
      /Personal link field/
    );
  });

  it('rejects a personal link in the URL field even when also given as the personal link', () => {
    assert.throws(
      () =>
        hebsyncManifestUrl({ url: PERSONAL, installLink: PERSONAL }, DEFAULT),
      /Personal link field/
    );
  });

  it('rejects a percent-encoded personal link in the URL field', () => {
    for (const url of [
      'https://hebsync.vago.co.il/%75/SEALED/manifest.json',
      'https://hebsync.vago.co.il/U/SEALED/manifest.json',
      'https://hebsync.vago.co.il/x%2Fu%2FSEALED/manifest.json',
    ]) {
      assert.throws(
        () => hebsyncManifestUrl({ url }, DEFAULT),
        /Personal link field/
      );
    }
  });

  it('keeps a public URL alongside a personal link', () => {
    assert.equal(
      hebsyncManifestUrl({ url: DEFAULT, installLink: PERSONAL }, DEFAULT),
      PERSONAL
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

describe('HebSync exports', () => {
  it('keeps both the personal link and the URL override out', () => {
    const options = {
      name: 'HebSync',
      url: PERSONAL,
      installLink: PERSONAL,
    };
    const exported = redactPresetOptions(
      options,
      hebsyncBaseOptions([
        { id: 'name', name: 'Name', type: 'string' },
        { id: 'url', name: 'URL', type: 'url' },
        { id: 'resources', name: 'Resources', type: 'multi-select' },
      ]).concat({ id: 'installLink', name: 'Link', type: 'password' })
    );
    assert.equal(JSON.stringify(exported).includes('SEALED'), false);
    assert.equal(exported.name, 'HebSync');
  });

  it('also drops the URL when HEBSYNC_URL lists several URLs', () => {
    // The URL option baseOptions builds when HEBSYNC_URL lists several URLs.
    const [url] = hebsyncBaseOptions([
      {
        id: 'url',
        name: 'URL',
        type: 'select-with-custom',
        default: 'undefined',
        showInSimpleMode: true,
        options: [
          { label: 'https://hebsync.vago.co.il', value: 'undefined' },
          { label: 'https://self.example', value: 'https://self.example' },
        ],
      },
    ]).filter((option) => option.id === 'url');
    assert.equal(url.type, 'password');
    assert.equal(url.options, undefined);
    const exported = redactPresetOptions({ url: PERSONAL }, [url]);
    assert.equal(exported.url, undefined);
  });
});
