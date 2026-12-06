import { afterEach, describe, expect, it, vi } from 'vitest';
import { access, writeFile } from 'node:fs/promises';
import path from 'node:path';

const mocks = vi.hoisted(() => ({
  args: [] as string[][],
  timestamp: '10.000000',
  signals: [] as string[],
  limit: 350,
  probe: '',
  probeArgs: [] as string[],
  holdDirectory: null as null | ((dir: string) => Promise<void>),
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...fs,
    mkdtemp: async (...args: Parameters<typeof fs.mkdtemp>) => {
      const dir = await fs.mkdtemp(...args);
      if (mocks.holdDirectory) await mocks.holdDirectory(dir);
      return dir;
    },
  };
});

vi.mock('@aiostreams/core', () => ({
  appConfig: {
    bootstrap: {
      get remuxMaxBufferMb() {
        return mocks.limit;
      },
    },
    mediaInfo: { ffprobePath: 'ffprobe' },
  },
  createLogger: () => ({ error: vi.fn(), warn: vi.fn() }),
  validateCredentials: () => true,
  hasPermission: () => true,
  Permission: { Proxy: 'proxy' },
}));

vi.mock('node:child_process', async () => {
  const { EventEmitter } = await import('node:events');
  const { promisify } = await import('node:util');
  const execFile = Object.assign(() => {}, {
    [promisify.custom]: async (_command: string, args: string[]) => ({
      stdout: args.includes('-headers')
        ? ((mocks.probeArgs = args), mocks.probe)
        : JSON.stringify({ streams: [{ start_time: mocks.timestamp }] }),
      stderr: '',
    }),
  });
  return {
    execFile,
    spawn: (_command: string, args: string[]) => {
      mocks.args.push(args);
      const child = Object.assign(new EventEmitter(), {
        pid: 123,
        exitCode: null,
        signalCode: null,
        stderr: { resume: () => {} },
        kill: (signal: string) => {
          mocks.signals.push(signal);
          if (signal === 'SIGKILL')
            queueMicrotask(() => {
              child.emit('exit', null, 'SIGKILL');
              child.emit('close', null, 'SIGKILL');
            });
          return true;
        },
      });
      return child;
    },
  };
});

import { RemuxManager } from './remuxer.js';

const managers: RemuxManager[] = [];
afterEach(async () => {
  await Promise.all(managers.splice(0).map((manager) => manager.close()));
  mocks.args = [];
  mocks.timestamp = '10.000000';
  mocks.signals = [];
  mocks.limit = 350;
  mocks.probe = '';
  mocks.probeArgs = [];
  mocks.holdDirectory = null;
});

describe('remux seeking', () => {
  it.skipIf(process.platform === 'win32')(
    'pauses at the buffer limit and resumes when the client catches up',
    async () => {
      const manager = new RemuxManager();
      managers.push(manager);
      const session = manager.create('u', 'p', undefined, {});
      await manager.start(session, 'http://example.test/stream', {});
      session.maxBufferBytes = 10;
      for (let i = 0; i < 3; i++)
        await writeFile(path.join(session.dir!, `seg_00000${i}.m4s`), 'abcd');
      await vi.waitFor(() => expect(mocks.signals).toContain('SIGSTOP'), {
        timeout: 2500,
      });
      expect(session.failed).toBeUndefined();
      await manager.served(session, 'seg_000000.m4s');
      await new Promise((resolve) => setTimeout(resolve, 1200));
      expect(mocks.signals).not.toContain('SIGCONT');
      await manager.served(session, 'seg_000001.m4s');
      await vi.waitFor(() => expect(mocks.signals).toContain('SIGCONT'), {
        timeout: 2500,
      });
      expect(session.failed).toBeUndefined();
    }
  );

  it.skipIf(process.platform === 'win32')(
    'pauses at 20 unconsumed segments and resumes after playback catches up',
    async () => {
      const manager = new RemuxManager();
      managers.push(manager);
      const session = manager.create('u', 'p', undefined, {});
      await manager.start(session, 'http://example.test/stream', {});
      session.seeking = true;
      const args = mocks.args[0];
      expect(
        args.slice(
          args.indexOf('-hls_list_size'),
          args.indexOf('-hls_list_size') + 2
        )
      ).toEqual(['-hls_list_size', '0']);
      for (let i = 0; i < 20; i++) {
        await writeFile(
          path.join(session.dir!, `seg_${String(i).padStart(6, '0')}.m4s`),
          'x'
        );
      }
      await vi.waitFor(() => expect(mocks.signals).toContain('SIGSTOP'), {
        timeout: 2500,
      });
      await manager.served(session, 'seg_000005.m4s');
      await new Promise((resolve) => setTimeout(resolve, 1200));
      expect(mocks.signals).not.toContain('SIGCONT');
      await manager.served(session, 'seg_000006.m4s');
      await vi.waitFor(() => expect(mocks.signals).toContain('SIGCONT'), {
        timeout: 2500,
      });
    }
  );

  it.each([5, 7, 8])(
    'probes Dolby Vision profile %i and only strips profile 7',
    async (profile) => {
      const manager = new RemuxManager();
      managers.push(manager);
      const session = manager.create('u', 'p', undefined, {});
      mocks.probe = JSON.stringify({
        format: { format_name: 'mp4' },
        streams: [
          {
            codec_type: 'video',
            codec_name: 'hevc',
            side_data_list: [
              {
                side_data_type: 'DOVI configuration record',
                dv_profile: profile,
              },
            ],
          },
          { codec_type: 'audio', codec_name: 'aac' },
        ],
      });
      const probe = await manager.probe(
        'http://example.test/stream',
        session.id
      );
      expect(mocks.probeArgs.join(' ')).toContain(
        'stream_side_data=side_data_type,dv_profile'
      );
      expect(manager.shouldRemux(probe)).toBe(profile === 7);
      await manager.start(session, 'http://example.test/stream', probe);
      expect(
        mocks.args[0].includes('dovi_rpu=strip=1,filter_units=remove_types=63')
      ).toBe(profile === 7);
    }
  );

  it('copy-remuxes AV1 without applying HEVC tags or filters', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    const probe = {
      format: { format_name: 'matroska' },
      streams: [{ codec_type: 'video', codec_name: 'av1' }],
    };
    expect(manager.shouldRemux(probe)).toBe(true);
    await manager.start(session, 'http://example.test/stream', probe);
    expect(mocks.args[0]).toContain('copy');
    expect(mocks.args[0]).not.toContain('hvc1');
    expect(mocks.args[0]).not.toContain('-bsf:v');
  });

  it('selects English audio and transcodes the selected codec when needed', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      format: { format_name: 'matroska', duration: '60' },
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'hevc' },
        { index: 1, codec_type: 'audio', codec_name: 'aac' },
        {
          index: 2,
          codec_type: 'audio',
          codec_name: 'dts',
          tags: { language: 'eng' },
        },
      ],
    });
    expect(mocks.args[0]).toContain('0:2?');
    expect(mocks.args[0]).toContain('hvc1');
    expect(mocks.args[0]).toContain('384k');
    expect(mocks.args[0]).not.toContain('-af');
    expect(mocks.args[0]).not.toContain('-noaccurate_seek');
    expect(mocks.args[0]).toContain('-avoid_negative_ts');
    expect(
      mocks.args[0].slice(
        mocks.args[0].indexOf('-readrate'),
        mocks.args[0].indexOf('-readrate') + 2
      )
    ).toEqual(['-readrate', '4']);
  });

  it('restarts at the requested time and reports the measured keyframe', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      format: { format_name: 'matroska', duration: '60' },
      streams: [
        { codec_type: 'video', codec_name: 'h264' },
        { codec_type: 'audio', codec_name: 'dts' },
      ],
    });
    const oldDir = session.dir;
    const seek = manager.seek(session, 15);
    await vi.waitFor(() => {
      expect(session.dir).toBeDefined();
      expect(session.dir).not.toBe(oldDir);
    });
    await writeFile(path.join(session.dir!, 'init.mp4'), 'init');
    await writeFile(path.join(session.dir!, 'seg_000000.m4s'), 'segment');
    await expect(seek).resolves.toBe(10);
    expect(session.generation).toBe(1);
    expect(session.startOffset).toBe(10);
    expect(mocks.args[1]).toContain('-copyts');
    const input = mocks.args[1].indexOf('-i');
    expect(mocks.args[1].indexOf('-probesize')).toBeLessThan(input);
    expect(mocks.args[1].indexOf('-analyzeduration')).toBeLessThan(input);
    expect(mocks.args[1]).toContain('5000000');
    expect(mocks.args[1][mocks.args[1].indexOf('-hls_time') + 1]).toBe('1');
    expect(mocks.args[1]).not.toContain('-af');
    expect(mocks.args[1][mocks.args[1].indexOf('-ss') - 1]).toBe(
      '-noaccurate_seek'
    );
    expect(
      mocks.args[1].slice(
        mocks.args[1].indexOf('-ss'),
        mocks.args[1].indexOf('-ss') + 2
      )
    ).toEqual(['-ss', '15']);
  });

  it('rejects invalid and overlapping seeks', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      format: { duration: '60' },
    });

    await expect(manager.seek(session, 60)).rejects.toThrow(
      'Invalid remux seek position'
    );
    session.seeking = true;
    await expect(manager.seek(session, 15)).rejects.toThrow(
      'Remux seek already in progress'
    );
    session.seeking = false;
  });

  it('maps a restart at zero to the beginning of the source timeline', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      format: { duration: '60' },
    });
    const oldDir = session.dir;
    const seek = manager.seek(session, 0);
    await vi.waitFor(() => {
      expect(session.dir).toBeDefined();
      expect(session.dir).not.toBe(oldDir);
    });
    await writeFile(path.join(session.dir!, 'seg_000000.m4s'), 'segment');
    await expect(seek).resolves.toBe(0);
    expect(session.startOffset).toBe(0);
  });

  it('cleans up a directory created while the manager is shutting down', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    let release!: () => void;
    let created = '';
    mocks.holdDirectory = (dir) => {
      created = dir;
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    const starting = manager.start(session, 'http://example.test/stream', {});
    await vi.waitFor(() => expect(created).not.toBe(''));
    const closing = manager.close();
    release();
    await expect(starting).rejects.toThrow('Remux session expired');
    await closing;
    await expect(access(created)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(mocks.args).toHaveLength(0);
  });

  it('fails explicitly when the copied timestamp cannot be measured', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      format: { duration: '60' },
    });
    const oldDir = session.dir;
    mocks.timestamp = 'N/A';
    const seek = manager.seek(session, 15);
    await vi.waitFor(() => {
      expect(session.dir).toBeDefined();
      expect(session.dir).not.toBe(oldDir);
    });
    await writeFile(path.join(session.dir!, 'init.mp4'), 'init');
    await writeFile(path.join(session.dir!, 'seg_000000.m4s'), 'segment');
    await expect(seek).rejects.toThrow('Invalid remux start timestamp');
    expect(session.failed).toBe('Remux seek failed');
    expect(session.dir).toBeUndefined();
  });
});
