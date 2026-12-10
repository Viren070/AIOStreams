import { execFile } from 'node:child_process';
import {
  appendFile,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const fixture = vi.hoisted(() => ({
  base: '',
  port: 0,
  limit: 350,
  enabled: true,
  userEnabled: true,
  only: false,
  direct: false,
  headers: false,
  owned: false,
  longSource: false,
  kills: [] as (() => void)[],
  warn: vi.fn(),
  retryRequests: 0,
  ownedResolves: 0,
  expireFirst: false,
  sourceHeaders: {} as Record<string, string | string[] | undefined>,
}));

vi.mock('node:os', async (importOriginal) => {
  const os = await importOriginal<typeof import('node:os')>();
  return {
    ...os,
    default: { ...os, freemem: () => 1024 * 1024 * 1024 },
  };
});

vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...fs,
    readFile: async (file: string, encoding?: BufferEncoding) => {
      if (file === '/proc/meminfo') return 'MemAvailable: 1048576 kB\n';
      return encoding ? fs.readFile(file, encoding) : fs.readFile(file);
    },
  };
});

vi.mock('@aiostreams/core', async () => {
  const { z } = await import('zod');
  return {
    appConfig: {
      bootstrap: {
        get enableBuiltInRemux() {
          return fixture.enabled;
        },
        get remuxMaxBufferMb() {
          return fixture.limit;
        },
        get baseUrl() {
          return fixture.base;
        },
        get port() {
          return fixture.port;
        },
      },
      mediaInfo: { ffprobePath: 'ffprobe' },
      logging: { logSensitiveInfo: false },
    },
    constants: {
      BUILTIN_PROXY_PATH_PREFIX: '/api/v1/proxy/',
      PLAY_PATH_MARKER: 'via',
      ErrorCode: { INTERNAL_SERVER_ERROR: 'internal', BAD_REQUEST: 'bad' },
    },
    APIError: class APIError extends Error {
      status: number;
      constructor(_code: string, status: number, message: string) {
        super(message);
        this.status = status;
      }
    },
    createLogger: () => ({
      warn: fixture.warn,
      error: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
    }),
    ProxyDataSchema: z.object({
      url: z.string(),
      remuxForSafari: z.boolean().optional(),
      remuxOnly: z.boolean().optional(),
      directForSafari: z.boolean().optional(),
      requestHeaders: z.record(z.string(), z.string()).optional(),
      filename: z.string().optional(),
    }),
    decodeProxyToken: () => ({
      rawAuth: JSON.stringify({ username: 'fixture', password: 'fixture' }),
      rawData: JSON.stringify({
        url: fixture.owned
          ? `${fixture.base}/api/v1/debrid/playback/auth/file/info/movie.mkv`
          : `${fixture.base}/fixture/${fixture.longSource ? 'long' : 'source'}.mkv`,
        remuxForSafari: fixture.userEnabled,
        remuxOnly: fixture.only,
        directForSafari: fixture.direct,
        requestHeaders: fixture.headers
          ? { authorization: 'fixture' }
          : undefined,
      }),
      encrypted: false,
    }),
    validateCredentials: () => true,
    hasPermission: () => true,
    Permission: { Proxy: 'proxy' },
    streamRegistry: {
      open: () => ({
        ok: true,
        handle: {
          onKill: (kill: () => void) => fixture.kills.push(kill),
          setInfo: () => {},
          addBytes: () => {},
          close: () => {},
        },
      }),
    },
    proxyTargetKey: (url: string) => url,
    makeUrlLogSafe: (url: string) => url,
    rewriteRequestUrl: (url: URL) => url,
    resolveDispatcher: () => ({}),
    resolveHeaderOverride: () => undefined,
    takeBasicAuthFromUrl: () => undefined,
    getRedirectHop: (
      status: number,
      location: string,
      from: string,
      method: string
    ) =>
      status === 307
        ? {
            location: new URL(location, from).href,
            method,
            methodChanged: false,
          }
        : undefined,
    getTimeTakenSincePoint: () => 0,
    PLAYBACK_PATH_PREFIX: '/api/v1/debrid/playback/',
    withPlayPath: (value: string, playPath: string) => {
      const url = new URL(value);
      url.searchParams.set('via', playPath);
      return url.toString();
    },
    REQUEST_BODY_HEADERS: [],
    MAX_REDIRECTS: 5,
    decodeFileInfo: async () => ({ type: 'debrid' }),
    decodeFallbackKey: () => undefined,
    describeChainItem: () => 'fixture',
    runPlayChain: async (attempts: { resolve(): Promise<string> }[]) => ({
      url: await attempts[0].resolve(),
    }),
    resolvePlaybackTarget: async () => {
      if (!fixture.owned) return `${fixture.base}/api/v1/proxy/token/movie.mkv`;
      fixture.ownedResolves++;
      return fixture.expireFirst && fixture.ownedResolves === 1
        ? `${fixture.base}/fixture/once.mkv`
        : `${fixture.base}/fixture/${fixture.longSource ? 'long' : 'source'}.mkv`;
    },
    maskSensitiveInfo: (url: string) => url,
    onPlay: () => {},
  };
});
vi.mock('../../middlewares/auth.js', () => ({ requireAdmin: vi.fn() }));
vi.mock('../../middlewares/ratelimit.js', () => ({
  loginRateLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

import { remuxManager } from '../../utils/remuxer.js';
import router from './proxy.js';
import debridRouter from './debrid.js';

const exec = promisify(execFile);

// FFmpeg is optional on hosts that do not enable remuxing.
describe.skipIf(!process.env.AIOSTREAMS_TEST_FFMPEG)(
  'remux HTTP output with FFmpeg',
  () => {
    let dir: string;
    let base: string;
    let close: () => Promise<void>;
    let session: ReturnType<typeof remuxManager.create>;

    beforeAll(async () => {
      dir = await mkdtemp(path.join(os.tmpdir(), 'remux-http-ffmpeg-'));
      await writeFile(
        path.join(dir, 'subtitle.srt'),
        '1\n00:00:00,250 --> 00:00:01,750\nFixture subtitle\n'
      );
      await exec('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=size=64x64:rate=10',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440',
        '-i',
        path.join(dir, 'subtitle.srt'),
        '-t',
        '2',
        '-c:v',
        'libx264',
        '-g',
        '10',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'pcm_s16le',
        '-c:s',
        'srt',
        path.join(dir, 'source.mkv'),
      ]);
      await exec('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=size=64x64:rate=10',
        '-t',
        '30',
        '-c:v',
        'libx264',
        '-g',
        '10',
        '-pix_fmt',
        'yuv420p',
        path.join(dir, 'long.mkv'),
      ]);
      await exec('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=size=64x64:rate=5',
        '-t',
        '60',
        '-c:v',
        'libx264',
        '-g',
        '5',
        '-pix_fmt',
        'yuv420p',
        path.join(dir, 'ahead.mkv'),
      ]);
      await exec('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=64x64:rate=10:duration=4',
        '-itsoffset',
        '0.4',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=3.6',
        '-c:v',
        'libx264',
        '-g',
        '10',
        '-c:a',
        'pcm_s16le',
        path.join(dir, 'delayed.mkv'),
      ]);
      await exec('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=size=64x64:rate=10:duration=4',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=4',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=600:duration=4',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=800:duration=4',
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-map',
        '2:a',
        '-map',
        '3:a',
        '-c:v',
        'libx264',
        '-g',
        '10',
        '-c:a:0',
        'pcm_s16le',
        '-metadata:s:a:0',
        'language=eng',
        '-disposition:a:0',
        'default',
        '-c:a:1',
        'aac',
        '-metadata:s:a:1',
        'language=eng',
        '-metadata:s:a:1',
        'title=Director Commentary',
        '-c:a:2',
        'ac3',
        '-metadata:s:a:2',
        'language=eng',
        path.join(dir, 'tracks.mkv'),
      ]);
      for (const delay of [0, 0.4]) {
        await exec('ffmpeg', [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=black:s=128x72:r=10:d=8,drawbox=color=white:t=fill:enable=between(t\\,5\\,5.5)',
          '-itsoffset',
          String(delay),
          '-f',
          'lavfi',
          '-i',
          'aevalsrc=if(between(t\\,5\\,5.5)\\,0.7*sin(2*PI*440*t)\\,0):s=48000:d=8',
          '-c:v',
          'libx264',
          '-g',
          '20',
          '-keyint_min',
          '20',
          '-sc_threshold',
          '0',
          '-c:a',
          'pcm_s16le',
          path.join(dir, `sync-${delay}.mkv`),
        ]);
      }
      const app = express();
      let onceRead = false;
      app.get('/fixture/opaque', (_req, res) =>
        res.sendFile(path.join(dir, 'source.mkv'))
      );
      app.get('/fixture/once.mkv', (_req, res) => {
        if (onceRead) res.sendStatus(403);
        else res.sendFile(path.join(dir, 'source.mkv'));
        onceRead = true;
      });
      app.get('/fixture/retry.mkv', (_req, res) => {
        fixture.retryRequests++;
        if (fixture.retryRequests === 1) {
          res.sendStatus(500);
          return;
        }
        res.sendFile(path.join(dir, 'source.mkv'));
      });
      app.use('/fixture', (req, _res, next) => {
        fixture.sourceHeaders = { ...req.headers };
        next();
      });
      app.use('/fixture', express.static(dir));
      app.use('/api/v1/debrid', debridRouter);
      app.use('/api/v1/proxy', router);
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const address = server.address();
      if (!address || typeof address === 'string')
        throw new Error('No address');
      base = `http://127.0.0.1:${address.port}`;
      fixture.base = base;
      fixture.port = address.port;
      close = () => new Promise((resolve) => server.close(() => resolve()));
      session = remuxManager.create('fixture', 'fixture', undefined, {});
      const source = `${base}/fixture/source.mkv`;
      const probe = await remuxManager.probe(source, session.id);
      expect(remuxManager.shouldRemux(probe)).toBe(true);
      await remuxManager.start(session, source, probe);
    }, 20_000);

    afterAll(async () => {
      await remuxManager.close();
      if (close) await close();
      if (dir) await rm(dir, { recursive: true, force: true });
    });

    it('probes and remuxes a local file without HTTP-only options', async () => {
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      const source = path.join(dir, 'source.mkv');
      try {
        const probe = await remuxManager.probe(source, playing.id);
        expect(remuxManager.shouldRemux(probe)).toBe(true);
        await remuxManager.start(playing, source, probe);
        const segment = await remuxManager.file(playing, 'seg_000000.m4s');
        expect((await readFile(segment)).includes(Buffer.from('moof'))).toBe(
          true
        );
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('probes and remuxes an extensionless Matroska HTTP source', async () => {
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      const source = `${base}/fixture/opaque`;
      try {
        const probe = await remuxManager.probe(source, playing.id);
        expect(probe.format?.format_name).toContain('matroska');
        expect(
          probe.streams?.some(
            (stream) =>
              stream.codec_type === 'video' && stream.codec_name === 'h264'
          )
        ).toBe(true);
        await remuxManager.start(playing, source, probe);
        const segment = await remuxManager.file(playing, 'seg_000000.m4s');
        expect((await readFile(segment)).includes(Buffer.from('moof'))).toBe(
          true
        );
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('serves a real HLS manifest, fMP4 initialization and media', async () => {
      const url = `${base}/api/v1/proxy/remux/${session.id}/0`;
      const { stdout } = await exec('curl', ['-sSI', `${url}/playlist.m3u8`]);
      expect(stdout).toMatch(/HTTP\/1\.1 200/);
      expect(stdout).toMatch(/content-type: application\/vnd\.apple\.mpegurl/i);
      const manifest = await (await fetch(`${url}/playlist.m3u8`)).text();
      expect(manifest).toMatch(/^#EXTM3U/);
      expect(manifest).toContain('#EXT-X-MAP:URI="init.mp4"');
      expect(manifest).toContain('seg_000000.m4s');
      const init = await fetch(`${url}/init.mp4`);
      const segment = await fetch(`${url}/seg_000000.m4s`);
      expect(init.headers.get('content-type')).toBe('video/mp4');
      expect(segment.headers.get('content-type')).toBe('video/iso.segment');
      const initBytes = Buffer.from(await init.arrayBuffer());
      const segmentBytes = Buffer.from(await segment.arrayBuffer());
      expect(initBytes.subarray(4, 8).toString()).toBe('ftyp');
      expect(segmentBytes.includes(Buffer.from('moof'))).toBe(true);
    }, 20_000);

    it('keeps the session and segment after a short Safari range probe', async () => {
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      const source = path.join(dir, 'source.mkv');
      try {
        await remuxManager.start(
          playing,
          source,
          await remuxManager.probe(source, playing.id)
        );
        const url = `${base}/api/v1/proxy/remux/${playing.id}/0/seg_000000.m4s`;
        const partial = await fetch(url, { headers: { Range: 'bytes=0-1' } });
        expect(partial.status).toBe(206);
        expect((await partial.arrayBuffer()).byteLength).toBe(2);
        expect(playing.servedThrough).toBe(-1);
        expect(remuxManager.get(playing.id)).toBe(playing);
        const complete = await fetch(url);
        expect(complete.status).toBe(200);
        expect(
          Buffer.from(await complete.arrayBuffer()).includes(
            Buffer.from('moof')
          )
        ).toBe(true);
        await vi.waitFor(() => expect(playing.servedThrough).toBe(0));
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('serves HEVC fMP4 with an hvc1 sample entry', async ({ skip }) => {
      const { stdout: encoders } = await exec('ffmpeg', [
        '-hide_banner',
        '-encoders',
      ]);
      if (!encoders.includes('libx265')) skip();
      const source = path.join(dir, 'hevc.mkv');
      await exec('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=size=64x64:rate=10',
        '-t',
        '2',
        '-c:v',
        'libx265',
        '-x265-params',
        'pools=1:frame-threads=1:log-level=error',
        '-g',
        '10',
        source,
      ]);
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      try {
        await remuxManager.start(
          playing,
          source,
          await remuxManager.probe(source, playing.id)
        );
        const segment = await remuxManager.file(playing, 'seg_000000.m4s');
        if (!playing.dir) throw new Error('No remux output');
        const { stdout } = await exec('ffprobe', [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=codec_name,codec_tag_string',
          '-of',
          'json',
          `concat:${path.join(playing.dir, 'init.mp4')}|${segment}`,
        ]);
        expect(JSON.parse(stdout).streams).toEqual([
          { codec_name: 'hevc', codec_tag_string: 'hvc1' },
        ]);
        const url = `${base}/api/v1/proxy/remux/${playing.id}/0`;
        expect(
          (await fetch(`${url}/init.mp4`)).headers.get('content-type')
        ).toBe('video/mp4');
        expect(
          (await fetch(`${url}/seg_000000.m4s`)).headers.get('content-type')
        ).toBe('video/iso.segment');
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('requires both settings and an eligible browser before probing', async () => {
      const safari =
        'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
      const chromeIos =
        'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1';
      const probe = vi.spyOn(remuxManager, 'probe');
      try {
        for (const [enabled, userEnabled, agent] of [
          [false, true, safari],
          [true, false, safari],
          [false, true, chromeIos],
          [true, false, chromeIos],
          [true, true, chromeIos],
          [true, true, 'Mozilla/5.0 Chrome/130 Safari/537.36'],
          [true, true, 'Infuse'],
        ] as const) {
          fixture.enabled = enabled;
          fixture.userEnabled = userEnabled;
          const response = await fetch(
            `${base}/api/v1/proxy/token/movie.mkv?__aiostreams_remux=resolve`,
            { headers: { 'User-Agent': agent } }
          );
          expect(response.status).toBe(200);
          expect(await response.json()).toEqual({ remux: false });
        }
        expect(probe).not.toHaveBeenCalled();
      } finally {
        fixture.enabled = true;
        fixture.userEnabled = true;
        probe.mockRestore();
      }
    });

    it('retries a real FFmpeg startup failure before serving the first segment', async () => {
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      fixture.retryRequests = 0;
      try {
        await remuxManager.start(playing, `${base}/fixture/retry.mkv`, {
          streams: [
            { index: 0, codec_type: 'video', codec_name: 'h264' },
            { index: 1, codec_type: 'audio', codec_name: 'pcm_s16le' },
          ],
        });
        const segment = await remuxManager.file(playing, 'seg_000000.m4s');
        expect((await readFile(segment)).includes(Buffer.from('moof'))).toBe(
          true
        );
        expect(fixture.retryRequests).toBeGreaterThanOrEqual(2);
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('passes the original bytes through for non-Safari clients', async () => {
      const probe = vi.spyOn(remuxManager, 'probe');
      try {
        const response = await fetch(`${base}/api/v1/proxy/token/movie.mkv`, {
          headers: { 'User-Agent': 'Infuse' },
        });
        expect(response.status).toBe(200);
        expect(Buffer.from(await response.arrayBuffer())).toEqual(
          await readFile(path.join(dir, 'source.mkv'))
        );
        expect(probe).not.toHaveBeenCalled();
      } finally {
        probe.mockRestore();
      }
    });

    it('passes Safari suffix ranges through without starting a remux', async () => {
      const probe = vi.spyOn(remuxManager, 'probe');
      try {
        const response = await fetch(`${base}/api/v1/proxy/token/movie.mkv`, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
            Range: 'bytes=-128',
          },
          redirect: 'manual',
        });
        expect(response.status).toBe(206);
        expect(Buffer.from(await response.arrayBuffer())).toEqual(
          (await readFile(path.join(dir, 'source.mkv'))).subarray(-128)
        );
        expect(probe).not.toHaveBeenCalled();
      } finally {
        probe.mockRestore();
      }
    });

    it('removes the remux session when an internal proxy stream is stopped', async () => {
      const active = remuxManager.create('fixture', 'fixture', undefined, {});
      fixture.kills = [];
      fixture.longSource = true;
      try {
        await remuxManager.start(
          active,
          `${base}/api/v1/proxy/token/movie.mkv`,
          {
            streams: [{ codec_type: 'video', codec_name: 'h264' }],
          }
        );
        const child = active.process;
        if (!child) throw new Error('Remux process was not started');
        const kill = vi.spyOn(child, 'kill');
        await vi.waitFor(() => expect(fixture.kills).toHaveLength(1), {
          timeout: 5000,
        });
        fixture.kills[0]();
        expect(remuxManager.internal(active.id)).toBeUndefined();
        expect(kill).toHaveBeenCalledWith('SIGKILL');
        await vi.waitFor(() => expect(active.dir).toBeUndefined());
      } finally {
        fixture.longSource = false;
        await remuxManager.remove(active.id);
      }
    });

    it('strips credential, forwarding and internal-remux headers from proxy requests', async () => {
      const response = await fetch(`${base}/api/v1/proxy/token/movie.mkv`, {
        method: 'HEAD',
        headers: {
          'User-Agent': 'Infuse',
          Cookie: 'session=fixture',
          Referer: 'https://player.example/',
          'X-Forwarded-Proto': 'https',
          'X-AIOStreams-Remux-Internal': 'untrusted',
          'X-Fixture': 'preserved',
        },
      });
      expect(response.status).toBe(200);
      expect(fixture.sourceHeaders).not.toHaveProperty('cookie');
      expect(fixture.sourceHeaders).not.toHaveProperty('referer');
      expect(fixture.sourceHeaders).not.toHaveProperty('x-forwarded-proto');
      expect(fixture.sourceHeaders).not.toHaveProperty(
        'x-aiostreams-remux-internal'
      );
      expect(fixture.sourceHeaders['x-fixture']).toBe('preserved');
    });

    it('redirects non-Safari clients directly in Safari-only mode', async () => {
      fixture.only = true;
      const probe = vi.spyOn(remuxManager, 'probe');
      try {
        for (const agent of [
          'Infuse',
          'Mozilla/5.0 Chrome/130 Safari/537.36',
        ]) {
          for (const method of ['GET', 'HEAD']) {
            const response = await fetch(
              `${base}/api/v1/proxy/token/movie.mkv`,
              {
                method,
                headers: { 'User-Agent': agent },
                redirect: 'manual',
              }
            );
            expect(response.status).toBe(302);
            expect(response.headers.get('location')).toBe(
              `${base}/fixture/source.mkv`
            );
            expect((await response.arrayBuffer()).byteLength).toBeLessThan(100);
          }
        }
        expect(probe).not.toHaveBeenCalled();
      } finally {
        fixture.only = false;
        probe.mockRestore();
      }
    });

    it.each([
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/605.1.15',
    ])(
      'sends raw output to Safari while preserving other proxy clients: %s',
      async (safari) => {
        fixture.direct = true;
        fixture.userEnabled = false;
        const probe = vi.spyOn(remuxManager, 'probe');
        try {
          const discovery = await fetch(
            `${base}/api/v1/proxy/token/movie.mkv?__aiostreams_remux=resolve`,
            { headers: { 'User-Agent': safari } }
          );
          expect(await discovery.json()).toEqual({ remux: false });
          for (const method of ['GET', 'HEAD']) {
            const response = await fetch(
              `${base}/api/v1/proxy/token/movie.mkv`,
              {
                method,
                headers: { 'User-Agent': safari },
                redirect: 'manual',
              }
            );
            expect(response.status).toBe(302);
            expect(response.headers.get('location')).toBe(
              `${base}/fixture/source.mkv`
            );
          }
          for (const agent of [
            'Infuse',
            'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1',
          ]) {
            const other = await fetch(`${base}/api/v1/proxy/token/movie.mkv`, {
              headers: { 'User-Agent': agent },
              redirect: 'manual',
            });
            expect(other.status).toBe(200);
            expect(Buffer.from(await other.arrayBuffer())).toEqual(
              await readFile(path.join(dir, 'source.mkv'))
            );
          }
          expect(probe).not.toHaveBeenCalled();
        } finally {
          fixture.direct = false;
          fixture.userEnabled = true;
          probe.mockRestore();
        }
      }
    );

    it('rejects direct Safari playback when proxy headers are required', async () => {
      fixture.direct = true;
      fixture.headers = true;
      try {
        const response = await fetch(`${base}/api/v1/proxy/token/movie.mkv`, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/605.1.15',
          },
          redirect: 'manual',
        });
        expect(response.status).toBe(409);
        expect(response.headers.get('location')).toBeNull();
      } finally {
        fixture.direct = false;
        fixture.headers = false;
      }
    });

    it('falls back when the spawned remuxer cannot produce a playlist', async () => {
      fixture.warn.mockClear();
      const probe = vi.spyOn(remuxManager, 'probe').mockResolvedValue({
        format: { format_name: 'matroska' },
        streams: [{ codec_type: 'video', codec_name: 'h264' }],
      });
      const start = vi.spyOn(remuxManager, 'start').mockResolvedValue();
      const file = vi
        .spyOn(remuxManager, 'file')
        .mockRejectedValue(new Error('FFmpeg failed'));
      const remove = vi.spyOn(remuxManager, 'remove');
      try {
        const response = await fetch(
          `${base}/api/v1/proxy/token/movie.mkv?__aiostreams_remux=resolve`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
            },
          }
        );
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ remux: false });
        expect(file).toHaveBeenCalledWith(expect.anything(), 'playlist.m3u8');
        expect(remove).toHaveBeenCalledOnce();
        expect(fixture.warn).toHaveBeenCalledWith(
          { stage: 'playlist', error: 'Error' },
          'Remux probe or startup failed; using normal proxy'
        );
      } finally {
        probe.mockRestore();
        start.mockRestore();
        file.mockRestore();
        remove.mockRestore();
      }
    });

    it('preserves Jellyfin attribution on both remux-only redirect paths', async () => {
      fixture.only = true;
      fixture.owned = true;
      const probe = vi.spyOn(remuxManager, 'probe').mockResolvedValue({
        format: { format_name: 'mp4' },
        streams: [{ codec_type: 'video', codec_name: 'h264' }],
      });
      try {
        for (const agent of [
          'Infuse',
          'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
        ]) {
          const response = await fetch(
            `${base}/api/v1/proxy/token/movie.mkv?via=jellyfin`,
            { headers: { 'User-Agent': agent }, redirect: 'manual' }
          );
          expect(response.status).toBe(302);
          const location = new URL(response.headers.get('location')!);
          expect(location.pathname).toContain('/api/v1/debrid/playback/');
          expect(location.searchParams.get('via')).toBe('jellyfin');
        }
      } finally {
        fixture.only = false;
        fixture.owned = false;
        probe.mockRestore();
      }
    });

    it.each([false, true])(
      'shares the owned playback resolution with FFmpeg (expired: %s)',
      async (expired) => {
        fixture.only = true;
        fixture.owned = true;
        let sessionId: string | undefined;
        try {
          const tv = await fetch(`${base}/api/v1/proxy/token/movie.mkv`, {
            headers: { 'User-Agent': 'Infuse' },
            redirect: 'manual',
          });
          expect(tv.status).toBe(302);
          const debridUrl = tv.headers.get('location');
          expect(debridUrl).toContain('/api/v1/debrid/playback/');
          const direct = await fetch(debridUrl!, { redirect: 'manual' });
          expect(direct.status).toBe(307);
          expect(direct.headers.get('location')).toBe(
            `${base}/fixture/source.mkv`
          );
          fixture.ownedResolves = 0;
          fixture.expireFirst = expired;
          const response = await fetch(
            `${base}/api/v1/proxy/token/movie.mkv?__aiostreams_remux=resolve`,
            {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
              },
            }
          );
          expect(response.status).toBe(200);
          const result = z
            .object({ remux: z.literal(true), playlistUrl: z.string() })
            .parse(await response.json());
          sessionId = new URL(result.playlistUrl).pathname.split('/').at(-3);
          expect(sessionId).toBeDefined();
          const playlist = await fetch(result.playlistUrl);
          expect(playlist.status).toBe(200);
          expect(await playlist.text()).toContain('seg_000000.m4s');
          expect(fixture.ownedResolves).toBe(expired ? 2 : 1);
        } finally {
          fixture.only = false;
          fixture.owned = false;
          fixture.expireFirst = false;
          if (sessionId) await remuxManager.remove(sessionId);
        }
      },
      20_000
    );

    it.each(['Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/605.1.15'])(
      'starts the first HLS generation at the resume position: %s',
      async (userAgent) => {
        fixture.longSource = true;
        fixture.owned = true;
        fixture.ownedResolves = 0;
        const start = vi.spyOn(remuxManager, 'start');
        let id: string | undefined;
        try {
          const response = await fetch(
            `${base}/api/v1/proxy/token/movie.mkv?__aiostreams_remux=resolve&__aiostreams_start=7.5`,
            {
              headers: {
                'User-Agent': userAgent,
              },
            }
          );
          const result = z
            .object({
              remux: z.literal(true),
              playlistUrl: z.string(),
              requestedStart: z.number(),
              startOffset: z.number(),
            })
            .parse(await response.json());
          id = new URL(result.playlistUrl).pathname.split('/').at(-3);
          expect(result.requestedStart).toBe(7.5);
          expect(result.startOffset).toBeGreaterThan(0);
          expect(result.startOffset).toBeLessThanOrEqual(7.5);
          expect(start).toHaveBeenCalledTimes(1);
          expect(fixture.ownedResolves).toBe(1);
        } finally {
          fixture.longSource = false;
          fixture.owned = false;
          start.mockRestore();
          if (id) await remuxManager.remove(id);
        }
      },
      20_000
    );

    it('serves original MKV range bytes for Safari embedded-subtitle reads', async () => {
      const probe = vi.spyOn(remuxManager, 'probe');
      try {
        const response = await fetch(
          `${base}/api/v1/debrid/playback/auth/file/info/movie.mkv?__aiostreams_remux=source`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
              Range: 'bytes=0-4095',
            },
          }
        );
        expect(response.status).toBe(206);
        const bytes = Buffer.from(await response.arrayBuffer());
        expect(bytes).toEqual(
          (await readFile(path.join(dir, 'source.mkv'))).subarray(0, 4096)
        );
        expect(probe).not.toHaveBeenCalled();
      } finally {
        probe.mockRestore();
      }
    });

    it('preserves a delayed audio track when transcoding from the beginning', async () => {
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      const source = `${base}/fixture/delayed.mkv`;
      try {
        await remuxManager.start(
          playing,
          source,
          await remuxManager.probe(source, playing.id)
        );
        const segment = await remuxManager.file(playing, 'seg_000000.m4s');
        if (!playing.dir) throw new Error('No remux output');
        const input = `concat:${path.join(playing.dir, 'init.mp4')}|${segment}`;
        const { stdout } = await exec('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'stream=codec_type,start_time',
          '-of',
          'json',
          input,
        ]);
        const streams = z
          .object({
            streams: z.array(
              z.object({ codec_type: z.string(), start_time: z.string() })
            ),
          })
          .parse(JSON.parse(stdout)).streams;
        const video = streams.find((stream) => stream.codec_type === 'video');
        const audio = streams.find((stream) => stream.codec_type === 'audio');
        const delay = Number(audio?.start_time) - Number(video?.start_time);
        expect(delay).toBeGreaterThan(0.35);
        expect(delay).toBeLessThan(0.43);
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('copies a non-commentary compatible track from the preferred language', async () => {
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      const source = `${base}/fixture/tracks.mkv`;
      try {
        const probe = await remuxManager.probe(source, playing.id);
        await remuxManager.start(playing, source, probe);
        const segment = await remuxManager.file(playing, 'seg_000000.m4s');
        if (!playing.dir) throw new Error('No remux output');
        const { stdout } = await exec('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'stream=codec_type,codec_name',
          '-of',
          'json',
          `concat:${path.join(playing.dir, 'init.mp4')}|${segment}`,
        ]);
        const result = z
          .object({
            streams: z.array(
              z.object({ codec_type: z.string(), codec_name: z.string() })
            ),
          })
          .parse(JSON.parse(stdout));
        expect(
          result.streams.filter((stream) => stream.codec_type === 'audio')
        ).toEqual([{ codec_name: 'ac3', codec_type: 'audio' }]);
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('switches the remux audio track on a seek', async () => {
      const playing = remuxManager.create('fixture', 'fixture', undefined, {});
      const source = `${base}/fixture/tracks.mkv`;
      try {
        const probe = await remuxManager.probe(source, playing.id);
        await remuxManager.start(playing, source, probe);
        await remuxManager.file(playing, 'seg_000000.m4s');
        const response = await fetch(
          `${base}/api/v1/proxy/remux/${playing.id}/seek?t=0&audio=1`,
          { method: 'POST' }
        );
        expect(response.status).toBe(200);
        expect(playing.audioIndex).toBe(1);
        const segment = await remuxManager.file(playing, 'seg_000000.m4s');
        if (!playing.dir) throw new Error('No remux output');
        const { stdout } = await exec('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'stream=codec_type,codec_name',
          '-of',
          'json',
          `concat:${path.join(playing.dir, 'init.mp4')}|${segment}`,
        ]);
        const result = z
          .object({
            streams: z.array(
              z.object({ codec_type: z.string(), codec_name: z.string() })
            ),
          })
          .parse(JSON.parse(stdout));
        expect(
          result.streams.filter((stream) => stream.codec_type === 'audio')
        ).toEqual([{ codec_name: 'aac', codec_type: 'audio' }]);
      } finally {
        await remuxManager.remove(playing.id);
      }
    }, 20_000);

    it('resolves a debrid URL through the proxy and restarts on seek', async () => {
      const response = await fetch(
        `${base}/api/v1/debrid/playback/auth/file/info/movie.mkv?__aiostreams_remux=resolve`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
          },
        }
      );
      expect(response.status).toBe(200);
      const info = z
        .object({
          remux: z.literal(true),
          duration: z.number(),
          playlistUrl: z.string(),
        })
        .parse(await response.json());
      expect(info.duration).toBeGreaterThan(1);
      const url = new URL('../seek?t=1.5', info.playlistUrl);
      const seek = await fetch(url, { method: 'POST' });
      expect(seek.status).toBe(200);
      const result = z
        .object({ startOffset: z.number(), generation: z.number() })
        .parse(await seek.json());
      expect(result.startOffset).toBeGreaterThanOrEqual(0.9);
      expect(result.startOffset).toBeLessThanOrEqual(1.3);
      expect(result.generation).toBe(1);
      const sessionId = new URL(info.playlistUrl).pathname.split('/').at(-3);
      if (!sessionId) throw new Error('No remux session');
      const remux = remuxManager.get(sessionId);
      if (!remux?.dir) throw new Error('No remux output');
      const { stdout } = await exec('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,start_time',
        '-of',
        'json',
        `concat:${path.join(remux.dir, 'init.mp4')}|${path.join(remux.dir, 'seg_000000.m4s')}`,
      ]);
      const streams = z
        .object({
          streams: z.array(
            z.object({
              codec_type: z.string(),
              codec_name: z.string(),
              start_time: z.string(),
            })
          ),
        })
        .parse(JSON.parse(stdout)).streams;
      const audio = streams.find((stream) => stream.codec_type === 'audio');
      expect(audio?.codec_name).toBe('aac');
      await remuxManager.remove(sessionId);
    }, 20_000);

    it.each([0, 0.4])(
      'preserves a %s-second source audio delay after a non-keyframe seek',
      async (delay) => {
        const playing = remuxManager.create(
          'fixture',
          'fixture',
          undefined,
          {}
        );
        const source = `${base}/fixture/sync-${delay}.mkv`;
        try {
          await remuxManager.start(
            playing,
            source,
            await remuxManager.probe(source, playing.id)
          );
          const offset = await remuxManager.seek(playing, 5.5);
          expect(offset).toBeGreaterThanOrEqual(3.9);
          expect(offset).toBeLessThan(4.2);
          if (!playing.dir) throw new Error('No remux output');
          const input = `concat:${path.join(playing.dir, 'init.mp4')}|${path.join(playing.dir, 'seg_000000.m4s')}`;
          const { stderr } = await exec('ffmpeg', [
            '-hide_banner',
            '-nostats',
            '-copyts',
            '-i',
            input,
            '-filter_complex',
            '[0:v]blackdetect=d=0.1:pix_th=0.1[v];[0:a]silencedetect=noise=-40dB:d=0.1[a]',
            '-map',
            '[v]',
            '-map',
            '[a]',
            '-f',
            'null',
            '-',
          ]);
          const flash = /black_end:([\d.]+)/.exec(stderr);
          const tone = /silence_end: ([\d.]+)/.exec(stderr);
          expect(flash).not.toBeNull();
          expect(tone).not.toBeNull();
          expect(
            Math.abs(Number(tone?.[1]) - Number(flash?.[1]) - delay)
          ).toBeLessThan(0.08);
        } finally {
          await remuxManager.remove(playing.id);
        }
      },
      20_000
    );

    it.skipIf(process.platform === 'win32')(
      'retains unfetched segments when real FFmpeg reaches the read-ahead limit',
      async () => {
        const playing = remuxManager.create(
          'fixture',
          'fixture',
          undefined,
          {}
        );
        const source = `${base}/fixture/ahead.mkv`;
        try {
          await remuxManager.start(
            playing,
            source,
            await remuxManager.probe(source, playing.id)
          );
          await vi.waitFor(() => expect(playing.pausedForBuffer).toBe(true), {
            timeout: 35_000,
          });
          const playlist = await remuxManager.playlist(playing);
          for (let n = 0; n < 20; n++)
            expect(playlist).toContain(`seg_${String(n).padStart(6, '0')}.m4s`);
          await remuxManager.served(playing, 'seg_000010.m4s');
          await vi.waitFor(() => expect(playing.pausedForBuffer).toBe(false), {
            timeout: 5000,
          });
        } finally {
          await remuxManager.remove(playing.id);
        }
      },
      45_000
    );

    it.skipIf(process.platform === 'win32')(
      'pauses and resumes a real FFmpeg process as segments are consumed',
      async () => {
        await remuxManager.remove(session.id);
        const playing = remuxManager.create(
          'fixture',
          'fixture',
          undefined,
          {}
        );
        const source = `${base}/fixture/long.mkv`;
        try {
          await remuxManager.start(
            playing,
            source,
            await remuxManager.probe(source, playing.id)
          );
          await remuxManager.file(playing, 'seg_000000.m4s');
          const output = playing.dir!;
          await appendFile(
            path.join(output, 'seg_000000.m4s'),
            Buffer.alloc(32768)
          );
          const sizes = await Promise.all(
            (await readdir(output)).map(async (name) => {
              try {
                return (await stat(path.join(output, name))).size;
              } catch (error) {
                if ((error as NodeJS.ErrnoException).code === 'ENOENT')
                  return 0;
                throw error;
              }
            })
          );
          fixture.limit = (sizes.reduce((a, b) => a + b, 0) * 0.8) / 1048576;
          await vi.waitFor(() => expect(playing.pausedForBuffer).toBe(true), {
            timeout: 5000,
          });
          await remuxManager.served(playing, 'seg_000000.m4s');
          await vi.waitFor(() => expect(playing.pausedForBuffer).toBe(false), {
            timeout: 5000,
          });
          fixture.limit = 350;
          await expect(
            remuxManager.file(playing, 'seg_000001.m4s')
          ).resolves.toContain('seg_000001.m4s');
        } finally {
          fixture.limit = 350;
          await remuxManager.remove(playing.id);
        }
      },
      20_000
    );
  }
);
