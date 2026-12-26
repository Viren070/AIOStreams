import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaSourceRecord, PlaybackMemo } from '@aiostreams/core';
import type { JellyfinRequestContext } from './context.js';

const store = vi.hoisted(() => ({
  latest: undefined as unknown,
  written: [] as unknown[],
  hash: vi.fn(),
}));

vi.mock('@aiostreams/core', () => ({
  constants: {},
  getSimpleTextHash: (text: string) => text,
  parsePlaybackUrl: (url: string) => {
    if (url.includes('%ZZ')) throw new URIError('URI malformed');
    const [, auth, fileInfoRaw] = /^own:(.+)\/(.+)$/.exec(url) ?? [];
    return auth ? { fileInfoRaw, metadataId: 'm', filename: 'f' } : undefined;
  },
  unwrapProxyUrl: (url: string) => url.replace(/^.*\?proxied=/, ''),
  createLogger: () => ({ debug: () => {}, info: () => {} }),
  addonSubtitleTracks: (subs: { url: string }[]) =>
    subs.map(({ url }) => ({ url })),
  resolveByItem: async () => store.latest,
  writePlaybackMemo: async (memo: unknown) => {
    store.written.push(structuredClone(memo));
  },
  videoHashFor: store.hash,
}));

const { enrichSourceSubtitles, keepEnrichedSubtitles } =
  await import('./resolve.js');

const source = (msid: string, extra: object = {}) =>
  ({
    msid,
    url: `http://host/${msid}`,
    subtitles: [],
    live: false,
    extension: {},
    ...extra,
  }) as unknown as MediaSourceRecord;

const memoOf = (psid: string, sources: MediaSourceRecord[]) =>
  ({
    psid,
    itemId: 'item',
    type: 'movie',
    videoId: 'tt1',
    sources,
  }) as unknown as PlaybackMemo;

const contextOf = (...urls: string[]) => {
  const getSubtitles = vi.fn(async (..._args: unknown[]) => ({
    data: urls.map((url) => ({ url })),
  }));
  const ctx = {
    uuid: 'user',
    userData: {},
    profile: {},
    scope: () => 'scope',
    engine: async () => ({ servesSubtitles: () => true, getSubtitles }),
  } as unknown as JellyfinRequestContext;
  return { ctx, getSubtitles };
};

const urls = (record?: MediaSourceRecord) =>
  record?.subtitles.map((t) => t.url);
const written = () => store.written.at(-1) as PlaybackMemo;

beforeEach(() => {
  store.latest = undefined;
  store.written = [];
  store.hash.mockReset();
});

describe('enrichSourceSubtitles', () => {
  it('sends the hash and the size read with it', async () => {
    store.hash.mockResolvedValue({ hash: 'abc', size: 7 });
    const { ctx, getSubtitles } = contextOf('new');
    const memo = memoOf('one', [source('a', { size: 5 })]);
    await enrichSourceSubtitles(ctx, memo, 'a', { hash: true });
    expect(getSubtitles.mock.calls[0][2]).toBe('videoHash=abc&videoSize=7');
    expect(urls(written().sources[0])).toEqual(['new']);
  });

  it('keeps hashes apart for versions of one release', async () => {
    const mediaInfo = { releaseKeys: ['btih:same'] };
    const { ctx } = contextOf();
    const memo = memoOf('one', [
      source('a', { mediaInfo }),
      source('b', { mediaInfo }),
    ]);
    await enrichSourceSubtitles(ctx, memo, 'a', { hash: true });
    await enrichSourceSubtitles(ctx, memo, 'b', { hash: true });
    const [a, b] = store.hash.mock.calls.map(([, opts]) => opts.key);
    expect(a).not.toBe(b);
  });

  it('reads a hash again once an id points at another file, whatever proxies it', async () => {
    const { ctx } = contextOf();
    for (const url of [
      'http://proxy/1?proxied=http://host/file',
      'http://proxy/2?proxied=http://host/file',
      'http://proxy/3?proxied=http://host/other',
    ])
      await enrichSourceSubtitles(
        ctx,
        memoOf('one', [source('a', { url })]),
        'a',
        { hash: true }
      );
    const [first, again, other] = store.hash.mock.calls.map(
      ([, opts]) => opts.key
    );
    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });

  it('reads no file its service has yet to download', async () => {
    const { ctx, getSubtitles } = contextOf('new');
    const memo = memoOf('one', [source('a', { extension: { cached: false } })]);
    await enrichSourceSubtitles(ctx, memo, 'a', { hash: true });
    expect(store.hash).not.toHaveBeenCalled();
    expect(getSubtitles).toHaveBeenCalledOnce();
    expect(urls(written().sources[0])).toEqual(['new']);
  });

  it('keeps a newer run that replaced its memo meanwhile', async () => {
    const { ctx } = contextOf('new');
    const file = 'http://proxy/1?proxied=http://host/file';
    const fresh = 'http://proxy/2?proxied=http://host/file';
    const memo = memoOf('old', [source('a', { url: file }), source('gone')]);
    store.hash.mockImplementation(async () => {
      store.latest = memoOf('newer', [
        source('added'),
        source('a', { url: fresh }),
      ]);
      return { hash: 'abc', size: 7 };
    });
    await enrichSourceSubtitles(ctx, memo, 'a', { hash: true });
    expect(written().psid).toBe('newer');
    expect(written().sources.map((s) => s.msid)).toEqual(['added', 'a']);
    expect(written().sources[1]).toMatchObject({
      url: fresh,
      videoHash: 'abc',
      subtitlesEnriched: true,
    });
    expect(urls(written().sources[1])).toEqual(['new']);
    expect(memo.psid).toBe('newer');
  });

  it('adds after subtitles another request listed, and answers with the same order', async () => {
    const { ctx } = contextOf('new', 'theirs');
    const record = source('a');
    const memo = memoOf('one', [record]);
    store.latest = memoOf('one', [
      source('a', { subtitles: [{ url: 'theirs' }], subtitlesEnriched: true }),
    ]);
    await enrichSourceSubtitles(ctx, memo, 'a');
    expect(urls(written().sources[0])).toEqual(['theirs', 'new']);
    expect(urls(record)).toEqual(['theirs', 'new']);
  });

  it('drops the hash when a newer run has another file under the id, then reads its own', async () => {
    const { ctx, getSubtitles } = contextOf('new');
    const memo = memoOf('old', [source('a')]);
    store.hash.mockImplementationOnce(async () => {
      store.latest = memoOf('newer', [
        source('a', { url: 'http://host/other' }),
      ]);
      return { hash: 'abc', size: 7 };
    });
    await enrichSourceSubtitles(ctx, memo, 'a', { hash: true });
    expect(written().sources[0].videoHash).toBeUndefined();
    expect(written().sources[0].hashedSize).toBeUndefined();

    store.hash.mockResolvedValueOnce({ hash: 'def', size: 8 });
    await enrichSourceSubtitles(ctx, memo, 'a', { hash: true });
    expect(getSubtitles.mock.calls.at(-1)?.[2]).toBe(
      'videoHash=def&videoSize=8'
    );
    expect(urls(written().sources[0])).toEqual(['new']);
  });

  it('adds its version to a newer run that lacks it', async () => {
    const { ctx } = contextOf('new');
    const memo = memoOf('old', [source('a')]);
    store.latest = memoOf('newer', [source('b')]);
    await enrichSourceSubtitles(ctx, memo, 'a');
    expect(written().sources.map((s) => s.msid)).toEqual(['b', 'a']);
  });
});

describe('keepEnrichedSubtitles', () => {
  const before = memoOf('old', [
    source('a', {
      url: 'http://proxy/1?proxied=http://host/file',
      subtitles: [{ url: 'found' }],
      subtitlesEnriched: true,
      videoHash: 'abc',
      hashedSize: 7,
    }),
  ]);

  it('keeps the hash for the same file, whatever proxies it', () => {
    const memo = memoOf('new', [
      source('a', { url: 'http://proxy/2?proxied=http://host/file' }),
    ]);
    keepEnrichedSubtitles(memo, before);
    expect(memo.sources[0]).toMatchObject({ videoHash: 'abc', hashedSize: 7 });
  });

  it('keeps the hash for our own playback URL, encrypted anew', () => {
    const own = memoOf('old', [
      source('a', {
        url: 'own:auth1/file',
        subtitlesEnriched: true,
        videoHash: 'abc',
      }),
    ]);
    const same = memoOf('new', [source('a', { url: 'own:auth2/file' })]);
    keepEnrichedSubtitles(same, own);
    expect(same.sources[0].videoHash).toBe('abc');
    const other = memoOf('new', [source('a', { url: 'own:auth2/other' })]);
    keepEnrichedSubtitles(other, own);
    expect(other.sources[0].videoHash).toBeUndefined();
  });

  it('compares URLs as they are when one cannot be parsed', () => {
    const url = 'http://host/api/v1/debrid/playback/auth/-/file/meta/%ZZ.mkv';
    const broken = memoOf('old', [
      source('a', { url, subtitlesEnriched: true, videoHash: 'abc' }),
    ]);
    const memo = memoOf('new', [source('a', { url })]);
    keepEnrichedSubtitles(memo, broken);
    expect(memo.sources[0].videoHash).toBe('abc');
  });

  it('keeps only the subtitles for another file', () => {
    const memo = memoOf('new', [source('a', { url: 'http://host/other' })]);
    keepEnrichedSubtitles(memo, before);
    expect(urls(memo.sources[0])).toEqual(['found']);
    expect(memo.sources[0].videoHash).toBeUndefined();
    expect(memo.sources[0].hashedSize).toBeUndefined();
  });
});
