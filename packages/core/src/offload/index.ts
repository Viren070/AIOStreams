import { Worker } from 'node:worker_threads';
import { createLogger } from '../logging/logger.js';
import { Env } from '../utils/env.js';
import { makeRoom } from '../utils/lru.js';
import { transferables, type JobName, type Jobs } from './jobs.js';

const logger = createLogger('offload');

const MAX_WAITING = 32;
const JOB_TIMEOUT = 5_000;
const RESTART_DELAY = 30_000;
const PATTERN_COOLDOWN = 10 * 60_000;
/** Slow patterns found one by one before a batch leaves out all it has not tested. */
const MAX_RETRIES = 5;

type Waiting = {
  [J in JobName]: {
    job: J;
    input: Parameters<Jobs[J]>[0];
    resolve: (output: unknown) => void;
    progress?: Int32Array;
    retries?: number;
  };
}[JobName];

// Only transfer the running job's buffers. The queue survives a timeout.
const waiting: Waiting[] = [];
let worker: Worker | undefined;
let ready = false;
let current: Waiting | undefined;
let timer: NodeJS.Timeout | undefined;
let retryAt = 0;
const blocked = new Map<string, number>();

export function patternBlocked(pattern: RegExp): boolean {
  if (!blocked.size) return false;
  const key = pattern.toString();
  const until = blocked.get(key);
  if (!until) return false;
  if (until > Date.now()) return true;
  blocked.delete(key);
  return false;
}

/** Not the message, which can quote a filename or a user's pattern. */
export const reason = (error: any): string | undefined =>
  error?.code ?? error?.name;

function start(): Worker {
  const started = new Worker(new URL('./worker.js', import.meta.url), {
    name: 'offload',
    // Parsing makes much short-lived garbage; more room means fewer pauses.
    resourceLimits: {
      maxOldGenerationSizeMb: 256,
      maxYoungGenerationSizeMb: 48,
    },
  });
  started.on('message', ({ output, error }) => {
    if (worker !== started) return;
    clearTimeout(timer);
    if (current) {
      if (error)
        logger.warn({ job: current.job, err: error }, 'worker job failed');
      current.resolve(error ? undefined : output);
      current = undefined;
    }
    ready = true;
    dispatch();
  });
  started.on('error', (error) => stop(started, error));
  started.on('exit', () => stop(started));
  timer = setTimeout(() => stop(started), JOB_TIMEOUT);
  return started;
}

function stop(stopped: Worker | undefined, error?: unknown): void {
  if (worker !== stopped) return;
  clearTimeout(timer);
  worker = undefined;
  ready = false;
  retryAt = Date.now() + RESTART_DELAY;
  logger.warn(
    { err: reason(error) },
    'worker stopped, using the main thread for now'
  );
  current?.resolve(undefined);
  current = undefined;
  for (const job of waiting.splice(0)) job.resolve(undefined);
  void stopped?.terminate();
}

function watch(target: Worker, task: Waiting, delay = JOB_TIMEOUT): void {
  // Give any reply delayed by a busy main thread a chance to arrive first.
  timer = setTimeout(() => setImmediate(timeout, target, task), delay);
}

function timeout(target: Worker, task: Waiting): void {
  if (worker !== target || current !== task) return;
  if (task.job === 'matchPatterns') {
    const { patterns } = task.input;
    const progress = task.progress!;
    const index = Atomics.load(progress, 0);
    // A long batch can still be making progress. Only blame a pattern
    // that has itself had the full budget.
    const elapsed = (performance.now() - Atomics.load(progress, 1)) | 0;
    if (index >= 0 && elapsed < JOB_TIMEOUT) {
      watch(target, task, JOB_TIMEOUT - elapsed);
      return;
    }
    if (index >= 0) {
      logger.warn('pattern timed out, leaving it out');
      task.retries = (task.retries ?? 0) + 1;
      const end = task.retries > MAX_RETRIES ? undefined : index + 1;
      for (const pattern of patterns.slice(index, end)) {
        if (!pattern) continue;
        makeRoom(blocked, 256);
        blocked.set(pattern.toString(), Date.now() + PATTERN_COOLDOWN);
      }
      waiting.push(task);
    } else {
      logger.warn({ job: task.job }, 'worker job timed out');
      task.resolve(undefined);
    }
  } else {
    logger.warn({ job: task.job }, 'worker job timed out');
    task.resolve(undefined);
  }
  current = undefined;
  worker = undefined;
  ready = false;
  void target.terminate();
  dispatch();
}

function dispatch(): void {
  if (current) return;
  if (!waiting.length) {
    worker?.unref();
    return;
  }
  try {
    worker ??= start();
    worker.ref();
    if (!ready) return;
    current = waiting.shift()!;
    let input = current.input;
    if (current.job === 'matchPatterns') {
      const progress = new Int32Array(new SharedArrayBuffer(8));
      progress[0] = -1;
      current.progress = progress;
      input = {
        ...current.input,
        progress,
        patterns: current.input.patterns.map((p) =>
          p && !patternBlocked(p) ? p : null
        ),
      };
    }
    worker.postMessage({ job: current.job, input }, transferables(input));
    watch(worker, current);
  } catch (error) {
    stop(worker, error);
  }
}

/**
 * Resolves to undefined when the caller should do the work itself. Buffers
 * built by `join` are transferred and can't be read afterwards.
 */
export function offload<J extends JobName>(
  job: J,
  input: Parameters<Jobs[J]>[0]
): Promise<ReturnType<Jobs[J]> | undefined> {
  if (
    !import.meta.url.endsWith('.js') ||
    !Env.WORKER_THREAD ||
    Date.now() < retryAt ||
    waiting.length >= MAX_WAITING
  ) {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    waiting.push({ job, input, resolve } as Waiting);
    dispatch();
  });
}

/** Lets waiting requests, health checks included, run between chunks of work. */
export function breathe(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
