import { afterEach, describe, expect, it, vi } from 'vitest';
import { access, truncate, writeFile } from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import os from 'node:os';
import path from 'node:path';

const mocks = vi.hoisted(() => ({
  args: [] as string[][],
  timestamp: '10.000000',
  signals: [] as string[],
  limit: 350,
  probe: '',
  probeArgs: [] as string[],
  holdDirectory: null as null | ((dir: string) => Promise<void>),
  freeSpace: null as number | null,
  rejectRoot: false,
  failRemoval: null as string | null,
  holdRemoval: null as null | ((dir: string) => Promise<void>),
  holdStat: null as null | ((file: string) => Promise<void>),
  warn: vi.fn(),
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
    readFile: async (file: string, encoding: 'utf8') =>
      file === '/proc/meminfo'
        ? 'MemAvailable: 1048576 kB\n'
        : fs.readFile(file, encoding),
    statfs: async (...args: Parameters<typeof fs.statfs>) =>
      mocks.freeSpace === null
        ? fs.statfs(...args)
        : { bsize: 1, bavail: mocks.freeSpace },
    stat: async (file: string) => {
      const result = await fs.stat(file);
      if (
        mocks.freeSpace !== null &&
        (file === '/dev/shm' || file === os.tmpdir())
      )
        result.dev = 42;
      if (mocks.holdStat) await mocks.holdStat(file);
      return result;
    },
    rm: async (...args: Parameters<typeof fs.rm>) => {
      if (mocks.holdRemoval) await mocks.holdRemoval(String(args[0]));
      if (String(args[0]) === mocks.failRemoval)
        throw new Error('Simulated removal failure');
      return fs.rm(...args);
    },
    lstat: async (file: string) => {
      const result = await fs.lstat(file);
      if (mocks.freeSpace !== null && file.endsWith('/aiostreams-remux'))
        result.dev = 42;
      if (mocks.rejectRoot && file.endsWith('/aiostreams-remux'))
        result.mode |= 0o077;
      return result;
    },
    mkdtemp: async (...args: Parameters<typeof fs.mkdtemp>) => {
      const dir = await fs.mkdtemp(...args);
      const hold = mocks.holdDirectory;
      mocks.holdDirectory = null;
      if (hold) await hold(dir);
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
  createLogger: () => ({ error: vi.fn(), warn: mocks.warn }),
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
        stderr: new PassThrough(),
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
  mocks.failRemoval = null;
  mocks.holdRemoval = null;
  mocks.holdStat = null;
  await Promise.all(managers.splice(0).map((manager) => manager.close()));
  mocks.args = [];
  mocks.timestamp = '10.000000';
  mocks.signals = [];
  mocks.limit = 350;
  mocks.probe = '';
  mocks.probeArgs = [];
  mocks.holdDirectory = null;
  mocks.freeSpace = null;
  mocks.rejectRoot = false;
  mocks.warn.mockClear();
});

describe('remux seeking', () => {
  it('logs bounded, redacted stderr after a failed process closes', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    const url = 'http://example.test/stream?token=secret';
    await manager.start(session, url, {});
    const child = session.process!;
    child.stderr!.emit('data', `${'x'.repeat(9000)}\nold error\n`);
    child.emit('exit', 1, null);
    child.stderr!.emit(
      'data',
      `Could not open ${url}\nsession ${session.id}\n`
    );
    child.emit('close', 1, null);
    expect(mocks.warn).toHaveBeenCalledWith(
      {
        code: 1,
        signal: null,
        stderr: 'old error\nCould not open [redacted-url]\nsession [redacted]',
      },
      'Remux process exited'
    );
    expect(session.failed).toBe('FFmpeg exited (1)');
  });

  it.each([
    ['http://example.test/stream', true],
    ['https://example.test/stream', true],
    ['/tmp/movie.mkv', false],
    ['file:///tmp/movie.mkv', false],
  ])('configures HTTP reconnect options for %s', async (url, http) => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, url, {});
    const args = mocks.args[0];
    const input = args.indexOf('-i');
    for (const [option, value] of [
      ['-reconnect', '1'],
      ['-reconnect_streamed', '1'],
      ['-reconnect_delay_max', '2'],
    ]) {
      const index = args.indexOf(option);
      if (http) {
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(input);
        expect(args[index + 1]).toBe(value);
      } else {
        expect(index).toBe(-1);
      }
    }
    expect(args.includes('-headers')).toBe(http);
  });

  it.skipIf(process.platform === 'win32')(
    'pauses at the buffer limit and resumes when the client catches up',
    async () => {
      const manager = new RemuxManager();
      managers.push(manager);
      const session = manager.create('u', 'p', undefined, {});
      await manager.start(session, 'http://example.test/stream', {});
      session.storage!.maxBytes = 10;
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

  it('releases filesystem reservations after sessions stop', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    mocks.freeSpace = 150 * 1024 * 1024;
    const first = manager.create('u', 'p', undefined, {});
    const second = manager.create('u', 'p', undefined, {});
    await manager.start(first, 'http://example.test/stream', {});
    await expect(
      manager.start(second, 'http://example.test/stream', {})
    ).rejects.toThrow('Insufficient free space');
    await manager.remove(first.id);
    await expect(
      manager.start(second, 'http://example.test/stream', {})
    ).resolves.toBeUndefined();
  });

  it('retries failed cleanup without releasing its reservation early', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    mocks.freeSpace = 150 * 1024 * 1024;
    const first = manager.create('u', 'p', undefined, {});
    await manager.start(first, 'http://example.test/stream', {});
    const dir = first.dir!;
    mocks.failRemoval = dir;
    await expect(manager.remove(first.id)).rejects.toThrow(
      'Simulated removal failure'
    );
    await expect(access(dir)).resolves.toBeUndefined();
    const second = manager.create('u', 'p', undefined, {});
    await expect(
      manager.start(second, 'http://example.test/stream', {})
    ).rejects.toThrow('Insufficient free space');
    mocks.failRemoval = null;
    await vi.waitFor(
      async () => {
        await expect(access(dir)).rejects.toMatchObject({ code: 'ENOENT' });
      },
      { timeout: 2500 }
    );
    await expect(
      manager.start(second, 'http://example.test/stream', {})
    ).resolves.toBeUndefined();
  });

  it('keeps retrying failed cleanup after close reports an error', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {});
    const dir = session.dir!;
    mocks.failRemoval = dir;
    await expect(manager.close()).rejects.toThrow('Remux cleanup failed');
    await expect(access(dir)).resolves.toBeUndefined();
    mocks.failRemoval = null;
    await vi.waitFor(
      async () => {
        await expect(access(dir)).rejects.toMatchObject({ code: 'ENOENT' });
      },
      { timeout: 2500 }
    );
    await expect(manager.close()).resolves.toBeUndefined();
  });

  it('keeps ownership when close overlaps an in-flight removal', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {});
    const dir = session.dir!;
    let release!: () => void;
    let waiting = false;
    mocks.failRemoval = dir;
    mocks.holdRemoval = async (target) => {
      if (target !== dir) return;
      mocks.holdRemoval = null;
      waiting = true;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    const removal = manager.remove(session.id);
    await vi.waitFor(() => expect(waiting).toBe(true));
    const closing = manager.close();
    release();
    await expect(removal).rejects.toThrow('Simulated removal failure');
    await expect(closing).rejects.toThrow('Remux cleanup failed');
    mocks.failRemoval = null;
    await vi.waitFor(
      async () => {
        await expect(access(dir)).rejects.toMatchObject({ code: 'ENOENT' });
      },
      { timeout: 2500 }
    );
  });

  it('holds a starting session reservation until its directory is cleaned', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    mocks.freeSpace = 150 * 1024 * 1024;
    let release!: () => void;
    let created = '';
    mocks.holdDirectory = (dir) => {
      created = dir;
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    const first = manager.create('u', 'p', undefined, {});
    const starting = manager.start(first, 'http://example.test/stream', {});
    await vi.waitFor(() => expect(created).not.toBe(''));
    const removal = manager.remove(first.id);
    const second = manager.create('u', 'p', undefined, {});
    try {
      await expect(
        manager.start(second, 'http://example.test/stream', {})
      ).rejects.toThrow('Insufficient free space');
    } finally {
      release();
    }
    await expect(starting).rejects.toThrow('Remux session expired');
    await removal;
    await expect(access(created)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(
      manager.start(second, 'http://example.test/stream', {})
    ).resolves.toBeUndefined();
  });

  it('releases reservations when startup fails', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    mocks.freeSpace = 150 * 1024 * 1024;
    mocks.rejectRoot = true;
    const first = manager.create('u', 'p', undefined, {});
    await expect(
      manager.start(first, 'http://example.test/stream', {})
    ).rejects.toThrow('Remux directory must be private');
    mocks.rejectRoot = false;
    const second = manager.create('u', 'p', undefined, {});
    await expect(
      manager.start(second, 'http://example.test/stream', {})
    ).resolves.toBeUndefined();
  });

  it.skipIf(process.platform === 'win32')(
    'pauses and resumes using shared filesystem output including retained segments',
    async () => {
      const manager = new RemuxManager();
      managers.push(manager);
      mocks.freeSpace = 400 * 1024 * 1024;
      mocks.limit = 100;
      const first = manager.create('u', 'p', undefined, {});
      const second = manager.create('u', 'p', undefined, {});
      await manager.start(first, 'http://example.test/stream', {});
      await manager.start(second, 'http://example.test/stream', {});
      expect(first.storage!.device).toBe(second.storage!.device);
      mocks.limit = 350;
      for (const session of [first, second]) {
        session.servedThrough = 0;
        const retained = path.join(session.dir!, 'seg_000000.m4s');
        await writeFile(retained, '');
        await truncate(retained, 140 * 1024 * 1024);
        await writeFile(path.join(session.dir!, 'seg_000001.m4s'), 'next');
      }
      await vi.waitFor(
        () =>
          expect(mocks.signals.filter((s) => s === 'SIGSTOP')).toHaveLength(2),
        {
          timeout: 2500,
        }
      );
      await manager.remove(first.id);
      await vi.waitFor(() => expect(mocks.signals).toContain('SIGCONT'), {
        timeout: 2500,
      });
    }
  );

  it.skipIf(process.platform === 'win32')(
    'counts pending cleanup bytes when pausing and resumes after removal',
    async () => {
      const manager = new RemuxManager();
      managers.push(manager);
      mocks.freeSpace = 400 * 1024 * 1024;
      mocks.limit = 100;
      const removed = manager.create('u', 'p', undefined, {});
      const active = manager.create('u', 'p', undefined, {});
      await manager.start(removed, 'http://example.test/stream', {});
      await manager.start(active, 'http://example.test/stream', {});
      mocks.limit = 350;
      const oldFile = path.join(removed.dir!, 'seg_000000.m4s');
      await writeFile(oldFile, '');
      await truncate(oldFile, 175 * 1024 * 1024);
      const retained = path.join(active.dir!, 'seg_000000.m4s');
      await writeFile(retained, '');
      await truncate(retained, 100 * 1024 * 1024);
      await writeFile(path.join(active.dir!, 'seg_000001.m4s'), 'next');
      active.servedThrough = 0;
      mocks.failRemoval = removed.dir!;
      await expect(manager.remove(removed.id)).rejects.toThrow(
        'Simulated removal failure'
      );
      await vi.waitFor(() => expect(mocks.signals).toContain('SIGSTOP'), {
        timeout: 2500,
      });
      expect(active.failed).toBeUndefined();
      mocks.failRemoval = null;
      await vi.waitFor(() => expect(mocks.signals).toContain('SIGCONT'), {
        timeout: 2500,
      });
      expect(active.failed).toBeUndefined();
    }
  );

  it('counts pending cleanup bytes in filesystem safety stops', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    mocks.freeSpace = 400 * 1024 * 1024;
    mocks.limit = 100;
    const removed = manager.create('u', 'p', undefined, {});
    const active = manager.create('u', 'p', undefined, {});
    await manager.start(removed, 'http://example.test/stream', {});
    await manager.start(active, 'http://example.test/stream', {});
    mocks.limit = 350;
    for (const session of [removed, active]) {
      const file = path.join(session.dir!, 'seg_000000.m4s');
      await writeFile(file, '');
      await truncate(file, 175 * 1024 * 1024);
    }
    mocks.failRemoval = removed.dir!;
    await expect(manager.remove(removed.id)).rejects.toThrow(
      'Simulated removal failure'
    );
    await vi.waitFor(
      () => expect(active.failed).toBe('Remux buffer limit exceeded'),
      { timeout: 2500 }
    );
    expect(removed.failed).toBeUndefined();
  });

  it('stops a session if combined output exceeds the filesystem safety threshold', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    mocks.freeSpace = 400 * 1024 * 1024;
    mocks.limit = 100;
    const first = manager.create('u', 'p', undefined, {});
    const second = manager.create('u', 'p', undefined, {});
    await manager.start(first, 'http://example.test/stream', {});
    await manager.start(second, 'http://example.test/stream', {});
    mocks.limit = 350;
    for (const session of [first, second]) {
      const segment = path.join(session.dir!, 'seg_000000.m4s');
      await writeFile(segment, '');
      await truncate(segment, 175 * 1024 * 1024);
    }
    await vi.waitFor(
      () =>
        expect(
          [first, second].filter((session) => session.failed)
        ).toHaveLength(1),
      { timeout: 2500 }
    );
    expect([first.failed, second.failed]).toContain(
      'Remux buffer limit exceeded'
    );
  });

  it('excludes sessions removed while scanning filesystem usage', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    mocks.freeSpace = 400 * 1024 * 1024;
    mocks.limit = 100;
    const first = manager.create('u', 'p', undefined, {});
    const second = manager.create('u', 'p', undefined, {});
    await manager.start(first, 'http://example.test/stream', {});
    await manager.start(second, 'http://example.test/stream', {});
    mocks.limit = 350;
    for (const session of [first, second]) {
      const segment = path.join(session.dir!, 'seg_000000.m4s');
      await writeFile(segment, '');
      await truncate(segment, 175 * 1024 * 1024);
    }
    let release!: () => void;
    let waiting = false;
    const target = path.join(second.dir!, 'seg_000000.m4s');
    mocks.holdStat = async (file) => {
      if (file !== target) return;
      mocks.holdStat = null;
      waiting = true;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    await vi.waitFor(() => expect(waiting).toBe(true), { timeout: 2500 });
    await manager.remove(first.id);
    release();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(second.failed).toBeUndefined();
    expect(mocks.signals.filter((signal) => signal === 'SIGKILL')).toHaveLength(
      1
    );
    await expect(access(second.dir!)).resolves.toBeUndefined();
  });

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
          { index: 1, codec_type: 'audio', codec_name: 'aac' },
        ],
      });
      const probe = await manager.probe(
        'http://example.test/stream',
        session.id
      );
      expect(mocks.probeArgs.join(' ')).toContain(
        'stream_side_data=side_data_type,dv_profile'
      );
      expect(mocks.probeArgs).toContain('512k');
      expect(mocks.probeArgs).toContain('500000');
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
    expect(mocks.args[0][mocks.args[0].indexOf('-probesize') + 1]).toBe('512k');
    expect(mocks.args[0][mocks.args[0].indexOf('-analyzeduration') + 1]).toBe(
      '500000'
    );
    expect(mocks.args[0][mocks.args[0].indexOf('-hls_time') + 1]).toBe('2');
    expect(mocks.args[0]).not.toContain('+nobuffer');
    expect(
      mocks.args[0].slice(
        mocks.args[0].indexOf('-readrate'),
        mocks.args[0].indexOf('-readrate') + 2
      )
    ).toEqual(['-readrate', '4']);
  });

  it('prefers a compatible non-commentary track in the selected language', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    mocks.probe = JSON.stringify({
      format: { format_name: 'matroska' },
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'h264' },
        {
          index: 1,
          codec_type: 'audio',
          codec_name: 'dts',
          tags: { language: 'eng' },
          disposition: { default: 1 },
        },
        {
          index: 2,
          codec_type: 'audio',
          codec_name: 'aac',
          tags: { language: 'eng', title: 'Director Commentary' },
        },
        {
          index: 3,
          codec_type: 'audio',
          codec_name: 'ac3',
          tags: { language: 'en' },
          disposition: { comment: 1 },
        },
        {
          index: 4,
          codec_type: 'audio',
          codec_name: 'eac3',
          tags: { language: 'eng' },
        },
        {
          index: 5,
          codec_type: 'audio',
          codec_name: 'aac',
          tags: { language: 'fra' },
        },
      ],
    });
    const probe = await manager.probe('http://example.test/stream', session.id);
    expect(mocks.probeArgs.join(' ')).toContain('stream_tags=language,title');
    expect(mocks.probeArgs.join(' ')).toContain(
      'stream_disposition=default,comment'
    );
    await manager.start(session, 'http://example.test/stream', probe);
    expect(mocks.args[0]).toContain('0:4?');
    expect(
      mocks.args[0].slice(
        mocks.args[0].indexOf('-c:a'),
        mocks.args[0].indexOf('-c:a') + 2
      )
    ).toEqual(['-c:a', 'copy']);
  });

  it('transcodes the preferred language rather than switching languages or using commentary', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'h264' },
        {
          index: 1,
          codec_type: 'audio',
          codec_name: 'dts',
          tags: { language: 'eng' },
        },
        {
          index: 2,
          codec_type: 'audio',
          codec_name: 'aac',
          tags: { language: 'eng', title: 'Commentary' },
        },
        {
          index: 3,
          codec_type: 'audio',
          codec_name: 'ac3',
          tags: { language: 'fra' },
        },
      ],
    });
    expect(mocks.args[0]).toContain('0:1?');
    expect(mocks.args[0]).toContain('384k');
  });

  it('does not map audio when all tracks are commentary', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'h264' },
        {
          index: 1,
          codec_type: 'audio',
          codec_name: 'aac',
          disposition: { comment: 1 },
        },
      ],
    });
    expect(mocks.args[0]).toContain('-an');
    expect(mocks.args[0]).not.toContain('0:1?');
  });

  it('does not treat unknown audio languages as equivalent', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'h264' },
        {
          index: 1,
          codec_type: 'audio',
          codec_name: 'dts',
          disposition: { default: 1 },
        },
        { index: 2, codec_type: 'audio', codec_name: 'aac' },
      ],
    });
    expect(mocks.args[0]).toContain('0:1?');
    expect(mocks.args[0]).toContain('384k');
  });

  it('restarts at the requested time and reports the measured keyframe', async () => {
    const manager = new RemuxManager();
    managers.push(manager);
    const session = manager.create('u', 'p', undefined, {});
    await manager.start(session, 'http://example.test/stream', {
      format: { format_name: 'matroska', duration: '60' },
      streams: [
        { codec_type: 'video', codec_name: 'h264' },
        { index: 1, codec_type: 'audio', codec_name: 'dts' },
      ],
    });
    const oldDir = session.dir;
    session.highestRemovedSegment = 10;
    session.firstListedSegment = 11;
    const seek = manager.seek(session, 15);
    await vi.waitFor(() => {
      expect(session.dir).toBeDefined();
      expect(session.dir).not.toBe(oldDir);
    });
    await writeFile(path.join(session.dir!, 'init.mp4'), 'init');
    await writeFile(path.join(session.dir!, 'seg_000000.m4s'), 'segment');
    await expect(seek).resolves.toBe(10);
    expect(session.generation).toBe(1);
    expect(session.highestRemovedSegment).toBe(-1);
    expect(session.firstListedSegment).toBe(0);
    expect(session.startOffset).toBe(10);
    expect(mocks.args[1]).toContain('-copyts');
    const input = mocks.args[1].indexOf('-i');
    expect(mocks.args[1].indexOf('-probesize')).toBeLessThan(input);
    expect(mocks.args[1].indexOf('-analyzeduration')).toBeLessThan(input);
    expect(mocks.args[1]).toContain('512k');
    expect(mocks.args[1]).toContain('500000');
    expect(mocks.args[1][mocks.args[1].indexOf('-hls_time') + 1]).toBe('2');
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
