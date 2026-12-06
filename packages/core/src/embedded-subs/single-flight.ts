/** The part of a cache this module needs: read a key, store a key. */
export interface KeyValueStore<V> {
  getAsync(key: string): Promise<V | undefined>;
  set(key: string, value: V): void;
}

export interface SingleFlightCache<V> {
  /**
   * The stored value for `key`, else the result of `produce`, which is stored
   * on success. Concurrent callers for one key share a single `produce` run;
   * a failure rejects and stores nothing.
   */
  fetch(key: string, produce: () => Promise<V>): Promise<V>;
}

export function singleFlight<V>(store: KeyValueStore<V>): SingleFlightCache<V> {
  const inFlight = new Map<string, Promise<V>>();
  return {
    async fetch(key, produce) {
      const stored = await store.getAsync(key);
      if (stored !== undefined) return stored;
      const running = inFlight.get(key);
      if (running) return running;
      const run = produce()
        .then((value) => {
          store.set(key, value);
          return value;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, run);
      return run;
    },
  };
}
