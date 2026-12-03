import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { config as appConfig, subscribeToConfig } from '../config/index.js';
import { createLogger, type Logger } from '../logging/logger.js';
import { EngineProgram } from './client.js';
import {
  engineEnvironment,
  engineLogLevel,
  restartsEngine,
} from './environment.js';

const logger = createLogger('engine');
const areas: Record<string, Logger> = {
  usenet: createLogger('engine:usenet'),
  torrent: createLogger('engine:torrent'),
  net: createLogger('engine:net'),
};

const START_TIMEOUT = 10_000;
const RETRY_AFTER = 60_000;

/** What the program sends on its IPC channel, by `type`. */
export interface EngineMessage {
  type: string;
  [field: string]: unknown;
}

let current: Promise<EngineProgram | undefined> | undefined;
let running: EngineProgram | undefined;
let unavailableUntil = 0;
let startFailure: string | undefined;
let watching = false;
const startedListeners = new Set<(program: EngineProgram) => void>();
const messageListeners = new Set<(message: EngineMessage) => void>();

/** The engine program, started on first use; undefined while it can't run. */
export function engineProgram(): Promise<EngineProgram | undefined> {
  if (current) return current;
  if (Date.now() < unavailableUntil) return Promise.resolve(undefined);
  watchSettings();
  current = start().then((program) => {
    if (!program) {
      current = undefined;
      unavailableUntil = Date.now() + RETRY_AFTER;
      return undefined;
    }
    running = program;
    for (const listener of startedListeners) listener(program);
    return program;
  });
  return current;
}

/** The program while it runs, without starting it. */
export function runningEngine(): EngineProgram | undefined {
  return running;
}

/** Runs each time the program starts, such as to add back kept torrents. */
export function onEngineStart(
  listener: (program: EngineProgram) => void
): void {
  startedListeners.add(listener);
}

export function onEngineMessage(
  listener: (message: EngineMessage) => void
): void {
  messageListeners.add(listener);
}

export async function stopEngine(): Promise<void> {
  const program = await current;
  current = undefined;
  running = undefined;
  unavailableUntil = 0;
  await program?.stop();
}

/** Stops the program, and starts it again if it was running. */
export async function restartEngine(): Promise<void> {
  const wasRunning = running !== undefined;
  await stopEngine();
  if (wasRunning) await engineProgram();
}

/** The program reads its settings when it starts, so a change starts it again. */
function watchSettings(): void {
  if (watching) return;
  watching = true;
  subscribeToConfig(({ changed }) => {
    if ([...changed].some(restartsEngine)) void restartEngine();
    else if (changed.has('logging.logLevel')) {
      void running
        ?.json('PUT', `/log?level=${engineLogLevel()}`)
        .catch((err) => logger.warn({ err }, 'engine log level not changed'));
    }
  });
}

/** Why the program last failed to start; undefined once it starts. */
export function engineStartFailure(): string | undefined {
  return startFailure;
}

export function engineNotRunning(engine: 'usenet' | 'torrent'): string {
  const why = startFailure ? `: the program ${startFailure}` : '';
  return `the ${engine} engine is not running${why}`;
}

function spawnFailure(program: string, err: NodeJS.ErrnoException): string {
  if (err.code === 'ENOENT') {
    return `was not found at "${program}"; set ENGINE_PATH or put it on the PATH`;
  }
  if (err.code === 'EACCES') return `at "${program}" is not allowed to run`;
  return `could not run: ${err.message}`;
}

function start(): Promise<EngineProgram | undefined> {
  const program = appConfig.engine.path;
  const token = randomBytes(32).toString('hex');
  return new Promise((resolve) => {
    let engine: EngineProgram | undefined;
    let settled = false;
    // Its reason, when it stops before it's ready.
    let lastLine = '';
    const settle = (result?: EngineProgram, failure?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      startFailure = result ? undefined : failure;
      if (failure) {
        logger.warn(
          { program, failure },
          'engine unavailable; torrents and usenet releases are not streamed'
        );
      }
      resolve(result);
    };
    const child = spawn(program, ['serve'], {
      env: engineEnvironment(),
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      settle(undefined, `did not start within ${START_TIMEOUT / 1000} s`);
    }, START_TIMEOUT);
    child.once('error', (err) => settle(undefined, spawnFailure(program, err)));
    child.once('exit', (code, signal) => {
      if (engine && running === engine) {
        logger.warn({ code, signal }, 'engine exited');
        current = undefined;
        running = undefined;
      }
      if (engine) {
        for (const listener of messageListeners) {
          listener({ type: 'exited', program: engine });
        }
      }
      settle(
        undefined,
        `stopped (${code ?? signal}) before it was ready${lastLine ? `: ${lastLine}` : ''}`
      );
    });
    child.on('message', (message: EngineMessage) => {
      for (const listener of messageListeners) listener(message);
    });
    createInterface({ input: child.stdout! }).once('line', (line) => {
      const address = /^listening (127\.0\.0\.1:\d+)$/.exec(line)?.[1];
      if (!address) {
        child.kill();
        return settle(undefined, `said something unexpected: ${line}`);
      }
      engine = new EngineProgram(child, address, token);
      logger.info({ program, pid: child.pid }, 'engine started');
      settle(engine);
    });
    createInterface({ input: child.stderr! }).on('line', (line) => {
      lastLine = line;
      relay(line);
    });
    child.stdin!.write(`${token}\n`);
    child.unref();
    child.channel?.unref();
    for (const stream of [child.stdin, child.stdout, child.stderr]) {
      (stream as unknown as { unref?: () => void } | null)?.unref?.();
    }
  });
}

/** The program logs `[  12 ms] LEVEL crate: message` lines to stderr. */
function relay(line: string): void {
  const match = /^\[\s*\d+ ms\] (\w+)\s+([\w-]+): (.*)$/.exec(line);
  if (!match) return logger.warn(line);
  const [, level, crate, message] = match;
  const area = crate === 'wireguard' ? 'net' : crate.split('-')[0];
  const log = areas[area] ?? logger;
  if (level === 'ERROR') log.error(message);
  else if (level === 'WARN') log.warn(message);
  else if (level === 'INFO') log.info(message);
  else if (level === 'DEBUG') log.debug(message);
  else log.trace(message);
}
