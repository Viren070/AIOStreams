export type ActivityWindow = '24h' | '7d' | '30d' | 'all';

export const ACTIVITY_WINDOWS: ActivityWindow[] = ['24h', '7d', '30d', 'all'];

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Where a window starts, and the width of its chart's buckets. */
export function activityWindow(window: ActivityWindow): {
  sinceMs: number;
  bucketMs: number;
} {
  const now = Date.now();
  switch (window) {
    case '24h':
      return { sinceMs: now - DAY_MS, bucketMs: HOUR_MS };
    case '7d':
      return { sinceMs: now - 7 * DAY_MS, bucketMs: HOUR_MS };
    case '30d':
      return { sinceMs: now - 30 * DAY_MS, bucketMs: DAY_MS };
    case 'all':
    default:
      return { sinceMs: 0, bucketMs: DAY_MS };
  }
}
