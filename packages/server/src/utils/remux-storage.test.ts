import { describe, expect, it, vi } from 'vitest';

const freeBytes = vi.hoisted(() => new Map<string, number>());
const devices = vi.hoisted(() => new Map<string, number>());
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
  statfs: async (directory: string) => {
    const available = freeBytes.get(directory) ?? 0;
    if (available < 0) throw new Error('Filesystem unavailable');
    return { bsize: 1, bavail: available };
  },
  stat: async (directory: string) => ({ dev: devices.get(directory) ?? 1 }),
}));
vi.mock('@aiostreams/core', () => ({
  appConfig: { bootstrap: {} },
  createLogger: () => ({ error: vi.fn(), warn: vi.fn() }),
}));

import { remuxManager, selectRemuxStorage } from './remuxer.js';

const MiB = 1024 * 1024;
const memory = 1024 * MiB;

describe('remux storage selection', () => {
  it('prefers shared memory only when enough space is available', async () => {
    freeBytes.set('/shm', 64 * MiB);
    freeBytes.set('/tmp', 500 * MiB);
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory)
    ).resolves.toEqual({
      root: '/tmp/aiostreams-remux',
      maxBytes: 200 * MiB,
      device: 1,
    });
    freeBytes.set('/shm', 400 * MiB);
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory)
    ).resolves.toEqual({
      root: '/shm/aiostreams-remux',
      maxBytes: 200 * MiB,
      device: 1,
    });
  });

  it('clamps the buffer to available memory and falls back to available storage', async () => {
    freeBytes.set('/shm', 64 * MiB);
    freeBytes.set('/tmp', 150 * MiB);
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, 120 * MiB)
    ).resolves.toEqual({
      root: '/tmp/aiostreams-remux',
      maxBytes: 78 * MiB,
      device: 1,
    });
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory)
    ).resolves.toEqual({
      root: '/tmp/aiostreams-remux',
      maxBytes: 97.5 * MiB,
      device: 1,
    });
  });

  it('rejects startup when memory or both filesystems are below the safety floor', async () => {
    freeBytes.set('/shm', 47 * MiB);
    freeBytes.set('/tmp', 47 * MiB);
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory)
    ).rejects.toThrow('Insufficient free space');
    freeBytes.set('/tmp', 500 * MiB);
    await expect(
      selectRemuxStorage(['/tmp'], 200 * MiB, 70 * MiB)
    ).rejects.toThrow('Insufficient available memory');
  });

  it('tries temporary storage when shared memory cannot be inspected', async () => {
    freeBytes.set('/shm', -1);
    freeBytes.set('/tmp', 500 * MiB);
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory)
    ).resolves.toEqual({
      root: '/tmp/aiostreams-remux',
      maxBytes: 200 * MiB,
      device: 1,
    });
  });

  it('reserves atomically across concurrent starts and filesystem aliases', async () => {
    freeBytes.set('/shm', 150 * MiB);
    freeBytes.set('/tmp', 150 * MiB);
    devices.set('/shm', 1);
    devices.set('/tmp', 1);
    const pools = new Map<number, { limit: number; reserved: number }>();
    const results = await Promise.allSettled([
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory, pools),
      selectRemuxStorage(['/tmp', '/shm'], 200 * MiB, memory, pools),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled')
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected')
    ).toHaveLength(1);
    expect(pools.get(1)).toEqual({ limit: 97.5 * MiB, reserved: 97.5 * MiB });
  });

  it('uses separate pools for separate filesystems and accounts for free space only once', async () => {
    freeBytes.set('/shm', 400 * MiB);
    freeBytes.set('/tmp', 400 * MiB);
    devices.set('/shm', 1);
    devices.set('/tmp', 2);
    const pools = new Map<number, { limit: number; reserved: number }>();
    await selectRemuxStorage(['/shm'], 100 * MiB, memory, pools);
    freeBytes.set('/shm', 300 * MiB);
    const second = await selectRemuxStorage(['/shm'], 200 * MiB, memory, pools);
    expect(second.maxBytes).toBe(160 * MiB);
    const other = await selectRemuxStorage(['/tmp'], 200 * MiB, memory, pools);
    expect(other.device).toBe(2);
    expect(other.maxBytes).toBe(200 * MiB);
  });
});

await remuxManager.close();
