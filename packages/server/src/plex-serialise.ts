import { setTimeout as sleep } from 'node:timers/promises';

type Lock = {
  withLock<T>(
    key: string,
    fn: () => Promise<T>,
    options: { ttl: number; timeout: number; exclusive: boolean }
  ): Promise<{ result: T; cached: boolean }>;
};

/**
 * Run `run` on this replica, one replica at a time across the cluster.
 *
 * `withLock` hands a waiter the holder's result instead of running its
 * callback. That outcome says nothing about this replica's own work, so a
 * cached answer is waited out and the lock taken again until `run` has
 * executed here.
 */
export async function serialise(
  lock: Lock,
  key: string,
  run: () => Promise<void>,
  { ttl, timeout }: { ttl: number; timeout: number }
) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(`Timed out waiting to run ${key}.`);
    const { cached } = await lock.withLock(
      key,
      async () => {
        await run();
        // A lock that stores no result never releases the waiters that follow.
        return true;
      },
      { ttl, timeout: remaining, exclusive: true }
    );
    if (!cached) return;
    // The holder's result stays readable for a moment after it finishes.
    await sleep(Math.min(250, remaining));
  }
}
