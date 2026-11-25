import { config as appConfig, subscribeToConfig } from '../../config/index.js';
import { createLogger } from '../../logging/logger.js';
import {
  engineProgram,
  onEngineMessage,
  type EngineProgram,
} from '../../engine/index.js';
import { UsenetEngine, type EngineDamage } from './client.js';
import { usenetEngineConfig } from './config.js';

const logger = createLogger('usenet/engine');

interface Held {
  engine: UsenetEngine;
  /** Whether the program took the configuration last pushed. */
  configured: Promise<boolean>;
}

const held = new WeakMap<EngineProgram, Held>();
let last: EngineProgram | undefined;
let watching = false;
const standingListeners = new Set<
  (release: string, damage: EngineDamage) => void
>();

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
  if (!appConfig.usenet.enabled) return undefined;
  const program = await engineProgram();
  if (!program) return undefined;
  watchSettings();
  last = program;
  let h = held.get(program);
  if (!h) {
    const engine = new UsenetEngine(program);
    h = { engine, configured: configure(engine) };
    held.set(program, h);
  }
  return (await h.configured) ? h.engine : undefined;
}

/** The usenet engine of the program running now, without starting one. */
export function runningUsenetEngine(): UsenetEngine | undefined {
  if (!last || last.child.exitCode !== null) return undefined;
  return held.get(last)?.engine;
}

/** A release's standing changed: what playing or checking it found. */
export function onReleaseStanding(
  listener: (release: string, damage: EngineDamage) => void
): void {
  standingListeners.add(listener);
}

/** `wasOn`: providers went to it before, so an empty list goes too and closes them. */
function configure(engine: UsenetEngine, wasOn = false): Promise<boolean> {
  const config = usenetEngineConfig();
  if (config.providers.length === 0) {
    return wasOn
      ? engine.configure(config).then(
          () => false,
          () => false
        )
      : Promise.resolve(false);
  }
  return engine.configure(config).then(
    () => true,
    (err) => {
      logger.warn(
        { err: (err as Error).message },
        'usenet engine not configured'
      );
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
    const program = last;
    const h = program && held.get(program);
    if (!program || !h || program.child.exitCode !== null) return;
    h.configured = h.configured.then((wasOn) => configure(h.engine, wasOn));
  });
}
