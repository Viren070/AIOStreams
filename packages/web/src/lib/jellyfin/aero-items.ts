import type { BaseItemDto } from './types.js';

const ID = /^[a-zA-Z0-9._:-]{1,128}$/;
const IMDB = /^tt[0-9]{7,12}$/;
export const MAX_AERO_ITEMS = 3;
// The companion launcher waits 10 seconds for a MessagePort response. Leave
// time for delivery and retain the final profile/PIN recheck even on slow reads.
export const AERO_READ_BUDGET_MS = 8000;
export const AERO_REQUEST_TIMEOUT_MS = 2000;

/** Reject on time even if a transport does not honour its AbortSignal. */
export async function withAeroDeadline<T>(
  read: (signal: AbortSignal) => Promise<T>,
  timeoutMs = AERO_REQUEST_TIMEOUT_MS
): Promise<T> {
  if (timeoutMs <= 0) throw new Error('Aero request deadline exceeded');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Aero request deadline exceeded'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([read(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
const number = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;

const playedAt = (item: BaseItemDto) => number(Date.parse(item.UserData?.LastPlayedDate ?? ''));

export function projectAeroItems(
  items: BaseItemDto[],
  seriesImdb: ReadonlyMap<string, string> = new Map()
) {
  const seen = new Set<string>();
  const records = [];
  for (const item of [...items].sort((a, b) => playedAt(b) - playedAt(a))) {
    if (
      !item.Id || !ID.test(item.Id) || seen.has(item.Id) ||
      item.UserData?.Played || (item.Type !== 'Movie' && item.Type !== 'Episode')
    ) continue;
    if (
      item.Type === 'Episode' && (!item.SeriesId || !ID.test(item.SeriesId) ||
      (item.SeasonId && !ID.test(item.SeasonId)))
    ) continue;
    const title = (item.Type === 'Episode' ? item.SeriesName ?? item.Name : item.Name)?.trim().slice(0, 100);
    if (!title) continue;
    const duration = number(item.RunTimeTicks) / 10000000;
    const playback = Math.min(duration, number(item.UserData?.PlaybackPositionTicks) / 10000000);
    if (!duration || !playback) continue;
    // Episodes use the show's public ID, not the episode's ID, for artwork.
    const imdb = item.Type === 'Episode'
      ? seriesImdb.get(item.SeriesId!)
      : item.ProviderIds?.Imdb;
    records.push({
      id: item.Id, title, kind: item.Type === 'Episode' ? 'episode' : 'movie',
      duration, playback, season: number(item.ParentIndexNumber), episode: number(item.IndexNumber),
      timestamp: playedAt(item) / 1000,
      ...(imdb && IMDB.test(imdb) ? { imdb } : {}),
    });
    seen.add(item.Id);
    if (records.length === MAX_AERO_ITEMS) break;
  }
  return records;
}

/** Only fetch metadata for the series actually in the bounded resume list. */
export function aeroSeriesIds(items: BaseItemDto[]): string[] {
  const projected = new Set(projectAeroItems(items).map((record) => record.id));
  return [...new Set(items.flatMap((item) =>
    item.Id && projected.has(item.Id) && item.Type === 'Episode' &&
    item.SeriesId && ID.test(item.SeriesId) ? [item.SeriesId] : []
  ))];
}


export interface AeroSnapshot {
  nonce: string;
  items: BaseItemDto[];
  expires: number;
}

/** Keep a bounded previous lease for a click racing a periodic refresh. */
export function rememberAeroSnapshot(
  previous: AeroSnapshot[], nonce: string, items: BaseItemDto[], now: number
): AeroSnapshot[] {
  return items.length ? [
    { nonce, items, expires: now + 30000 },
    ...previous.filter((entry) => entry.nonce !== nonce && entry.expires >= now).slice(0, 1),
  ] : [];
}

/** A previous lease is usable only if the item is still in the latest list. */
export function findAeroLaunchItem(
  snapshots: AeroSnapshot[], nonce: string, id: string, now: number
): BaseItemDto | undefined {
  const match = snapshots.find((entry) => entry.nonce === nonce && entry.expires >= now);
  if (!match?.items.some((entry) => entry.Id === id) || !snapshots[0] || snapshots[0].expires < now) return;
  return snapshots[0].items.find((entry) => entry.Id === id);
}


type ResumeHandler = (item: BaseItemDto) => void;

/** Only the mounted player belonging to the current session can handle a resume. */
export function createAeroResumeTarget() {
  let target: { client: object; userId: string; handler: ResumeHandler } | undefined;
  return {
    register(client: object, userId: string, handler: ResumeHandler) {
      const current = { client, userId, handler };
      target = current;
      return () => { if (target === current) target = undefined; };
    },
    resume(client: object, userId: string, item: BaseItemDto): boolean {
      if (!target || target.client !== client || target.userId !== userId ||
          !item.Id || !ID.test(item.Id) || !['Movie', 'Episode'].includes(item.Type ?? '') ||
          !number(item.UserData?.PlaybackPositionTicks) || item.UserData?.Played) return false;
      target.handler(item);
      return true;
    },
  };
}

export const aeroResumeTarget = createAeroResumeTarget();


/** Session revocation cancels both request lanes, but reads never cancel opens. */
export function createAeroRequestGate() {
  let enabled = false;
  let epoch = 0;
  const serial = { read: 0, open: 0 };
  return {
    start() {
      epoch++;
      enabled = true;
    },
    stop() {
      const stopped = ++epoch;
      enabled = false;
      // A failed switch can restore only the original, still-mounted session.
      return () => {
        if (epoch !== stopped) return;
        epoch++;
        enabled = true;
      };
    },
    begin(kind: keyof typeof serial) {
      const session = epoch;
      const request = ++serial[kind];
      const current = () => session === epoch && request === serial[kind];
      return { current, valid: () => enabled && current() };
    },
  };
}
