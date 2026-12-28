import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { describe, it, type TestContext } from 'node:test';
import { M3uAddon, StreamSchema } from '../../index.js';
import { Wrapper } from '../../main/wrapper.js';
import { TieredStore } from '../livetv/index.js';
import type { Source } from './lineup.js';
import { parsePlaylist } from './playlist.js';

const LIVE = 'https://example.com/live.m3u8';
const AGENT = 'otg/1.5.1 (AppleTv)';

async function entry(...lines: string[]) {
  const { entries } = await parsePlaylist(Readable.from(lines));
  assert.equal(entries.length, 1);
  return entries[0];
}

describe('M3U playlist headers', () => {
  for (const option of [
    'http-referrer=',
    'http-referrer= ',
    'http-referrer',
    'http-referer=',
  ]) {
    it(`ignores a blank VLC "${option}" and keeps the user agent`, async () => {
      const channel = await entry(
        '#EXTINF:-1,News',
        `#EXTVLCOPT:${option}`,
        `#EXTVLCOPT:http-user-agent=${AGENT}`,
        LIVE
      );
      assert.deepEqual(channel.headers, { 'User-Agent': AGENT });
    });
  }

  it('keeps a valid referer with a blank VLC user agent', async () => {
    const channel = await entry(
      '#EXTINF:-1,News',
      '#EXTVLCOPT:http-referer=https://example.com/?id=1',
      '#EXTVLCOPT:http-user-agent= ',
      LIVE
    );
    assert.deepEqual(channel.headers, { Referer: 'https://example.com/?id=1' });
  });

  it('ignores blank Kodi and pipe values without overwriting earlier headers', async () => {
    const channel = await entry(
      '#EXTINF:-1,News',
      '#KODIPROP:inputstream.adaptive.stream_headers=Cookie= &Origin=%20& user-agent =My%20Player',
      `${LIVE}|User-Agent=%20&Cookie= & referrer =https://example.com`
    );
    assert.deepEqual(channel.headers, {
      'User-Agent': 'My Player',
      Referer: 'https://example.com',
    });
  });

  it('omits headers when the stream and catch-up pipes contain only blanks', async () => {
    const channel = await entry(
      '#EXTINF:-1 catchup="append" catchup-source="?start={utc}|Referer=%20&Origin= ",News',
      `${LIVE}|Cookie=%20&Referer= & =ignored`
    );
    assert.ok(channel.catchup);
    assert.equal(channel.catchup.headers, undefined);
    assert.equal(channel.headers, undefined);
  });

  it('omits an empty catch-up header map', async () => {
    const channel = await entry(
      '#EXTINF:-1 catchup="append" catchup-source="?start={utc}|Referer=",News',
      LIVE
    );
    assert.ok(channel.catchup);
    assert.equal(channel.catchup.headers, undefined);
  });

  it('merges valid catch-up headers over the live headers', async () => {
    const channel = await entry(
      '#EXTINF:-1 catchup="append" catchup-source="?start={utc}|User-Agent=%20&!cookie=id%3D2",News',
      `#EXTVLCOPT: http-user-agent =${AGENT}`,
      `${LIVE}|Cookie=id%3D1`
    );
    assert.deepEqual(channel.catchup?.headers, {
      'User-Agent': AGENT,
      Cookie: 'id=2',
    });
    assert.deepEqual(channel.headers, { 'User-Agent': AGENT, Cookie: 'id=1' });
  });
});

// Supply a lineup without downloading a playlist or waiting for a cache refresh.
async function validatedStream(t: TestContext, source: Source, suffix = '') {
  const addon = new M3uAddon({ url: 'https://example.com/playlist.m3u' });
  t.mock.method(TieredStore.prototype, 'getOrRevalidate', async () => ({
    channels: [{ key: 'news', name: 'News', sources: [source] }],
    byKey: new Map([['news', 0]]),
  }));
  const streams = await addon.getStreams(
    'tv',
    `${addon['prefix']}news${suffix}`
  );
  assert.equal(streams.length, 1);
  assert.deepEqual(
    Wrapper.prototype['validateArray'](streams, StreamSchema, 'streams'),
    streams
  );
  return streams[0];
}

describe('M3uAddon.getStreams', () => {
  it('returns a valid stream for a playlist with a blank referrer', async (t) => {
    const channel = await entry(
      '#EXTINF:-1,News',
      '#EXTVLCOPT:http-referrer= ',
      `#EXTVLCOPT:http-user-agent=${AGENT}`,
      LIVE
    );
    const stream = await validatedStream(t, channel);
    assert.equal(stream.url, LIVE);
    assert.deepEqual(stream.behaviorHints, {
      notWebReady: true,
      proxyHeaders: { request: { 'User-Agent': AGENT } },
    });
  });

  it('keeps the user agent from a cached lineup with a blank referer', async (t) => {
    const stream = await validatedStream(t, {
      url: LIVE,
      headers: { Referer: '', 'User-Agent': AGENT },
    });
    assert.deepEqual(stream.behaviorHints?.proxyHeaders?.request, {
      'User-Agent': AGENT,
    });
  });

  it('leaves HLS web ready when its only cached header is blank', async (t) => {
    const stream = await validatedStream(t, {
      url: LIVE,
      headers: { Referer: '' },
    });
    assert.equal(stream.behaviorHints, undefined);
  });

  it('keeps non-HLS streams marked not web ready without usable headers', async (t) => {
    const stream = await validatedStream(t, {
      url: 'https://example.com/live.ts',
      headers: { Referer: ' \t', ' ': 'ignored' },
    });
    assert.deepEqual(stream.behaviorHints, { notWebReady: true });
  });

  it('filters cached catch-up headers before validation', async (t) => {
    const now = Math.floor(Date.now() / 1000);
    const stream = await validatedStream(
      t,
      {
        url: LIVE,
        catchup: {
          template: `${LIVE}?start={utc}`,
          days: 1,
          correction: 0,
          headers: { '': 'ignored', Referer: ' ', Cookie: 'id=2' },
        },
      },
      `:${now - 120}:${now - 60}`
    );
    assert.equal(stream.url, `${LIVE}?start=${now - 120}`);
    assert.deepEqual(stream.behaviorHints, {
      notWebReady: true,
      proxyHeaders: { request: { Cookie: 'id=2' } },
    });
  });
});
