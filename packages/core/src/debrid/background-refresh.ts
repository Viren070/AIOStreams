const FAILURE_BACKOFF_MS = 60_000;
const MAX_BACKOFF_ENTRIES = 10_000;

/** One library refresh per key at a time, backing off after a failure. */
export class BackgroundRefresh {
  private readonly inflight = new Set<string>();
  private readonly backoffUntil = new Map<string, number>();

  /** Whether a refresh for `key` would start now. */
  public shouldStart(key: string): boolean {
    if (this.inflight.has(key)) return false;
    const until = this.backoffUntil.get(key);
    if (until !== undefined) {
      if (until > Date.now()) return false;
      this.backoffUntil.delete(key);
    }
    return true;
  }

  /** Runs `fn` unless a refresh for `key` is in flight or backing off. */
  public async run(key: string, fn: () => Promise<unknown>): Promise<void> {
    if (!this.shouldStart(key)) return;
    this.inflight.add(key);
    try {
      await fn();
      this.backoffUntil.delete(key);
    } catch (err) {
      if (this.backoffUntil.size >= MAX_BACKOFF_ENTRIES) {
        this.backoffUntil.delete(this.backoffUntil.keys().next().value!);
      }
      this.backoffUntil.set(key, Date.now() + FAILURE_BACKOFF_MS);
      throw err;
    } finally {
      this.inflight.delete(key);
    }
  }
}
