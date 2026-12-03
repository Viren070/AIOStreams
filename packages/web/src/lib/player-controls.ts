/** Stable IDs match the full player's data-name hooks, not translated labels.
 * The top and bottom/middle controls keep their native screen regions. */
export const TOP_CONTROLS = ['mini-player', 'lock'] as const;
const TRANSPORT = ['play', 'back', 'forward', 'previous', 'next'] as const;
const START_CONTROLS = [...TRANSPORT, 'mute'] as const;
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
  ...START_CONTROLS,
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
// The divider is a position, not a button. It is never hidden or rendered in playback.
export const BAR_DIVIDER = 'divider' as const;
export type BottomOrderEntry = BottomControl | typeof BAR_DIVIDER;

export interface PlayerControlPreferences {
  top: TopControl[];
  bottom: BottomOrderEntry[];
  hidden: PlayerControl[];
}

export function bottomControls(mode: PlayerMode): readonly BottomControl[] {
  return mode === 'live' ? LIVE_CONTROLS : VOD_CONTROLS;
}

const startsOnLeft = (id: BottomControl) =>
  (START_CONTROLS as readonly BottomControl[]).includes(id);

export function defaultBottomOrder(mode: PlayerMode): BottomOrderEntry[] {
  const ids = bottomControls(mode);
  return [
    ...ids.filter(startsOnLeft),
    BAR_DIVIDER,
    ...ids.filter((id) => !startsOnLeft(id)),
  ];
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

function readBottom(raw: unknown, mode: PlayerMode): BottomOrderEntry[] {
  const defaults = bottomControls(mode);
  const ids = readIds(raw, [...defaults, BAR_DIVIDER]);
  const split = ids.indexOf(BAR_DIVIDER);
  const missing = defaults.filter((id) => !ids.includes(id));
  if (split === -1) {
    // Older layouts had no side assignment. Keep the saved relative order on
    // each native side (and the user's hidden selections) rather than guessing.
    const all = [...ids, ...missing] as BottomControl[];
    return [
      ...all.filter(startsOnLeft),
      BAR_DIVIDER,
      ...all.filter((id) => !startsOnLeft(id)),
    ];
  }
  return [
    ...ids.slice(0, split),
    ...missing.filter(startsOnLeft),
    BAR_DIVIDER,
    ...ids.slice(split + 1),
    ...missing.filter((id) => !startsOnLeft(id)),
  ];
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
    bottom: readBottom(saved?.bottom, mode),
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
    sameOrder(clean.bottom, defaultBottomOrder(mode))
    ? ''
    : JSON.stringify(clean);
}

export function controlShown(
  value: PlayerControlPreferences,
  id: PlayerControl
): boolean {
  return id === 'play' || !value.hidden.includes(id);
}

/** Device capabilities, not the current stream's capabilities. The player
 * still decides whether an individual title/engine can offer each control. */
export interface PlayerControlDevice {
  tv: boolean;
  touch: boolean;
  pointer: boolean;
  miniPlayer: boolean;
  pictureInPicture: boolean;
  fullscreen: boolean;
  speed: boolean;
  fit: boolean;
  statistics: boolean;
}

export function controlAvailableOnDevice(
  id: PlayerControl,
  device: PlayerControlDevice
): boolean {
  switch (id) {
    case 'lock':
      return !device.tv && device.touch;
    case 'back':
    case 'forward':
    case 'mute':
      return !device.tv && device.pointer;
    case 'mini-player':
      return !device.tv && device.miniPlayer;
    case 'picture-in-picture':
      return !device.tv && device.pictureInPicture;
    case 'fullscreen':
      return !device.tv && device.fullscreen;
    case 'speed':
      return device.speed;
    case 'fit':
      return device.fit;
    case 'statistics':
      return device.statistics;
    default:
      return true;
  }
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

export function bottomGroups(value: PlayerControlPreferences): {
  start: BottomControl[];
  end: BottomControl[];
} {
  const split = value.bottom.indexOf(BAR_DIVIDER);
  const start = value.bottom.slice(0, split) as BottomControl[];
  const end = value.bottom.slice(split + 1) as BottomControl[];
  return { start, end };
}

/** Unknown contextual buttons keep their native (end) side. */
export function arrangeBottomControls<T extends { id: PlayerControl }>(
  items: readonly T[],
  value: PlayerControlPreferences
): { start: T[]; end: T[] } {
  const { start, end } = bottomGroups(value);
  const startIds = new Set<PlayerControl>(start);
  return {
    start: arrangeControls(
      items.filter(({ id }) => startIds.has(id)),
      start,
      value
    ),
    end: arrangeControls(
      items.filter(({ id }) => !startIds.has(id)),
      end,
      value
    ),
  };
}

export function moveControl(
  value: PlayerControlPreferences,
  region: 'top' | 'bottom',
  id: PlayerControl,
  by: -1 | 1,
  // Device-unavailable entries remain saved, but aren't steps in the editor.
  visible: readonly (PlayerControl | typeof BAR_DIVIDER)[] = value[region]
): PlayerControlPreferences {
  const order = value[region];
  const index = visible.indexOf(id);
  const neighbour = visible[index + by];
  if (index < 0 || !neighbour) return value;
  const from = (order as readonly string[]).indexOf(id);
  const to = (order as readonly string[]).indexOf(neighbour);
  if (from < 0 || to < 0) return value;
  if (region === 'top') {
    const next = [...value.top];
    [next[from], next[to]] = [next[to], next[from]];
    return { ...value, top: next };
  }
  const next = [...value.bottom];
  if (neighbour === BAR_DIVIDER) {
    // Cross the boundary with only the selected button. Unavailable entries
    // between it and the divider must not switch sides as a side effect.
    const [moving] = next.splice(from, 1);
    next.splice(next.indexOf(BAR_DIVIDER) + (by === 1 ? 1 : 0), 0, moving);
  } else {
    [next[from], next[to]] = [next[to], next[from]];
  }
  return { ...value, bottom: next };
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

export function isTransport(id: PlayerControl): boolean {
  return (TRANSPORT as readonly PlayerControl[]).includes(id);
}

/** Touch/narrow layouts have their own native middle arrangement. Only change
 * it when the relative order of transport buttons was explicitly changed. */
export function middleControlOrder(
  value: PlayerControlPreferences,
  mode: PlayerMode
): readonly BottomControl[] {
  const middle: BottomControl[] = (
    ['previous', 'back', 'play', 'forward', 'next'] as const
  ).filter((id) => bottomControls(mode).includes(id));
  const defaults = bottomControls(mode).filter((id) => middle.includes(id));
  const configured = value.bottom.filter(
    (id): id is BottomControl => id !== BAR_DIVIDER && middle.includes(id)
  );
  return sameOrder(defaults, configured) ? middle : configured;
}
