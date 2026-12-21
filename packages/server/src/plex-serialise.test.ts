import { describe, expect, it } from 'vitest';
import { serialise } from './plex-serialise.js';

const options = { ttl: 1_000, timeout: 5_000 };

describe('serialising Plex updates across replicas', () => {
  it('runs the callback again when the lock only handed back a holder result', async () => {
    let ran = 0;
    let attempts = 0;
    const lock = {
      async withLock<T>(_key: string, fn: () => Promise<T>) {
        attempts++;
        // The first answer is the holder's; the callback never ran here.
        if (attempts === 1) return { result: true as T, cached: true };
        return { result: await fn(), cached: false };
      },
    };
    await serialise(lock, 'k', async () => void ran++, options);
    expect(ran).toBe(1);
    expect(attempts).toBe(2);
  });

  it('asks for a lock that never runs the callback outside it', async () => {
    const seen: unknown[] = [];
    const lock = {
      async withLock<T>(
        _key: string,
        fn: () => Promise<T>,
        given: { exclusive: boolean }
      ) {
        seen.push(given.exclusive);
        return { result: await fn(), cached: false };
      },
    };
    await serialise(lock, 'k', async () => {}, options);
    expect(seen).toEqual([true]);
  });

  it('retries after the lock holder failed instead of skipping its own run', async () => {
    let ran = 0;
    let attempts = 0;
    const lock = {
      async withLock<T>(_key: string, fn: () => Promise<T>) {
        attempts++;
        // Waiters are rejected with the holder's error; this callback never ran.
        if (attempts === 1) throw new Error('holder failed');
        return { result: await fn(), cached: false };
      },
    };
    await serialise(lock, 'k', async () => void ran++, options);
    expect(ran).toBe(1);
    expect(attempts).toBe(2);
  });

  it('does not run again when the lock failed after the callback succeeded', async () => {
    let ran = 0;
    const lock = {
      async withLock<T>(_key: string, fn: () => Promise<T>): Promise<never> {
        await fn();
        // Releasing the lock or publishing the result failed.
        throw new Error('redis disconnected');
      },
    };
    await serialise(lock, 'k', async () => void ran++, options);
    expect(ran).toBe(1);
  });

  it('propagates a failure of its own callback', async () => {
    const lock = {
      async withLock<T>(_key: string, fn: () => Promise<T>) {
        return { result: await fn(), cached: false };
      },
    };
    await expect(
      serialise(
        lock,
        'k',
        async () => {
          throw new Error('Plex refused');
        },
        options
      )
    ).rejects.toThrow('Plex refused');
  });

  it('gives up when the lock never lets this replica run', async () => {
    const lock = {
      async withLock<T>() {
        return { result: true as T, cached: true };
      },
    };
    await expect(
      serialise(lock, 'k', async () => {}, { ttl: 1_000, timeout: 300 })
    ).rejects.toThrow('Timed out');
  });
});
