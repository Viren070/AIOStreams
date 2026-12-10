import type { TimeRange } from './playhead';

/** Null means unrestricted seeking; an empty list means no position is available yet. */
export function clampSeek(
  ms: number,
  ranges: readonly TimeRange[] | null
): number | null {
  if (!Number.isFinite(ms)) return null;
  if (ranges === null) return ms;
  let closest: number | null = null;
  for (const range of ranges) {
    const candidate = Math.max(range.startMs, Math.min(range.endMs, ms));
    if (closest === null || Math.abs(candidate - ms) < Math.abs(closest - ms))
      closest = candidate;
  }
  return closest;
}

export function seekWindow(
  durationMs: number,
  ranges: readonly TimeRange[] | null
): TimeRange | null {
  if (ranges === null)
    return Number.isFinite(durationMs) && durationMs > 0
      ? { startMs: 0, endMs: durationMs }
      : null;
  if (!ranges.length) return null;
  const startMs = ranges[0].startMs;
  const endMs = ranges[ranges.length - 1].endMs;
  return endMs > startMs ? { startMs, endMs } : null;
}
