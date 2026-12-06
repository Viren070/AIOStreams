import { describe, expect, it, vi } from 'vitest';

const freeBytes = vi.hoisted(() => new Map<string, number>());
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
  statfs: async (directory: string) => {
    const available = freeBytes.get(directory) ?? 0;
    if (available < 0) throw new Error('Filesystem unavailable');
    return { bsize: 1, bavail: available };
  },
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
    ).resolves.toEqual({ root: '/tmp/aiostreams-remux', maxBytes: 200 * MiB });
    freeBytes.set('/shm', 400 * MiB);
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory)
    ).resolves.toEqual({ root: '/shm/aiostreams-remux', maxBytes: 200 * MiB });
  });

  it('clamps the buffer to available memory and falls back to available storage', async () => {
    freeBytes.set('/shm', 64 * MiB);
    freeBytes.set('/tmp', 150 * MiB);
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, 120 * MiB)
    ).resolves.toEqual({ root: '/tmp/aiostreams-remux', maxBytes: 78 * MiB });
    await expect(
      selectRemuxStorage(['/shm', '/tmp'], 200 * MiB, memory)
    ).resolves.toEqual({ root: '/tmp/aiostreams-remux', maxBytes: 97.5 * MiB });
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
    ).resolves.toEqual({ root: '/tmp/aiostreams-remux', maxBytes: 200 * MiB });
  });
});

await remuxManager.close();
