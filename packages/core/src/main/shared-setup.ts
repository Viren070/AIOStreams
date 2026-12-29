import { Cache } from '../utils/cache.js';
import type { AddonSetup } from './types.js';

const FRESH_MS = 30_000;
const TTL_SECONDS = 300;
const INCOMPLETE_TTL_SECONDS = 5;

interface HeldSetup {
  setup: AddonSetup;
  staleAt: number;
}

const setups = Cache.getInstance<string, HeldSetup>(
  'addon-setup',
  500,
  'memory',
  { clone: false }
);
const resolving = new Map<string, Promise<AddonSetup>>();

function hold(
  key: string,
  resolve: () => Promise<AddonSetup>
): Promise<AddonSetup> {
  let pending = resolving.get(key);
  if (!pending) {
    pending = resolve()
      .then(async (setup) => {
        const complete = Object.values(setup.manifests).every(Boolean);
        await setups.set(
          key,
          { setup, staleAt: Date.now() + FRESH_MS },
          complete ? TTL_SECONDS : INCOMPLETE_TTL_SECONDS
        );
        return setup;
      })
      .finally(() => resolving.delete(key));
    resolving.set(key, pending);
  }
  return pending;
}

/** Shared by every engine given the key: copy before changing anything. */
export async function sharedSetup(
  key: string,
  resolve: () => Promise<AddonSetup>
): Promise<AddonSetup> {
  const held = await setups.get(key);
  if (!held) return hold(key, resolve);
  if (Date.now() >= held.staleAt)
    void hold(key, resolve).catch(() => undefined);
  return held.setup;
}
