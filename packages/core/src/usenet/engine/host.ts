import { config as appConfig, subscribeToConfig } from '../../config/index.js';
import { createLogger } from '../../logging/logger.js';
import {
  engineProgram,
  onEngineMessage,
  onEngineStart,
  type EngineProgram,
  type EngineRunState,
} from '../../engine/index.js';
import { UsenetEngine, type EngineDamage } from './client.js';
import { usenetEngineConfig } from './config.js';

const logger = createLogger('usenet/engine');

interface Held {
  engine: UsenetEngine;
  /** Whether the program took the configuration last pushed. */
  configured: Promise<boolean>;
  outcome?: EngineRunState;
}

const held = new WeakMap<EngineProgram, Held>();
let last: EngineProgram | undefined;
let watching = false;
const standingListeners = new Set<
  (release: string, damage: EngineDamage) => void
>();

onEngineStart(() => void usenetEngine());

onEngineMessage((message) => {
  if (message.type !== 'usenet') return;
  const { release, damage } = message as unknown as {
    release: string;
    damage: EngineDamage;
  };
  for (const listener of standingListeners) listener(release, damage);
});

/**
 * The program's usenet engine with the providers configured; undefined while
 * the program can't run or no provider is set up.
 */
export async function usenetEngine(): Promise<UsenetEngine | undefined> {
  // Without providers the program isn't started for usenet's sake.
  if (usenetEngineConfig().providers.length === 0) return undefined;
  const program = await engineProgram();
  if (!program) return undefined;
  watchSettings();
  last = program;
  let h = held.get(program);
  if (!h) {
    const fresh: Held = {
      engine: new UsenetEngine(program),
      configured: Promise.resolve(false),
    };
    fresh.configured = configure(fresh);
    held.set(program, fresh);
    h = fresh;
  }
  return (await h.configured) ? h.engine : undefined;
}

function current(): Held | undefined {
  if (!last || last.child.exitCode !== null) return undefined;
  return held.get(last);
}

/** The usenet engine of the program running now, without starting one. */
export function runningUsenetEngine(): UsenetEngine | undefined {
  return current()?.engine;
}

/** Where the usenet engine stands, without starting it. */
export function usenetEngineState(): EngineRunState {
  if (usenetEngineConfig().providers.length === 0) return { state: 'off' };
  return current()?.outcome ?? { state: 'stopped' };
}

/** A release's standing changed: what playing or checking it found. */
export function onReleaseStanding(
  listener: (release: string, damage: EngineDamage) => void
): void {
  standingListeners.add(listener);
}

/** `wasOn`: it was configured before, so having no providers now stops it. */
function configure(h: Held, wasOn = false): Promise<boolean> {
  const config = usenetEngineConfig();
  if (config.providers.length === 0) {
    h.outcome = undefined;
    return wasOn
      ? h.engine.stop().then(
          () => false,
          () => false
        )
      : Promise.resolve(false);
  }
  return h.engine.configure(config).then(
    () => {
      h.outcome = { state: 'running' };
      return true;
    },
    (err) => {
      const error = (err as Error).message;
      logger.warn({ err: error }, 'usenet engine not configured');
      h.outcome = { state: 'failed', error };
      return false;
    }
  );
}

/** Settings go to the running program as they change; it decides what restarts. */
function watchSettings(): void {
  if (watching) return;
  watching = true;
  subscribeToConfig(({ changed }) => {
    if (![...changed].some((key) => key.startsWith('usenet.'))) return;
    const h = current();
    if (h) h.configured = h.configured.then((wasOn) => configure(h, wasOn));
  });
}
