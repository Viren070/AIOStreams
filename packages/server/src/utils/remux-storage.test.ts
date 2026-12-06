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

import { remuxManager, selectRemuxRoot } from './remuxer.js';

describe('remux storage selection', () => {
  it('prefers shared memory only when enough space is available', async () => {
    freeBytes.set('/shm', 64);
    freeBytes.set('/tmp', 500);
    await expect(selectRemuxRoot(['/shm', '/tmp'], 350)).resolves.toBe(
      '/tmp/aiostreams-remux'
    );
    freeBytes.set('/shm', 350);
    await expect(selectRemuxRoot(['/shm', '/tmp'], 350)).resolves.toBe(
      '/shm/aiostreams-remux'
    );
  });

  it('rejects startup when neither filesystem has sufficient capacity', async () => {
    freeBytes.set('/shm', 64);
    freeBytes.set('/tmp', 100);
    await expect(selectRemuxRoot(['/shm', '/tmp'], 350)).rejects.toThrow(
      'Insufficient free space'
    );
  });

  it('tries temporary storage when shared memory cannot be inspected', async () => {
    freeBytes.set('/shm', -1);
    freeBytes.set('/tmp', 500);
    await expect(selectRemuxRoot(['/shm', '/tmp'], 350)).resolves.toBe(
      '/tmp/aiostreams-remux'
    );
  });
});

await remuxManager.close();
