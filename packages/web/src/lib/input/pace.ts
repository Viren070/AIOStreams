export const QUICK_MS = 250;

let movedAt = -Infinity;
let quick = false;

export function noteMove(): void {
  const now = performance.now();
  quick = now - movedAt < QUICK_MS;
  movedAt = now;
}

export const isHurried = () => quick && performance.now() - movedAt < QUICK_MS;
