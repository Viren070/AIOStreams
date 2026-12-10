/* eslint-disable lingui/no-unlocalized-strings */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineFile } from './engine';

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  embedded: vi.fn(),
}));

vi.mock('@lingui/core/macro', () => ({ t: (value: string) => value }));
vi.mock('@/lib/hosts', () => ({ currentHost: () => ({}) }));
vi.mock('@/lib/hosts/shell/bridge', () => ({ appLog: vi.fn() }));
vi.mock('@/lib/subtitles/embedded', () => ({
  readsOwnSubtitles: () => true,
  embeddedSubtitles: mocks.embedded,
}));
vi.mock('@/lib/subtitles/files', () => ({ READABLE_SUBTITLE_TYPES: [] }));
vi.mock('@/lib/subtitles/style', () => ({
  subtitleHeight: () => 0,
  subtitleScale: () => 1,
}));
vi.mock('@/lib/subtitles/surface', () => ({ pictureBox: vi.fn() }));
vi.mock('@/lib/settings', () => ({
  settings: { video: { hdrOutput: { read: () => false } } },
  onSettingsChange: () => () => {},
}));
vi.mock('./controller', () => ({}));
vi.mock('./fullscreen', () => ({
  canFullscreen: () => false,
  isFullscreen: () => false,
  onFullscreenChange: () => () => {},
}));
vi.mock('./page-subtitles', () => ({ ownLines: () => ({}) }));
vi.mock('./player-choice', () => ({ canPlayWithWebGpu: () => true }));
vi.mock('./track-picks', () => ({ audioCodes: () => [] }));
vi.mock('./aiostreams-upscale.wgsl', () => ({ default: '' }));
vi.mock('./shaders', () => ({
  onShadersChange: () => () => {},
  readShaders: async () => [],
}));
vi.mock('./upscaling', () => ({
  onUpscalingChange: () => () => {},
  upscalingOn: () => false,
}));

import { webGpuEngine } from './webgpu';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('WebGPU remux source', () => {
  it.each([
    'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/605.1.15',
    'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 FxiOS/130.0 Mobile/15E148 Safari/605.1.15',
  ])(
    'hands remux sessions to the browser without opening the file: %s',
    async (userAgent) => {
      class Container {}
      vi.stubGlobal('HTMLDivElement', Container);
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      vi.stubGlobal('document', { pictureInPictureEnabled: false });
      vi.stubGlobal('navigator', {
        userAgent,
      });
      const remux = {
        playlistUrl:
          'http://example.test/api/v1/proxy/remux/id/0/playlist.m3u8',
        duration: 7200,
        startOffset: 30,
        requestedStart: 31,
      };
      const fetch = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ remux: true, ...remux }))
        );
      vi.stubGlobal('fetch', fetch);
      const emit = vi.fn();
      const engine = webGpuEngine({
        current: { parentElement: new Container() } as HTMLVideoElement,
      })(emit, {});
      try {
        engine.load({
          url: 'http://example.test/api/v1/proxy/token/movie.mkv',
          startMs: 31_000,
          item: {},
          source: {},
          prefs: {},
          subtitles: [],
          subtitleDelayMs: 0,
          volume: null,
        });
        await vi.waitFor(() =>
          expect(emit).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'unplayable', remux })
          )
        );
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(
          fetch.mock.calls[0][0].searchParams.get('__aiostreams_start')
        ).toBe('31');
        expect(mocks.open).not.toHaveBeenCalled();
        expect(mocks.embedded).not.toHaveBeenCalled();
      } finally {
        engine.close();
      }
    }
  );

  it('opens the original file for both video and embedded subtitles', async () => {
    class Container {}
    vi.stubGlobal('HTMLDivElement', Container);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('document', { pictureInPictureEnabled: false });
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('location', { href: 'http://example.test/' });
    vi.stubGlobal('__webpack_public_path__', '/');
    vi.stubGlobal(
      '__WEBGPU_PLAYER_MODULE__',
      'data:text/javascript,export const isEmbeddedPlayerSupported = () => true; export const createEmbeddedPlayer = () => globalThis.testGpuPlayer;'
    );
    mocks.open.mockResolvedValue({
      eligible: true,
      audio: [],
      audioOrdinal: null,
      width: null,
      height: null,
      durationMs: null,
      route: 'file',
    });
    vi.stubGlobal('testGpuPlayer', {
      open: mocks.open,
      destroy: vi.fn(),
      setPasses: vi.fn().mockResolvedValue({ inactivePasses: [] }),
      setHDROutput: vi.fn().mockResolvedValue(undefined),
      setPictureInPicture: vi.fn(),
    });
    mocks.embedded.mockReturnValue({
      subtitles: Promise.resolve([]),
      listed: () => Promise.resolve(),
      close: vi.fn(),
    });
    const file: EngineFile = {
      url: 'http://example.test/api/v1/proxy/token/movie.mkv?play=1',
      startMs: 0,
      item: {},
      source: {},
      prefs: {},
      subtitles: [],
      subtitleDelayMs: 0,
      volume: null,
    };
    const engine = webGpuEngine({
      current: { parentElement: new Container() } as HTMLVideoElement,
    })(vi.fn(), {});
    try {
      engine.load(file);
      const source = `${file.url}&__aiostreams_remux=source`;
      expect(mocks.embedded).toHaveBeenCalledWith(source, undefined, undefined);
      await vi.waitFor(() =>
        expect(mocks.open).toHaveBeenCalledWith(
          expect.objectContaining({ url: source })
        )
      );
    } finally {
      engine.close();
    }
  });
});
