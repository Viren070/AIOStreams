/** Shared by every loop that runs in one turn of the event loop. */
const TURN_MS = 8;

const waiting: (() => void)[] = [];
let startedAt: number | undefined;

function startTurn(): void {
  startedAt = performance.now();
  setImmediate(endTurn);
}

// Node runs every queued immediate before it returns to I/O, so only one job
// resumes per turn.
function endTurn(): void {
  startedAt = undefined;
  const resume = waiting.shift();
  if (!resume) return;
  startTurn();
  resume();
}

export function turnSpent(): boolean {
  if (startedAt === undefined) startTurn();
  return performance.now() - startedAt! >= TURN_MS;
}

export function nextTurn(): Promise<void> {
  if (startedAt === undefined) startTurn();
  return new Promise((resolve) => waiting.push(resolve));
}
