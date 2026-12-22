import { parentPort } from 'node:worker_threads';
import { jobs, transferables, type JobName } from './jobs.js';

parentPort?.on(
  'message',
  ({ id, job, input }: { id: number; job: JobName; input: never }) => {
    try {
      const output = jobs[job](input);
      parentPort!.postMessage({ id, output }, transferables(output));
    } catch (err) {
      parentPort!.postMessage({ id, error: String(err) });
    }
  }
);
