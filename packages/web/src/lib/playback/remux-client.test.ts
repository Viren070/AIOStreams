/* eslint-disable lingui/no-unlocalized-strings */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { remuxSourceUrl, resolveRemux, seekRemux } from './remux-client';

afterEach(() => vi.unstubAllGlobals());

describe('remux client', () => {
  it('marks original proxy and debrid addresses for subtitle byte reads', () => {
    vi.spyOn(URL, 'canParse').mockImplementation(() => {
      throw new Error('URL.canParse is unavailable');
    });
    for (const url of [
      'http://example.test/api/v1/proxy/token/movie.mkv?play=1',
      'http://example.test/api/v1/debrid/playback/token/file/movie.mkv?play=1',
    ]) {
      const source = new URL(remuxSourceUrl(url));
      expect(source.searchParams.get('play')).toBe('1');
      expect(source.searchParams.get('__aiostreams_remux')).toBe('source');
    }
    expect(remuxSourceUrl('http://other.test/movie.mkv')).toBe(
      'http://other.test/movie.mkv'
    );
    expect(remuxSourceUrl('/local/movie.mkv')).toBe('/local/movie.mkv');
    vi.restoreAllMocks();
  });

  it('resolves an enabled proxy session without touching unrelated URLs', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          remux: true,
          duration: 7200,
          startOffset: 0,
          playlistUrl:
            'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8',
        })
      )
    );
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    expect(
      await resolveRemux('http://example.test/file.mkv', signal)
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(
      await resolveRemux(
        'http://example.test/api/v1/proxy/token/file.mkv?play=1',
        signal,
        ['eng', 'rus']
      )
    ).toEqual({
      duration: 7200,
      startOffset: 0,
      playlistUrl: 'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8',
    });
    const address = fetch.mock.calls[0][0] as URL;
    expect(address.searchParams.get('play')).toBe('1');
    expect(address.searchParams.get('__aiostreams_remux')).toBe('resolve');
    expect(address.searchParams.get('__aiostreams_audio_languages')).toBe(
      'eng,rus'
    );
  });

  it('uses the returned keyframe offset and new playlist generation', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ startOffset: 10, generation: 1 }))
      );
    vi.stubGlobal('fetch', fetch);
    const result = await seekRemux(
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8',
      15,
      new AbortController().signal
    );
    expect(result).toEqual({
      playlistUrl: 'http://example.test/api/v1/proxy/remux/id/1/playlist.m3u8',
      startOffset: 10,
    });

    expect((fetch.mock.calls[0][0] as URL).href).toBe(
      'http://example.test/api/v1/proxy/remux/id/seek?t=15'
    );
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  });

  it('asks AIOStreams debrid playback URLs for remux metadata', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ remux: false })));
    vi.stubGlobal('fetch', fetch);
    await expect(
      resolveRemux(
        'http://example.test/api/v1/debrid/playback/token/file?play=1',
        new AbortController().signal
      )
    ).resolves.toBeNull();
    const address = fetch.mock.calls[0][0] as URL;
    expect(address.searchParams.get('play')).toBe('1');
    expect(address.searchParams.get('__aiostreams_remux')).toBe('resolve');
  });

  it('rejects failures and invalid seek responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 502 }))
    );
    await expect(
      seekRemux(
        'http://example.test/remux/id/0/playlist.m3u8',
        15,
        new AbortController().signal
      )
    ).rejects.toThrow('Remux seek failed (502)');
  });
});
