/* eslint-disable lingui/no-unlocalized-strings */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { embeddedSubtitles } from '@/lib/subtitles/embedded';
import { remuxSourceUrl } from './remux-client';

vi.mock('@lingui/core/macro', () => ({ t: (value: string) => value }));
vi.mock('@/lib/hosts/shell/bridge', () => ({ appLog: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

describe.skipIf(!process.env.AIOSTREAMS_TEST_FFMPEG)(
  'embedded subtitles from a remux source',
  () => {
    it('lists and reads an embedded MKV text track from original ranges', async () => {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'remux-subtitles-'));
      vi.stubGlobal('window', globalThis);
      try {
        const subtitle = path.join(dir, 'subtitle.srt');
        const movie = path.join(dir, 'movie.mkv');
        await writeFile(
          subtitle,
          '1\n00:00:00,500 --> 00:00:02,000\nFixture dialogue\n'
        );
        await promisify(execFile)('ffmpeg', [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=size=64x64:rate=5:duration=3',
          '-i',
          subtitle,
          '-map',
          '0:v',
          '-map',
          '1:s',
          '-c:v',
          'libx264',
          '-c:s',
          'srt',
          '-metadata:s:s:0',
          'language=eng',
          movie,
        ]);
        const bytes = await readFile(movie);
        const fetchFile = vi.fn(
          async (_url: string, init: { headers: Record<string, string> }) => {
            const match = /^bytes=(\d+)-(\d+)$/.exec(init.headers.Range);
            if (!match) throw new Error('Missing range');
            const start = Number(match[1]);
            const end = Number(match[2]) + 1;
            if (start >= bytes.length)
              return new Response(null, { status: 416 });
            return new Response(new Uint8Array(bytes.subarray(start, end)), {
              status: 206,
            });
          }
        );
        const url = remuxSourceUrl(
          'http://example.test/api/v1/proxy/token/movie.mkv'
        );
        const reader = embeddedSubtitles(url, undefined, fetchFile);
        try {
          const tracks = await reader.subtitles;
          expect(tracks).toHaveLength(1);
          expect(tracks[0].kind).toBe('text');
          expect(fetchFile.mock.calls[0][0]).toBe(url);
          const events = vi.fn();
          const lost = vi.fn();
          const stop = reader.read(tracks[0].number, { events, lost });
          expect(stop).not.toBeNull();
          reader.setPlaying(true);
          reader.setPosition(0, 0);
          await vi.waitFor(
            () =>
              expect(events).toHaveBeenCalledWith(
                expect.arrayContaining([
                  expect.objectContaining({ text: 'Fixture dialogue' }),
                ])
              ),
            { timeout: 5000 }
          );
          expect(lost).not.toHaveBeenCalled();
          stop?.();
        } finally {
          reader.close();
        }
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }, 20_000);
  }
);
