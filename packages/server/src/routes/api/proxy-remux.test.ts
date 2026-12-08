import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: { generation: 0 },
  dir: '',
  served: vi.fn(),
  playlist: vi.fn(
    async () =>
      '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4,\nseg_000000.m4s\n'
  ),
}));

vi.mock('@aiostreams/core', async () => {
  const { z } = await import('zod');
  return {
    appConfig: { bootstrap: { enableBuiltInRemux: true } },
    constants: {},
    createLogger: () => ({ warn: vi.fn(), error: vi.fn() }),
    ProxyDataSchema: z.object({}),
  };
});

vi.mock('../../middlewares/auth.js', () => ({ requireAdmin: vi.fn() }));
vi.mock('../../utils/remuxer.js', () => ({
  RemuxPlaylistNotReadyError: class RemuxPlaylistNotReadyError extends Error {},
  isRemuxFileName: (name: string) =>
    /^(playlist\.m3u8|init\.mp4|seg_\d{6}\.m4s)$/.test(name),
  remuxManager: {
    get: () => mocks.session,
    playlist: mocks.playlist,
    file: async (_session: unknown, name: string) => path.join(mocks.dir, name),
    served: mocks.served,
  },
}));

import router from './proxy.js';
import { RemuxPlaylistNotReadyError } from '../../utils/remuxer.js';

describe('remux HTTP output', () => {
  let url: string;
  let close: () => Promise<void>;
  beforeAll(async () => {
    mocks.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-route-test-'));
    await writeFile(path.join(mocks.dir, 'init.mp4'), 'init');
    await writeFile(path.join(mocks.dir, 'seg_000000.m4s'), 'segment');
    const app = express();
    app.use('/api/v1/proxy', router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No address');
    url = `http://127.0.0.1:${address.port}/api/v1/proxy/remux/id/0`;
    close = () => new Promise((resolve) => server.close(() => resolve()));
  });
  afterAll(async () => {
    await close();
    await rm(mocks.dir, { recursive: true, force: true });
  });

  it('serves HLS headers, manifest, and media without treating HEAD as playback', async () => {
    const { stdout } = await promisify(execFile)('curl', [
      '-sSI',
      `${url}/playlist.m3u8`,
    ]);
    expect(stdout).toMatch(/HTTP\/1\.1 200/);
    expect(stdout).toMatch(/content-type: application\/vnd\.apple\.mpegurl/i);
    const playlist = await fetch(`${url}/playlist.m3u8`);
    expect(await playlist.text()).toContain('#EXT-X-MAP:URI="init.mp4"');
    expect(await (await fetch(`${url}/init.mp4`)).text()).toBe('init');
    mocks.served.mockClear();
    const segmentHead = await fetch(`${url}/seg_000000.m4s`, {
      method: 'HEAD',
    });
    expect(segmentHead.headers.get('content-type')).toBe('video/iso.segment');
    expect(mocks.served).not.toHaveBeenCalled();
    const segment = await fetch(`${url}/seg_000000.m4s`);
    expect(await segment.text()).toBe('segment');
    expect(mocks.served).toHaveBeenCalledOnce();
  });

  it('returns a retryable response when the live window is not ready', async () => {
    mocks.playlist.mockRejectedValueOnce(new RemuxPlaylistNotReadyError());
    const response = await fetch(`${url}/playlist.m3u8`);
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('1');
  });

  it('does not consume a segment for partial range probes', async () => {
    mocks.served.mockClear();
    for (const range of ['bytes=0-1', 'bytes=-2']) {
      const response = await fetch(`${url}/seg_000000.m4s`, {
        headers: { Range: range, Origin: 'https://player.example' },
      });
      expect(response.status).toBe(206);
      expect(response.headers.get('accept-ranges')).toBe('bytes');
      expect(response.headers.get('content-length')).toBe('2');
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
      expect((await response.arrayBuffer()).byteLength).toBe(2);
    }
    expect(mocks.served.mock.calls.map((call) => call[3])).toEqual([
      { start: 0, end: 1, size: 7 },
      { start: 5, end: 6, size: 7 },
    ]);

    mocks.served.mockClear();
    const complete = await fetch(`${url}/seg_000000.m4s`, {
      headers: { Range: 'bytes=0-' },
    });
    expect(complete.status).toBe(206);
    expect(await complete.text()).toBe('segment');
    expect(mocks.served).toHaveBeenCalledOnce();
  });
});
