import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  url: '',
  enabled: true,
  resolve: vi.fn(),
  onPlay: vi.fn(),
}));
vi.mock('@aiostreams/core', () => ({
  appConfig: {
    bootstrap: {
      baseUrl: 'http://example.test',
      get enableBuiltInRemux() {
        return mocks.enabled;
      },
    },
  },
  constants: {
    BUILTIN_PROXY_PATH_PREFIX: '/api/v1/proxy/',
    ErrorCode: {},
  },
  createLogger: () => ({ debug: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  decodeFileInfo: async () => ({ type: 'debrid' }),
  decodeFallbackKey: () => undefined,
  describeChainItem: () => 'fixture',
  runPlayChain: async (attempts: { resolve(): Promise<string> }[]) => ({
    url: await attempts[0].resolve(),
  }),
  resolvePlaybackTarget: async () => {
    mocks.resolve();
    return mocks.url;
  },
  maskSensitiveInfo: (url: string) => url,
  onPlay: mocks.onPlay,
}));
vi.mock('../../middlewares/ratelimit.js', () => ({
  loginRateLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

import router from './debrid.js';
import { remuxManager } from '../../utils/remuxer.js';

describe('debrid remux discovery', () => {
  let base: string;
  let close: () => Promise<void>;
  beforeAll(async () => {
    const app = express();
    app.use('/debrid', router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No address');
    base = `http://127.0.0.1:${address.port}/debrid/playback/auth/file/info/movie.mkv`;
    close = () => new Promise((resolve) => server.close(() => resolve()));
  });
  afterAll(async () => {
    await remuxManager.close();
    await close();
  });

  it('redirects discovery to the local proxy and still records playback', async () => {
    mocks.url = 'http://example.test/api/v1/proxy/token/movie.mkv?play=1';
    const response = await fetch(
      `${base}?__aiostreams_remux=resolve&__aiostreams_audio_languages=eng%2Crus&__aiostreams_start=42`,
      {
        redirect: 'manual',
      }
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      `${mocks.url}&__aiostreams_remux=resolve&__aiostreams_audio_languages=eng%2Crus&__aiostreams_start=42`
    );
    expect(mocks.onPlay).toHaveBeenCalledOnce();
  });

  it('skips debrid resolution for discovery when remux is disabled', async () => {
    mocks.enabled = false;
    mocks.resolve.mockClear();
    try {
      const response = await fetch(`${base}?__aiostreams_remux=resolve`);
      expect(await response.json()).toEqual({ remux: false });
      expect(mocks.resolve).not.toHaveBeenCalled();
    } finally {
      mocks.enabled = true;
    }
  });

  it('does not send a discovery request to external sources', async () => {
    mocks.url = 'http://outside.test/movie.mkv';
    const response = await fetch(`${base}?__aiostreams_remux=resolve`, {
      redirect: 'manual',
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ remux: false });
  });

  it('keeps ordinary playback redirects unchanged', async () => {
    mocks.url = 'http://outside.test/movie.mkv';
    const response = await fetch(base, { redirect: 'manual' });
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(mocks.url);
  });

  it('preserves original-file reads only when redirecting to the local proxy', async () => {
    mocks.url = 'http://example.test/api/v1/proxy/token/movie.mkv?play=1';
    const response = await fetch(`${base}?__aiostreams_remux=source`, {
      redirect: 'manual',
    });
    expect(response.headers.get('location')).toBe(
      `${mocks.url}&__aiostreams_remux=source`
    );
    mocks.url = 'http://outside.test/movie.mkv';
    const outside = await fetch(`${base}?__aiostreams_remux=source`, {
      redirect: 'manual',
    });
    expect(outside.headers.get('location')).toBe(mocks.url);
  });
});
