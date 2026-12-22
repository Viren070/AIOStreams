import { Worker } from 'node:worker_threads';
import { createLogger } from '../logging/logger.js';
import { Env } from '../utils/env.js';
import { transferables, type JobName, type Jobs } from './jobs.js';

const logger = createLogger('offload');

/** Past this many waiting jobs, the main thread is the quicker place. */
const MAX_WAITING = 32;
const JOB_TIMEOUT = 5_000;
const RESTART_DELAY = 30_000;

interface Waiting {
  resolve: (output: unknown) => void;
  timer: NodeJS.Timeout;
}

const waiting = new Map<number, Waiting>();
let worker: Worker | undefined;
let nextId = 0;
let retryAt = 0;

// Run from source there is no built worker to load.
const available = import.meta.url.endsWith('.js');

function start(): Worker | undefined {
  if (worker) return worker;
  if (!available || !Env.WORKER_THREAD || Date.now() < retryAt) return;
  try {
    const started = new Worker(new URL('./worker.js', import.meta.url), {
      name: 'offload',
      // Parsing makes much short-lived garbage; more room means fewer pauses.
      resourceLimits: {
        maxOldGenerationSizeMb: 256,
        maxYoungGenerationSizeMb: 48,
      },
    });
    started.on('message', ({ id, output, error }) => {
      if (error) logger.warn({ err: error }, 'worker job failed');
      settle(id, error ? undefined : output);
    });
    started.on('error', (err) => stop(started, err.message));
    started.on('exit', (code) => stop(started, `exited with code ${code}`));
    started.unref();
    worker = started;
  } catch (err) {
    retryAt = Date.now() + RESTART_DELAY;
    logger.warn({ err: (err as Error).message }, 'could not start the worker');
  }
  return worker;
}

function stop(stopped: Worker, reason: string): void {
  if (worker !== stopped) return;
  worker = undefined;
  retryAt = Date.now() + RESTART_DELAY;
  logger.warn({ reason }, 'worker stopped, using the main thread for now');
  for (const id of [...waiting.keys()]) settle(id, undefined);
  void stopped.terminate();
}

function settle(id: number, output: unknown): void {
  const job = waiting.get(id);
  if (!job) return;
  waiting.delete(id);
  clearTimeout(job.timer);
  if (waiting.size === 0) worker?.unref();
  job.resolve(output);
}

/**
 * Runs a job off the main thread. Resolves to undefined when it can't, so the
 * caller does the work itself; it never rejects. Buffers in `input` built by
 * `join` are transferred and can't be read afterwards.
 */
export function offload<J extends JobName>(
  job: J,
  input: Parameters<Jobs[J]>[0]
): Promise<ReturnType<Jobs[J]> | undefined> {
  const target = waiting.size < MAX_WAITING ? start() : undefined;
  if (!target) return Promise.resolve(undefined);
  const id = nextId++;
  return new Promise((resolve) => {
    // A blocked main thread also delays the answer, so read what has already
    // arrived before giving up on the worker.
    const timer = setTimeout(
      () =>
        setImmediate(() => {
          if (waiting.has(id)) stop(target, `${job} timed out`);
        }),
      JOB_TIMEOUT
    );
    waiting.set(id, { resolve: resolve as Waiting['resolve'], timer });
    target.ref();
    target.postMessage({ id, job, input }, transferables(input));
  });
}

/** Lets waiting requests, health checks included, run between chunks of work. */
export function breathe(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
