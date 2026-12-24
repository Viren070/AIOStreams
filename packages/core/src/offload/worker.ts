import { parentPort } from 'node:worker_threads';
import { jobs, transferables, type JobName } from './jobs.js';

parentPort?.on('message', ({ job, input }: { job: JobName; input: never }) => {
  try {
    const output = jobs[job](input);
    parentPort!.postMessage({ output }, transferables(output));
  } catch {
    parentPort!.postMessage({ error: true });
  }
});

parentPort?.postMessage({ ready: true });
