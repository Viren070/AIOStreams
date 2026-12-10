import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../config/index.js';
import { decodeProxyToken } from '../proxy/token.js';
import type { ParsedStream, UserData } from '../db/schemas.js';
import Proxifier from './proxifier.js';

const originalEnabled = config.bootstrap.enableBuiltInRemux;
const user = 'remux-only-test';
const originalPassword = config.bootstrap.auth.get(user);

before(() => {
  Object.assign(config.bootstrap, { enableBuiltInRemux: true });
  config.bootstrap.auth.set(user, 'fixture');
});
after(() => {
  Object.assign(config.bootstrap, { enableBuiltInRemux: originalEnabled });
  if (originalPassword === undefined) config.bootstrap.auth.delete(user);
  else config.bootstrap.auth.set(user, originalPassword);
});

function stream(url = 'https://cdn.example.test/movie.mkv'): ParsedStream {
  return {
    url,
    filename: 'movie.mkv',
    addon: { preset: { id: 'fixture' } },
  } as ParsedStream;
}

function proxifier(
  enabled: boolean,
  remuxForSafari: boolean,
  sendRemuxedHlsToSafari?: boolean
) {
  return new Proxifier({
    proxy: {
      id: 'builtin',
      enabled,
      remuxForSafari,
      sendRemuxedHlsToSafari,
      credentials: `${user}:fixture`,
      url: config.bootstrap.baseUrl,
    },
  } as UserData);
}

describe('Safari-only proxy generation', () => {
  it('creates a remux-only token for direct and owned playback URLs', async () => {
    const direct = stream();
    const owned = stream(
      `${config.bootstrap.baseUrl}/api/v1/debrid/playback/a/b/c/movie.mkv`
    );
    await proxifier(false, true).proxify([direct, owned]);
    for (const item of [direct, owned]) {
      const token = new URL(item.url!).pathname.split('/').at(-2)!;
      const decoded = decodeProxyToken(token);
      assert.ok(decoded);
      const data = JSON.parse(decoded.rawData);
      assert.equal(data.remuxOnly, true);
      assert.equal(data.remuxForSafari, true);
      assert.ok(!data.url.includes('__aiostreams_proxy'));
    }
  });

  it('leaves header- and credential-dependent sources untouched', async () => {
    const header = stream();
    header.requestHeaders = { Authorization: 'fixture' };
    const urlAuth = stream('https://user:fixture@cdn.example.test/movie.mkv');
    await proxifier(false, true).proxify([header, urlAuth]);
    assert.equal(header.url, 'https://cdn.example.test/movie.mkv');
    assert.equal(header.requestHeaders?.Authorization, 'fixture');
    assert.equal(
      urlAuth.url,
      'https://user:fixture@cdn.example.test/movie.mkv'
    );
  });

  it('does not wrap URLs when the instance or user toggle is off', async () => {
    const item = stream();
    Object.assign(config.bootstrap, { enableBuiltInRemux: false });
    try {
      await proxifier(false, true).proxify([item]);
      assert.equal(item.url, 'https://cdn.example.test/movie.mkv');
    } finally {
      Object.assign(config.bootstrap, { enableBuiltInRemux: true });
    }
    await proxifier(false, false).proxify([item]);
    assert.equal(item.url, 'https://cdn.example.test/movie.mkv');
  });

  it('leaves URLs direct when HLS output and the main proxy are off', async () => {
    const item = stream();
    await proxifier(false, true, false).proxify([item]);
    assert.equal(item.url, 'https://cdn.example.test/movie.mkv');
  });

  it('marks enabled built-in proxy URLs for direct Safari playback when output is off', async () => {
    const item = stream();
    await proxifier(true, true, false).proxify([item]);
    const token = new URL(item.url!).pathname.split('/').at(-2)!;
    const decoded = decodeProxyToken(token);
    assert.ok(decoded);
    const data = JSON.parse(decoded.rawData);
    assert.equal(data.remuxForSafari, false);
    assert.equal(data.remuxOnly, false);
    assert.equal(data.directForSafari, true);
  });

  it('marks owned playback URLs to avoid proxying again in direct Safari mode', async () => {
    const item = stream(
      `${config.bootstrap.baseUrl}/api/v1/debrid/playback/a/b/c/movie.mkv`
    );
    await proxifier(true, true, false).proxify([item]);
    const token = new URL(item.url!).pathname.split('/').at(-2)!;
    const decoded = decodeProxyToken(token);
    assert.ok(decoded);
    const data = JSON.parse(decoded.rawData);
    assert.equal(data.directForSafari, true);
    assert.equal(new URL(data.url).searchParams.get('from_proxy'), '1');
  });

  it('keeps fully enabled proxy tokens in normal proxy mode', async () => {
    const item = stream();
    await proxifier(true, true).proxify([item]);
    const token = new URL(item.url!).pathname.split('/').at(-2)!;
    const decoded = decodeProxyToken(token);
    assert.ok(decoded);
    const data = JSON.parse(decoded.rawData);
    assert.equal(data.remuxOnly, false);
    assert.equal(data.remuxForSafari, true);
    assert.equal(data.directForSafari, false);
  });
});
