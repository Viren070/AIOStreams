import { parentPort } from 'node:worker_threads';
import { jobs, transferables, type JobName } from './jobs.js';

parentPort?.on('message', ({ job, input }: { job: JobName; input: never }) => {
  try {
    const output = jobs[job](input);
    parentPort!.postMessage({ output }, transferables(output));
  } catch (error) {
    parentPort!.postMessage({ error: (error as Error)?.name ?? 'Error' });
  }
});

parentPort?.postMessage({ ready: true });
