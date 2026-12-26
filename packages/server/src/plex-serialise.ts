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
 * callback, and rejects a waiter with the holder's error. Neither says
 * anything about this replica's own work, so both are waited out and the lock
 * is taken again until `run` has executed here. Only a failure of `run` itself
 * ends the wait.
 */
export async function serialise(
  lock: Lock,
  key: string,
  run: () => Promise<void>,
  { ttl, timeout }: { ttl: number; timeout: number }
) {
  const deadline = Date.now() + timeout;
  let lastError: unknown;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0)
      throw new Error(`Timed out waiting to run ${key}.`, {
        cause: lastError,
      });
    const own = { done: false, failed: false, error: undefined as unknown };
    try {
      const { cached } = await lock.withLock(
        key,
        async () => {
          try {
            await run();
          } catch (error) {
            own.failed = true;
            own.error = error;
            throw error;
          }
          own.done = true;
          // A lock that stores no result never releases the waiters that follow.
          return true;
        },
        { ttl, timeout: remaining, exclusive: true }
      );
      if (!cached) return;
    } catch (error) {
      if (own.failed) throw own.error;
      // The callback finished here; a lock layer that failed afterwards, while
      // releasing or publishing, must not make it run twice.
      if (own.done) return;
      lastError = error;
    }
    // The holder's result stays readable for a moment after it finishes.
    await sleep(Math.min(250, remaining));
  }
}
