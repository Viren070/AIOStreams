/* eslint-disable lingui/no-unlocalized-strings */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineFile } from './engine';

const log = vi.hoisted(() => vi.fn());
const embedded = vi.hoisted(() => vi.fn());
vi.mock('@lingui/core/macro', () => ({ t: (value: string) => value }));
vi.mock('@/lib/hosts', () => ({ currentHost: () => ({}) }));
vi.mock('@/lib/hosts/shell/bridge', () => ({ appLog: log }));
vi.mock('@/lib/subtitles/embedded', () => ({
  readsOwnSubtitles: (source: { Container?: string }) =>
    source.Container === 'mkv',
  embeddedSubtitles: embedded,
}));
vi.mock('@/lib/subtitles/files', () => ({ READABLE_SUBTITLE_TYPES: [] }));
vi.mock('@/lib/subtitles/style', () => ({
  subtitleHeight: () => 0,
  subtitleLine: () => 0,
  subtitleScale: () => 1,
}));
vi.mock('@/lib/subtitles/surface', () => ({ videoSurface: () => ({}) }));
vi.mock('./controller', () => ({
  ownTrackLabel: (title: string, language: string) => title || language,
}));
vi.mock('./track-picks', () => ({ audioCodes: () => [] }));
vi.mock('./fullscreen', () => ({
  canFullscreen: () => false,
  isFullscreen: () => false,
  onFullscreenChange: () => () => {},
}));
vi.mock('./page-subtitles', () => ({
  ownLines: () => ({}),
  ownTrackLost: vi.fn(),
  ownSubtitleTrack: (track: { number: number }) => ({
    id: `mkv:${track.number}`,
    type: 'subtitle',
    label: 'Embedded',
  }),
  drawSubtitle: (id: string | null, from: { own: { number: number }[] }) => ({
    own: from.own.find((track) => `mkv:${track.number}` === id),
    drawn: false,
    layer: null,
  }),
}));

import { videoEngine } from './video';

beforeEach(() => {
  embedded.mockReturnValue({
    subtitles: Promise.resolve([]),
    listed: () => Promise.resolve(),
    setPlaying: vi.fn(),
    setPosition: vi.fn(),
    close: vi.fn(),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  log.mockClear();
  embedded.mockReset();
});

describe('Safari remux playback', () => {
  const safari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
  const file: EngineFile = {
    url: 'http://example.test/api/v1/proxy/token/movie.mkv',
    startMs: 0,
    item: {},
    source: {},
    prefs: {},
    subtitles: [],
    subtitleDelayMs: 0,
    volume: null,
  };

  function player() {
    const el = Object.assign(new EventTarget(), {
      src: '',
      autoplay: false,
      playbackRate: 1,
      defaultPlaybackRate: 1,
      currentTime: 0,
      duration: Infinity,
      seekable: { length: 1, start: () => 0, end: () => 8 },
      buffered: { length: 0 },
      canPlayType: () => 'probably',
      load: vi.fn(),
      pause: vi.fn(),
      append: vi.fn(),
      removeAttribute: vi.fn(),
      play: vi.fn().mockResolvedValue(undefined),
    });
    const emit = vi.fn();
    const engine = videoEngine({
      current: el as unknown as HTMLVideoElement,
    })(emit, {});
    return { el, emit, engine };
  }

  it('does not request remux metadata for Chrome on iPhone', () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1',
    });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { el, engine } = player();
    engine.load(file);
    expect(el.src).toBe(file.url);
    expect(fetch).not.toHaveBeenCalled();
    engine.close();
  });

  it.each([true, false])(
    'defers embedded subtitle reads until remux lookup completes (remux: %s)',
    async (remuxed) => {
      vi.stubGlobal('navigator', { userAgent: safari });
      vi.stubGlobal('document', { pictureInPictureEnabled: false });
      let finish!: (response: Response) => void;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockReturnValue(
          new Promise<Response>((resolve) => {
            finish = resolve;
          })
        )
      );
      const { el, engine } = player();
      engine.load({ ...file, source: { Container: 'mkv' } });
      expect(embedded).not.toHaveBeenCalled();
      const playlistUrl =
        'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
      finish(
        new Response(
          JSON.stringify(
            remuxed
              ? { remux: true, duration: 60, startOffset: 0, playlistUrl }
              : { remux: false }
          )
        )
      );
      await vi.waitFor(() =>
        expect(el.src).toBe(
          remuxed ? playlistUrl : `${file.url}?__aiostreams_remux=source`
        )
      );
      expect(embedded).toHaveBeenCalledOnce();
      engine.close();
    }
  );

  it('uses the original proxy URL when metadata resolution fails', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const { el, emit, engine } = player();
    engine.load(file);
    await vi.waitFor(() =>
      expect(el.src).toBe(`${file.url}?__aiostreams_remux=source`)
    );
    expect(log).toHaveBeenCalledWith(
      'warn',
      expect.stringContaining('remux lookup failed')
    );
    expect(emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'failed' })
    );
  });

  it('uses the original URL when the proxy returns malformed metadata', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));
    const { el, emit, engine } = player();
    engine.load(file);
    await vi.waitFor(() =>
      expect(el.src).toBe(`${file.url}?__aiostreams_remux=source`)
    );
    expect(log).toHaveBeenCalledWith(
      'warn',
      expect.stringContaining('Invalid remux response')
    );
    expect(emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'failed' })
    );
  });

  it('does not retry remux when discovery reports a fallback', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{"remux":false}'))
    );
    const { el, engine } = player();
    engine.load(file);
    await vi.waitFor(() =>
      expect(el.src).toBe(`${file.url}?__aiostreams_remux=source`)
    );
  });

  it.each([
    safari,
    'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/605.1.15',
  ])(
    'assigns the resolved HLS URL without rejecting it as an incompatible file: %s',
    async (userAgent) => {
      vi.stubGlobal('navigator', { userAgent });
      vi.stubGlobal('document', { pictureInPictureEnabled: false });
      const playlistUrl =
        'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              remux: true,
              duration: 60,
              startOffset: 0,
              playlistUrl,
            })
          )
        )
      );
      const { el, emit, engine } = player();
      engine.load(file);
      await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
      expect(emit).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'failed' })
      );
    }
  );

  it('uses a WebGPU handoff without creating a second remux session', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    const { el, engine } = player();
    engine.load({
      ...file,
      startMs: 31_500,
      remux: {
        playlistUrl,
        duration: 60,
        startOffset: 30,
        requestedStart: 31.5,
      },
    });
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(el.currentTime).toBe(1.5);
    expect(fetch).not.toHaveBeenCalled();
    engine.close();
  });

  it('lists remux audio tracks and switches tracks by restarting at the current position', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ startOffset: 0, generation: 1 }))
      );
    vi.stubGlobal('fetch', fetch);
    const { el, emit, engine } = player();
    engine.load({
      ...file,
      remux: {
        playlistUrl:
          'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8',
        duration: 60,
        startOffset: 0,
        audioIndex: 1,
        audioTracks: [
          { index: 1, language: 'eng', title: 'English', codec: 'aac' },
          { index: 2, language: 'rus', title: 'Russian', codec: 'dts' },
        ],
      },
    });
    await vi.waitFor(() =>
      expect(emit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'tracks',
          tracks: expect.arrayContaining([
            expect.objectContaining({ id: '1', lang: 'eng' }),
            expect.objectContaining({ id: '2', lang: 'rus' }),
          ]),
        })
      )
    );
    engine.setAudio('2');
    await vi.waitFor(() => expect(el.src).toContain('/1/playlist.m3u8'));
    const url = fetch.mock.calls[0][0] as URL;
    expect(url.searchParams.get('audio')).toBe('2');
    expect(url.searchParams.get('t')).toBe('0');
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST' });
    engine.close();
  });

  it('keeps the latest audio selection while a switch is in progress', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    let finish!: (response: Response) => void;
    const fetch = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => (finish = resolve))
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ startOffset: 0, generation: 2 }))
      );
    vi.stubGlobal('fetch', fetch);
    const { el, engine } = player();
    engine.load({
      ...file,
      remux: {
        playlistUrl:
          'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8',
        duration: 60,
        startOffset: 0,
        audioIndex: 1,
        audioTracks: [
          { index: 1, language: 'eng', title: null, codec: 'aac' },
          { index: 2, language: 'rus', title: null, codec: 'aac' },
        ],
      },
    });
    await vi.waitFor(() => expect(el.src).toContain('/0/playlist.m3u8'));
    engine.setAudio('2');
    engine.setAudio('1');
    finish(new Response(JSON.stringify({ startOffset: 0, generation: 1 })));
    await vi.waitFor(() => expect(el.src).toContain('/2/playlist.m3u8'));
    expect((fetch.mock.calls[0][0] as URL).searchParams.get('audio')).toBe('2');
    expect((fetch.mock.calls[1][0] as URL).searchParams.get('audio')).toBe('1');
    engine.close();
  });

  it('reports the full duration and restarts outside the buffered window', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            remux: true,
            duration: 60,
            startOffset: 0,
            playlistUrl,
          })
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ startOffset: 28, generation: 1 }))
      );
    vi.stubGlobal('fetch', fetch);
    const { el, emit, engine } = player();
    engine.load({
      ...file,
      url: 'http://example.test/api/v1/debrid/playback/auth/file/info/movie.mkv',
    });
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    emit.mockClear();
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'state', state: { durationMs: 60_000 } })
    );
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'position', seekable: null })
    );
    engine.seek(30_000);
    await vi.waitFor(() =>
      expect(el.src).toBe(
        'http://example.test/api/v1/proxy/remux/id/1/playlist.m3u8'
      )
    );
    expect((fetch.mock.calls[1][0] as URL).searchParams.get('t')).toBe('30');
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(el.currentTime).toBe(2);
    el.dispatchEvent(new Event('timeupdate'));
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'position', positionMs: 30_000 })
    );
  });

  it.each([15, 20, 25])(
    'seeks natively to buffered second %i even outside the seekable window',
    async (target) => {
      vi.stubGlobal('navigator', { userAgent: safari });
      vi.stubGlobal('document', { pictureInPictureEnabled: false });
      const playlistUrl =
        'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
      const fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            remux: true,
            duration: 60,
            startOffset: 0,
            playlistUrl,
          })
        )
      );
      vi.stubGlobal('fetch', fetch);
      const { el, engine } = player();
      Object.assign(el, {
        buffered: { length: 1, start: () => 15, end: () => 25 },
      });
      engine.load(file);
      await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
      el.dispatchEvent(new Event('loadedmetadata'));
      engine.seek(target * 1000);
      expect(el.currentTime).toBe(target);
      expect(fetch).toHaveBeenCalledOnce();
      expect(el.load).not.toHaveBeenCalled();
      engine.close();
    }
  );

  it('maps buffered seeks to the local timeline after a restart', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            remux: true,
            duration: 60,
            startOffset: 0,
            playlistUrl,
          })
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ startOffset: 28, generation: 1 }))
      );
    vi.stubGlobal('fetch', fetch);
    const { el, engine } = player();
    engine.load(file);
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    el.dispatchEvent(new Event('loadedmetadata'));
    engine.seek(30_000);
    await vi.waitFor(() => expect(el.src).toContain('/1/playlist.m3u8'));
    Object.assign(el, {
      buffered: { length: 1, start: () => 2, end: () => 8 },
    });
    el.dispatchEvent(new Event('loadedmetadata'));
    el.dispatchEvent(new Event('seeked'));
    engine.seek(33_000);
    expect(el.currentTime).toBe(5);
    expect(fetch).toHaveBeenCalledTimes(2);
    engine.close();
  });

  it('keeps the previous frame and paused state until the restarted stream is ready', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    const remove = vi.fn();
    const drawImage = vi.fn();
    const canvas = {
      style: {},
      getContext: () => ({ drawImage }),
      remove,
    };
    vi.stubGlobal('document', {
      pictureInPictureEnabled: false,
      createElement: () => canvas,
    });
    vi.stubGlobal('getComputedStyle', () => ({ objectFit: 'contain' }));
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            remux: true,
            duration: 60,
            startOffset: 0,
            playlistUrl,
          })
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ startOffset: 28, generation: 1 }))
      );
    vi.stubGlobal('fetch', fetch);
    const { el, emit, engine } = player();
    Object.assign(el, {
      parentElement: {},
      videoWidth: 1920,
      videoHeight: 1080,
      seeking: false,
      after: vi.fn(),
    });
    engine.load({ ...file, paused: true });
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    el.dispatchEvent(new Event('loadedmetadata'));
    engine.seek(30_000);
    expect(drawImage).toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'state',
        state: { waiting: true, remuxSeeking: true },
      })
    );
    await vi.waitFor(() => expect(el.src).toContain('/1/playlist.m3u8'));
    expect(el.play).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    el.dispatchEvent(new Event('loadedmetadata'));
    el.dispatchEvent(new Event('loadeddata'));
    expect(remove).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'state', state: { waiting: false } })
    );
    engine.close();
  });

  it('removes the saved frame when a seek fails or playback closes', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    const remove = vi.fn();
    vi.stubGlobal('document', {
      pictureInPictureEnabled: false,
      createElement: () => ({
        style: {},
        getContext: () => ({ drawImage: vi.fn() }),
        remove,
      }),
    });
    vi.stubGlobal('getComputedStyle', () => ({ objectFit: 'contain' }));
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              remux: true,
              duration: 60,
              startOffset: 0,
              playlistUrl,
            })
          )
        )
        .mockRejectedValueOnce(new Error('seek failed'))
    );
    const { el, emit, engine } = player();
    Object.assign(el, {
      parentElement: {},
      videoWidth: 1920,
      videoHeight: 1080,
      after: vi.fn(),
    });
    engine.load(file);
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    engine.seek(30_000);
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'failed' })
    );
    engine.close();
  });

  it('coalesces repeated seeks and loads only the latest generation', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    let finishFirst!: (response: Response) => void;
    const firstSeek = new Promise<Response>((resolve) => {
      finishFirst = resolve;
    });
    let finishSecond!: (response: Response) => void;
    const secondSeek = new Promise<Response>((resolve) => {
      finishSecond = resolve;
    });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            remux: true,
            duration: 60,
            startOffset: 0,
            playlistUrl,
          })
        )
      )
      .mockReturnValueOnce(firstSeek)
      .mockReturnValueOnce(secondSeek);
    vi.stubGlobal('fetch', fetch);
    const { el, emit, engine } = player();
    engine.load(file);
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    engine.seek(30_000);
    engine.seek(40_000);
    finishFirst(
      new Response(JSON.stringify({ startOffset: 28, generation: 1 }))
    );
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    emit.mockClear();
    el.currentTime = 4;
    el.dispatchEvent(new Event('timeupdate'));
    expect(emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'position' })
    );
    finishSecond(
      new Response(JSON.stringify({ startOffset: 38, generation: 2 }))
    );
    await vi.waitFor(() => expect(el.src).toContain('/2/playlist.m3u8'));
    expect(el.load).toHaveBeenCalledOnce();
    expect((fetch.mock.calls[2][0] as URL).searchParams.get('t')).toBe('40');
    engine.close();
  });

  it('respects a pause made during discovery and preserves rate and track selection across reloads', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    let finishLookup!: (response: Response) => void;
    const lookup = new Promise<Response>((resolve) => {
      finishLookup = resolve;
    });
    const fetch = vi
      .fn()
      .mockReturnValueOnce(lookup)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ startOffset: 28, generation: 1 }))
      );
    vi.stubGlobal('fetch', fetch);
    const { el, emit, engine } = player();
    Object.assign(el, { defaultPlaybackRate: 1, playbackRate: 1 });
    el.load.mockImplementation(() => {
      el.playbackRate = el.defaultPlaybackRate;
    });
    engine.load(file);
    engine.setPaused(true);
    expect(el.autoplay).toBe(false);
    finishLookup(
      new Response(
        JSON.stringify({
          remux: true,
          duration: 60,
          startOffset: 0,
          playlistUrl,
        })
      )
    );
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    expect(el.autoplay).toBe(false);
    el.dispatchEvent(new Event('loadedmetadata'));
    engine.setRate?.(1.5);
    engine.seek(30_000);
    await vi.waitFor(() => expect(el.src).toContain('/1/playlist.m3u8'));
    expect(el.playbackRate).toBe(1.5);
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(
      emit.mock.calls.filter(([event]) => event.type === 'loaded')
    ).toHaveLength(1);
    el.dispatchEvent(new Event('loadeddata'));
    engine.close();
  });

  it('tries the latest queued seek after an earlier request fails', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    let failFirst!: (error: Error) => void;
    const first = new Promise<Response>((_, reject) => {
      failFirst = reject;
    });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            remux: true,
            duration: 60,
            startOffset: 0,
            playlistUrl,
          })
        )
      )
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ startOffset: 38, generation: 2 }))
      );
    vi.stubGlobal('fetch', fetch);
    const { el, emit, engine } = player();
    engine.load(file);
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    engine.seek(30_000);
    engine.seek(40_000);
    failFirst(new Error('network'));
    await vi.waitFor(() => expect(el.src).toContain('/2/playlist.m3u8'));
    expect((fetch.mock.calls[2][0] as URL).searchParams.get('t')).toBe('40');
    expect(emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'failed' })
    );
    engine.close();
  });

  it('bounds a remux seek even when its request never completes', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            remux: true,
            duration: 60,
            startOffset: 0,
            playlistUrl,
          })
        )
      )
      .mockReturnValueOnce(new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetch);
    const { el, emit, engine } = player();
    engine.load(file);
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    vi.useFakeTimers();
    engine.seek(30_000);
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'state',
        state: { waiting: true, remuxSeeking: true },
      })
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'failed' })
    );
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'state', state: { remuxSeeking: false } })
    );
    engine.close();
  });

  it('also bounds a seek whose replacement playlist never becomes playable', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              remux: true,
              duration: 60,
              startOffset: 0,
              playlistUrl,
            })
          )
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ startOffset: 28, generation: 1 }))
        )
    );
    const { el, emit, engine } = player();
    engine.load(file);
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    vi.useFakeTimers();
    engine.seek(30_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(el.src).toContain('/1/playlist.m3u8');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'failed' })
    );
    engine.close();
  });

  it('keeps embedded and external subtitles on the original timeline after a restart', async () => {
    vi.stubGlobal('navigator', { userAgent: safari });
    const cue = { startTime: 30, endTime: 32, line: 'auto' };
    const track = Object.assign(new EventTarget(), {
      src: '',
      track: { cues: [cue], mode: 'disabled' },
      readyState: 0,
      remove: vi.fn(),
    });
    vi.stubGlobal('document', {
      pictureInPictureEnabled: false,
      createElement: () => track,
    });
    vi.stubGlobal('HTMLTrackElement', { LOADED: 2 });
    vi.stubGlobal(
      'VTTCue',
      class {
        line = 'auto';
        snapToLines = true;
        lineAlign = '';
        constructor(
          public startTime: number,
          public endTime: number,
          public text: string
        ) {}
      }
    );
    const read = vi.fn().mockReturnValue(() => {});
    embedded.mockReturnValue({
      subtitles: Promise.resolve([{ number: 2, kind: 'text' }]),
      listed: () => Promise.resolve(),
      read,
      setPlaying: vi.fn(),
      setPosition: vi.fn(),
      close: vi.fn(),
    });
    const playlistUrl =
      'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              remux: true,
              duration: 60,
              startOffset: 0,
              playlistUrl,
            })
          )
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ startOffset: 28, generation: 1 }))
        )
    );
    const { el, emit, engine } = player();
    const ownCues: { startTime: number; endTime: number }[] = [];
    Object.assign(el, {
      addTextTrack: () => ({
        mode: 'disabled',
        cues: ownCues,
        addCue: (cue: { startTime: number; endTime: number }) =>
          ownCues.push(cue),
        removeCue: (cue: { startTime: number; endTime: number }) =>
          ownCues.splice(ownCues.indexOf(cue), 1),
      }),
    });
    engine.load({
      ...file,
      source: { Container: 'mkv' },
      subtitles: [
        {
          id: 'server:1',
          label: 'External',
          url: 'http://example.test/subtitle.vtt',
          stream: {},
        },
      ],
    });
    await vi.waitFor(() =>
      expect(embedded).toHaveBeenCalledWith(
        `${file.url}?__aiostreams_remux=source`,
        undefined,
        undefined
      )
    );
    await vi.waitFor(() =>
      expect(emit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'tracks',
          tracks: expect.arrayContaining([
            expect.objectContaining({ id: 'mkv:2' }),
          ]),
        })
      )
    );
    await vi.waitFor(() => expect(el.src).toBe(playlistUrl));
    el.dispatchEvent(new Event('loadedmetadata'));
    engine.setSubtitle('mkv:2');
    expect(read).toHaveBeenCalledWith(2, expect.anything());
    const deliver = read.mock.calls[0][1].events;
    deliver([{ startMs: 30_000, endMs: 32_000, text: 'First' }]);
    expect(ownCues[0].startTime).toBe(30);
    engine.seek(30_000);
    await vi.waitFor(() => expect(el.src).toContain('/1/playlist.m3u8'));
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(ownCues[0].startTime).toBe(2);
    deliver([{ startMs: 32_000, endMs: 34_000, text: 'Second' }]);
    expect(ownCues.map((cue) => cue.startTime)).toEqual([2, 4]);
    expect(cue.startTime).toBe(2);
    expect(cue.endTime).toBe(4);
    engine.setSubtitle('server:1');
    expect(track.track.mode).toBe('showing');
    expect(track.src).toBe('http://example.test/subtitle.vtt');
    engine.close();
  });
});
