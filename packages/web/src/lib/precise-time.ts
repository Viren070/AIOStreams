const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** `mm:ss.mmm`, or `hh:mm:ss.mmm` from an hour on: a time to the millisecond. */
export function preciseClock(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1000);
  const rest = `${pad(m)}:${pad(s)}.${pad(total % 1000, 3)}`;
  return h ? `${pad(h)}:${rest}` : rest;
}

/**
 * Reads `hh:mm:ss.mmm`, `mm:ss.mmm` or `ss.mmm`, each part optional from the
 * left and the fraction optional (`1:05`, `65.5` and `00:01:05,500` all
 * work). Below the leading part, minutes and seconds stay under 60. Null for
 * anything else.
 */
export function parsePreciseClock(text: string): number | null {
  const match = /^(?:(?:(\d+):)?(\d+):)?(\d+)(?:[.,](\d{1,3}))?$/.exec(
    text.trim()
  );
  if (!match) return null;
  const [, hours, minutes, seconds, fraction] = match;
  const h = hours ? Number(hours) : 0;
  const m = minutes ? Number(minutes) : 0;
  const s = Number(seconds);
  if (minutes !== undefined && s >= 60) return null;
  if (hours !== undefined && m >= 60) return null;
  const ms = fraction ? Number(fraction.padEnd(3, '0')) : 0;
  return ((h * 60 + m) * 60 + s) * 1000 + ms;
}
