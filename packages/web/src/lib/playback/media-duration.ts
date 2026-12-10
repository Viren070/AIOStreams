/** Media elements report Infinity for streams with no known end. */
export function mediaDurationMs(seconds: number): number {
  const ms = seconds * 1000;
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}
