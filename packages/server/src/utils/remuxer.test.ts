import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const limits = vi.hoisted(() => ({ megabytes: 350 }));
vi.mock('@aiostreams/core', () => ({
  appConfig: {
    bootstrap: {
      baseUrl: 'http://example.test/base',
      get remuxMaxBufferMb() {
        return limits.megabytes;
      },
    },
  },
  createLogger: () => ({ error: vi.fn(), warn: vi.fn() }),
  validateCredentials: () => true,
  hasPermission: () => true,
  Permission: { Proxy: 'proxy' },
  constants: { BUILTIN_PROXY_PATH_PREFIX: '/api/v1/proxy/' },
}));

import {
  RemuxManager,
  RemuxPlaylistNotReadyError,
  remuxRedirect,
} from './remuxer.js';

const managers: RemuxManager[] = [];
afterEach(async () => {
  await Promise.all(managers.splice(0).map((manager) => manager.close()));
  limits.megabytes = 350;
});

describe('RemuxManager', () => {
  const manager = () => {
    const result = new RemuxManager();
    managers.push(result);
    return result;
  };

  it('only forwards remux discovery to the instance proxy', () => {
    expect(
      remuxRedirect(
        'http://example.test/base/api/v1/proxy/token/movie.mkv?play=1',
        'resolve'
      )
    ).toBe(
      'http://example.test/base/api/v1/proxy/token/movie.mkv?play=1&__aiostreams_remux=resolve'
    );
    expect(
      remuxRedirect(
        'http://other.test/base/api/v1/proxy/token/movie',
        'resolve'
      )
    ).toBeUndefined();
    expect(
      remuxRedirect('http://example.test/base/elsewhere/movie', 'resolve')
    ).toBeUndefined();
  });

  it('only remuxes supported video when container or audio needs it', () => {
    const subject = manager();
    const probe = (format: string, video: string, audio: string) => ({
      format: { format_name: format },
      streams: [
        { codec_type: 'video', codec_name: video },
        { codec_type: 'audio', codec_name: audio },
      ],
    });
    expect(subject.shouldRemux(probe('matroska', 'hevc', 'dts'))).toBe(true);
    expect(subject.shouldRemux(probe('mov,mp4', 'h264', 'aac'))).toBe(false);
    expect(subject.shouldRemux(probe('mov,mp4', 'h264', 'dts'))).toBe(true);
    expect(subject.shouldRemux(probe('matroska', 'vp9', 'dts'))).toBe(false);
  });

  it('remuxes MP4 when its default track is incompatible despite a compatible alternative', () => {
    const subject = manager();
    expect(
      subject.shouldRemux({
        format: { format_name: 'mov,mp4' },
        streams: [
          { codec_type: 'video', codec_name: 'h264' },
          {
            codec_type: 'audio',
            codec_name: 'dts',
            tags: { language: 'eng' },
            disposition: { default: 1 },
          },
          { codec_type: 'audio', codec_name: 'aac', tags: { language: 'eng' } },
        ],
      })
    ).toBe(true);
  });

  it('evicts old served segments and keeps playlist sequence accurate', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    await writeFile(
      path.join(session.dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-MEDIA-SEQUENCE:0',
        '#EXT-X-MAP:URI="init.mp4"',
        ...[0, 1, 2, 3].flatMap((n) => ['#EXTINF:4.000,', `seg_00000${n}.m4s`]),
        '',
      ].join('\n')
    );
    for (let n = 0; n < 4; n++) {
      await writeFile(path.join(session.dir, `seg_00000${n}.m4s`), 'segment');
    }
    await subject.served(session, 'seg_000003.m4s');
    const playlist = await subject.playlist(session);
    expect(playlist).toContain('#EXT-X-MEDIA-SEQUENCE:1');
    expect(playlist).not.toContain('seg_000000.m4s');
    expect(playlist).toContain('seg_000001.m4s');
    expect(playlist).toContain('seg_000002.m4s');
    await expect(
      readFile(path.join(session.dir, 'seg_000000.m4s'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(
      readFile(path.join(session.dir, 'seg_000001.m4s'), 'utf8')
    ).resolves.toBe('segment');
  });

  it('retains a partially served segment when a later segment finishes first', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    await writeFile(
      path.join(session.dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:2',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...Array.from({ length: 6 }, (_, n) => [
          '#EXTINF:2.000,',
          `seg_${String(n).padStart(6, '0')}.m4s`,
        ]).flat(),
        '',
      ].join('\n')
    );
    for (let n = 0; n < 6; n++)
      await writeFile(path.join(session.dir, `seg_00000${n}.m4s`), 'segment');
    await subject.served(session, 'seg_000000.m4s', 0, {
      start: 0,
      end: 1,
      size: 7,
    });
    await subject.served(session, 'seg_000005.m4s');
    expect(await subject.playlist(session)).toContain('seg_000000.m4s');
    await expect(
      readFile(path.join(session.dir, 'seg_000000.m4s'))
    ).resolves.toBeDefined();
    await subject.served(session, 'seg_000000.m4s', 0, {
      start: 2,
      end: 6,
      size: 7,
    });
    await expect(
      readFile(path.join(session.dir, 'seg_000000.m4s'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('retains three target durations and their files when short segments are served', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    const dir = session.dir;
    await writeFile(
      path.join(dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:2',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...Array.from({ length: 8 }, (_, n) => [
          '#EXTINF:1.000,',
          `seg_${String(n).padStart(6, '0')}.m4s`,
        ]).flat(),
        '',
      ].join('\n')
    );
    for (let n = 0; n < 8; n++)
      await writeFile(
        path.join(dir, `seg_${String(n).padStart(6, '0')}.m4s`),
        'segment'
      );
    await subject.served(session, 'seg_000007.m4s');
    const playlist = await subject.playlist(session);
    expect(playlist).toContain('#EXT-X-MEDIA-SEQUENCE:2');
    expect(playlist.match(/#EXTINF:/g)).toHaveLength(6);
    await expect(
      readFile(path.join(dir, 'seg_000001.m4s'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
    for (let n = 2; n < 8; n++)
      await expect(
        readFile(
          path.join(dir, `seg_${String(n).padStart(6, '0')}.m4s`),
          'utf8'
        )
      ).resolves.toBe('segment');
  });

  it('never re-advertises removed segments when target duration increases', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    const dir = session.dir;
    const playlist = (durations: number[], target: number) =>
      [
        '#EXTM3U',
        `#EXT-X-TARGETDURATION:${target}`,
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...durations.flatMap((duration, n) => [
          `#EXTINF:${duration}.000,`,
          `seg_${String(n).padStart(6, '0')}.m4s`,
        ]),
        '',
      ].join('\n');
    await writeFile(
      path.join(dir, 'playlist.m3u8'),
      playlist(Array(6).fill(2), 2)
    );
    for (let n = 0; n < 6; n++)
      await writeFile(path.join(dir, `seg_00000${n}.m4s`), 'segment');
    await subject.served(session, 'seg_000005.m4s');
    expect(await subject.playlist(session)).toContain(
      '#EXT-X-MEDIA-SEQUENCE:3'
    );
    await expect(
      readFile(path.join(dir, 'seg_000002.m4s'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
    await writeFile(
      path.join(dir, 'playlist.m3u8'),
      playlist([2, 2, 2, 2, 2, 2, 8], 8)
    );
    let completed = false;
    const pending = subject.playlist(session).then((value) => {
      completed = true;
      return value;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(completed).toBe(false);
    await subject.served(session, 'seg_000005.m4s');
    await expect(
      readFile(path.join(dir, 'seg_000003.m4s'), 'utf8')
    ).resolves.toBe('segment');
    for (let n = 6; n < 12; n++)
      await writeFile(
        path.join(dir, `seg_${String(n).padStart(6, '0')}.m4s`),
        'segment'
      );
    await writeFile(
      path.join(dir, 'playlist.m3u8'),
      playlist([2, 2, 2, 2, 2, 2, 8, 2, 2, 2, 2, 2], 8)
    );
    const updated = await pending;
    expect(updated).toContain('#EXT-X-MEDIA-SEQUENCE:3');
    expect(updated).not.toContain('seg_000002.m4s');
    expect(updated).toContain('seg_000003.m4s');
    const duration = [...updated.matchAll(/#EXTINF:([\d.]+)/g)].reduce(
      (sum, match) => sum + Number(match[1]),
      0
    );
    expect(duration).toBeGreaterThanOrEqual(24);
  });

  it('does not move the advertised sequence backward before eviction', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    session.servedThrough = 3;
    const playlist = path.join(session.dir, 'playlist.m3u8');
    const body = (count: number) =>
      [
        '#EXTM3U',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...Array.from({ length: count }, (_, n) => [
          '#EXTINF:2.000,',
          `seg_${String(n).padStart(6, '0')}.m4s`,
        ]).flat(),
        '',
      ].join('\n');
    await writeFile(playlist, `#EXT-X-TARGETDURATION:2\n${body(8)}`);
    expect(await subject.playlist(session)).toContain(
      '#EXT-X-MEDIA-SEQUENCE:2'
    );
    await writeFile(playlist, `#EXT-X-TARGETDURATION:8\n${body(14)}`);
    expect(await subject.playlist(session)).toContain(
      '#EXT-X-MEDIA-SEQUENCE:2'
    );
  });

  it('keeps all segments when a live playlist has not reached three target durations', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    const dir = session.dir;
    await writeFile(
      path.join(dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:4',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...[0, 1, 2, 3].flatMap((n) => ['#EXTINF:1.000,', `seg_00000${n}.m4s`]),
        '',
      ].join('\n')
    );
    for (let n = 0; n < 4; n++)
      await writeFile(path.join(dir, `seg_00000${n}.m4s`), 'segment');
    await subject.served(session, 'seg_000003.m4s');
    expect(await subject.playlist(session)).toContain(
      '#EXT-X-MEDIA-SEQUENCE:0'
    );
    await writeFile(
      path.join(dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:4',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...Array.from({ length: 12 }, (_, n) => [
          '#EXTINF:1.000,',
          `seg_${String(n).padStart(6, '0')}.m4s`,
        ]).flat(),
        '',
      ].join('\n')
    );
    expect(await subject.playlist(session)).toContain(
      '#EXT-X-MEDIA-SEQUENCE:0'
    );
    await expect(
      readFile(path.join(dir, 'seg_000000.m4s'), 'utf8')
    ).resolves.toBe('segment');
  });

  it('serves the first segment without waiting for a full live window', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    await writeFile(
      path.join(session.dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:2',
        '#EXT-X-MEDIA-SEQUENCE:0',
        '#EXTINF:2.000,',
        'seg_000000.m4s',
        '',
      ].join('\n')
    );
    expect(await subject.playlist(session)).toContain('seg_000000.m4s');
  });

  it('rereads stale snapshots instead of serving an empty playlist', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    session.firstListedSegment = 8;
    const file = path.join(session.dir, 'playlist.m3u8');
    const playlist = (count: number) =>
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:2',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...Array.from({ length: count }, (_, n) => [
          '#EXTINF:2.000,',
          `seg_${String(n).padStart(6, '0')}.m4s`,
        ]).flat(),
        '',
      ].join('\n');
    await writeFile(file, playlist(6));
    let completed = false;
    const pending = subject.playlist(session).then((value) => {
      completed = true;
      return value;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(completed).toBe(false);
    await writeFile(file, playlist(11));
    const result = await pending;
    expect(result).toContain('#EXT-X-MEDIA-SEQUENCE:8');
    expect(result).toContain('seg_000008.m4s');
    expect(result).not.toContain('seg_000007.m4s');
  });

  it('serves a short completed playlist without waiting for more segments', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    await writeFile(
      path.join(session.dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:4',
        '#EXT-X-MEDIA-SEQUENCE:0',
        '#EXTINF:2.000,',
        'seg_000000.m4s',
        '#EXT-X-ENDLIST',
        '',
      ].join('\n')
    );
    expect(await subject.playlist(session)).toContain('#EXT-X-ENDLIST');
  });

  it('fails retryably when a stale playlist never reaches the sequence floor', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    session.firstListedSegment = 8;
    await writeFile(
      path.join(session.dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:2',
        '#EXT-X-MEDIA-SEQUENCE:0',
        '#EXTINF:2.000,',
        'seg_000000.m4s',
        '',
      ].join('\n')
    );
    let now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const pending = subject.playlist(session);
      await new Promise((resolve) => setTimeout(resolve, 300));
      now += 10_001;
      await expect(pending).rejects.toBeInstanceOf(RemuxPlaylistNotReadyError);
    } finally {
      clock.mockRestore();
    }
  });

  it('does not continue waiting after the playlist generation changes', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    session.firstListedSegment = 2;
    await writeFile(
      path.join(session.dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:2',
        '#EXT-X-MEDIA-SEQUENCE:0',
        '#EXTINF:2.000,',
        'seg_000000.m4s',
        '',
      ].join('\n')
    );
    const pending = subject.playlist(session);
    await new Promise((resolve) => setTimeout(resolve, 100));
    session.generation++;
    await expect(pending).rejects.toThrow('Remux generation changed');
  });

  it('rejects paths outside the segment filename allowlist', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    await expect(subject.file(session, '../secret.mp4')).rejects.toThrow(
      'Invalid remux file'
    );
  });

  it('keeps every unfetched segment in an oversized read-ahead playlist', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    session.servedThrough = 2;
    await writeFile(
      path.join(session.dir, 'playlist.m3u8'),
      [
        '#EXTM3U',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...Array.from({ length: 40 }, (_, n) => [
          '#EXTINF:2.000,',
          `seg_${String(n).padStart(6, '0')}.m4s`,
        ]).flat(),
        '',
      ].join('\n')
    );
    const playlist = await subject.playlist(session);
    expect(playlist).toContain('#EXT-X-MEDIA-SEQUENCE:1');
    for (let n = 3; n < 40; n++)
      expect(playlist).toContain(`seg_${String(n).padStart(6, '0')}.m4s`);
  });

  it('ignores completion of a segment from an old generation', async () => {
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    await writeFile(path.join(session.dir, 'seg_000000.m4s'), 'segment');
    session.generation = 1;
    await subject.served(session, 'seg_000010.m4s', 0);
    expect(session.servedThrough).toBe(-1);
    await expect(
      readFile(path.join(session.dir, 'seg_000000.m4s'), 'utf8')
    ).resolves.toBe('segment');
  });

  it('stops and removes buffered output above the safety limit', async () => {
    limits.megabytes = 0.000001;
    const subject = manager();
    const session = subject.create('u', 'p', undefined, {});
    session.dir = await mkdtemp(path.join(os.tmpdir(), 'remux-test-'));
    const dir = session.dir;
    await writeFile(path.join(dir, 'seg_000000.m4s'), 'segment');
    await vi.waitFor(
      () => {
        expect(session.failed).toBe('Remux buffer limit exceeded');
      },
      { timeout: 2500 }
    );
    await expect(subject.file(session, 'seg_000000.m4s')).rejects.toThrow(
      'Remux buffer limit exceeded'
    );
    await vi.waitFor(async () => {
      await expect(
        readFile(path.join(dir, 'seg_000000.m4s'))
      ).rejects.toMatchObject({ code: 'ENOENT' });
    });
  });
});
