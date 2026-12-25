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
    fetch(key, produce) {
      const running = inFlight.get(key);
      if (running) return running;
      // Registered before the lookup: callers arriving while it is pending join
      // this run instead of each looking up and producing on their own.
      const run = store
        .getAsync(key)
        .then(async (stored) => {
          if (stored !== undefined) return stored;
          const value = await produce();
          store.set(key, value);
          return value;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, run);
      return run;
    },
  };
}
