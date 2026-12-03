/** Stable IDs match the full player's data-name hooks, not translated labels.
 * The top and bottom/middle controls keep their native screen regions. */
export const TOP_CONTROLS = ['mini-player', 'lock'] as const;
const TRANSPORT = ['play', 'back', 'forward', 'previous', 'next'] as const;
const OPTIONS = [
  'versions',
  'audio',
  'subtitles',
  'speed',
  'quality',
  'fit',
  'party',
  'statistics',
  'picture-in-picture',
  'fullscreen',
] as const;
export const VOD_CONTROLS = [
  ...TRANSPORT,
  'mute',
  'playlist',
  'episodes',
  'chapters',
  ...OPTIONS,
] as const;
export const LIVE_CONTROLS = [
  'play',
  'previous',
  'next',
  'mute',
  'playlist',
  'channels',
  ...OPTIONS,
] as const;
export type PlayerMode = 'vod' | 'live';
export type TopControl = (typeof TOP_CONTROLS)[number];
export type BottomControl =
  (typeof VOD_CONTROLS)[number] | (typeof LIVE_CONTROLS)[number];
export type PlayerControl = TopControl | BottomControl | 'from-start';

export interface PlayerControlPreferences {
  top: TopControl[];
  bottom: BottomControl[];
  hidden: PlayerControl[];
}

export function bottomControls(mode: PlayerMode): readonly BottomControl[] {
  return mode === 'live' ? LIVE_CONTROLS : VOD_CONTROLS;
}

function readIds<T extends string>(raw: unknown, allowed: readonly T[]): T[] {
  return Array.isArray(raw)
    ? [...new Set(raw.filter((id): id is T => allowed.includes(id)))]
    : [];
}

function readOrder<T extends string>(
  raw: unknown,
  defaults: readonly T[]
): T[] {
  const ids = readIds(raw, defaults);
  return [...ids, ...defaults.filter((id) => !ids.includes(id))];
}

export function parsePlayerControls(
  raw: string,
  mode: PlayerMode
): PlayerControlPreferences {
  let saved: { top?: unknown; bottom?: unknown; hidden?: unknown } | null =
    null;
  try {
    saved = JSON.parse(raw);
  } catch {}
  const bottom = bottomControls(mode);
  const optional: PlayerControl[] = [
    ...TOP_CONTROLS,
    ...bottom.filter((id) => id !== 'play'),
    ...(mode === 'live' ? ['from-start' as const] : []),
  ];
  return {
    top: readOrder(saved?.top, TOP_CONTROLS),
    bottom: readOrder(saved?.bottom, bottom),
    hidden: readIds(saved?.hidden, optional),
  };
}

export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

export function formatPlayerControls(
  value: PlayerControlPreferences,
  mode: PlayerMode
): string {
  const clean = parsePlayerControls(JSON.stringify(value), mode);
  return !clean.hidden.length &&
    sameOrder(clean.top, TOP_CONTROLS) &&
    sameOrder(clean.bottom, bottomControls(mode))
    ? ''
    : JSON.stringify(clean);
}

export function controlShown(
  value: PlayerControlPreferences,
  id: PlayerControl
): boolean {
  return id === 'play' || !value.hidden.includes(id);
}

/** Availability is decided by the player first. Unknown controls are preserved
 * in native order so a new or unusual control is never accidentally removed. */
export function arrangeControls<T extends { id: PlayerControl }>(
  items: readonly T[],
  order: readonly PlayerControl[],
  value: PlayerControlPreferences
): T[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return items
    .filter(({ id }) => controlShown(value, id))
    .sort(
      (a, b) =>
        (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length)
    );
}

export function moveControl(
  value: PlayerControlPreferences,
  region: 'top' | 'bottom',
  index: number,
  by: -1 | 1
): PlayerControlPreferences {
  const order = value[region];
  const to = index + by;
  if (index < 0 || index >= order.length || to < 0 || to >= order.length)
    return value;
  const next = [...order];
  [next[index], next[to]] = [next[to], next[index]];
  return { ...value, [region]: next };
}

export function showControl(
  value: PlayerControlPreferences,
  id: PlayerControl,
  shown: boolean
): PlayerControlPreferences {
  if (id === 'play') return value;
  const hidden = value.hidden.filter((item) => item !== id);
  if (!shown) hidden.push(id);
  return { ...value, hidden };
}

/** Touch/narrow layouts have their own native middle arrangement. Only change
 * it when the relative order of transport buttons was explicitly changed. */
export function middleControlOrder(
  value: PlayerControlPreferences,
  mode: PlayerMode
): readonly BottomControl[] {
  const middle: BottomControl[] = [
    'previous',
    'back',
    'play',
    'forward',
    'next',
  ];
  const defaults = bottomControls(mode).filter((id) => middle.includes(id));
  const configured = value.bottom.filter((id) => middle.includes(id));
  return sameOrder(defaults, configured) ? middle : configured;
}
