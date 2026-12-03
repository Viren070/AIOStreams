/** The default order of the app's pages and actions, excluding the fixed
 * profile and Settings entries. */
export const NAVIGATION_ITEMS = [
  'home',
  'discover',
  'search',
  'favourites',
  'live',
  'calendar',
  'activity',
  'playlists',
  'party',
  'downloads',
] as const;

export type NavigationItem = (typeof NAVIGATION_ITEMS)[number];

export interface NavigationPreferences {
  order: NavigationItem[];
  hidden: NavigationItem[];
}

const known = (value: unknown): value is NavigationItem =>
  NAVIGATION_ITEMS.includes(value as NavigationItem);

function readList(value: unknown): NavigationItem[] {
  return Array.isArray(value) ? [...new Set(value.filter(known))] : [];
}

/** Missing/new entries use their default order and are visible. Home is never hidden. */
export function parseNavigation(raw: string): NavigationPreferences {
  let saved: { order?: unknown; hidden?: unknown } | null = null;
  try {
    saved = JSON.parse(raw);
  } catch {}
  const order = readList(saved?.order);
  const hidden = readList(saved?.hidden).filter((id) => id !== 'home');
  return {
    order: [...order, ...NAVIGATION_ITEMS.filter((id) => !order.includes(id))],
    hidden,
  };
}

export function formatNavigation(value: NavigationPreferences): string {
  const clean = parseNavigation(JSON.stringify(value));
  return !clean.hidden.length &&
    clean.order.every((id, i) => id === NAVIGATION_ITEMS[i])
    ? ''
    : JSON.stringify(clean);
}

/** Apply preferences after availability checks, without changing the feature
 * itself. Pages unknown to an older preference are visible at the end. */
export function arrangeNavigation<T extends { id?: string }>(
  items: T[],
  { order, hidden }: NavigationPreferences
): T[] {
  const rank = new Map<string, number>(order.map((id, i) => [id, i]));
  const omitted = new Set<string>(hidden);
  omitted.delete('home');
  return items
    .filter((item) => !item.id || !omitted.has(item.id))
    .sort(
      (a, b) =>
        (rank.get(a.id ?? '') ?? order.length) -
        (rank.get(b.id ?? '') ?? order.length)
    );
}

/** The first four available pages have priority on the bottom bar. The rest
 * remain accessible from the account menu. */
export function primaryNavigation<T extends { id?: string }>(
  items: T[]
): ReadonlySet<string | undefined> {
  return new Set(items.slice(0, 4).map((item) => item.id));
}

/** Number of ordered tabs that fit, including gaps only between visible tabs.
 * A zero width denotes a tab deliberately hidden by custom CSS. */
export function fittingNavigationCount(
  widths: readonly number[],
  available: number,
  gap: number
): number {
  let used = 0;
  let visible = 0;
  let count = 0;
  for (const width of widths) {
    if (width > 0) {
      used += width + (visible ? gap : 0);
      if (used > available) break;
      visible++;
    }
    count++;
  }
  return count;
}

export function moveNavigation(
  value: NavigationPreferences,
  from: number,
  by: -1 | 1
): NavigationPreferences {
  const to = from + by;
  if (
    from < 0 ||
    from >= value.order.length ||
    to < 0 ||
    to >= value.order.length
  )
    return value;
  const order = [...value.order];
  order.splice(to, 0, ...order.splice(from, 1));
  return { ...value, order };
}

export function showNavigation(
  value: NavigationPreferences,
  id: NavigationItem,
  shown: boolean
): NavigationPreferences {
  if (id === 'home') return value;
  const hidden = value.hidden.filter((item) => item !== id);
  if (!shown) hidden.push(id);
  return { ...value, hidden };
}
