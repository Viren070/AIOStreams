import { openPage } from './page-open';
import type { ServerInfo } from './jellyfin/server-info';
import type { BaseItemDto } from './jellyfin/types';

/*
 * The app routes on the URL hash, like jellyfin-web, so it works under any
 * mount of the API.
 */

export const to = {
  home: '/',
  history: '/history',
  downloads: '/downloads',
  calendar: (month?: string) =>
    month ? `/calendar?month=${month}` : '/calendar',
  favourites: (kind?: string) =>
    kind ? `/favourites?kind=${kind}` : '/favourites',
  live: (opts: { group?: string; view?: string } = {}) => {
    const params = new URLSearchParams();
    if (opts.group) params.set('group', opts.group);
    if (opts.view) params.set('view', opts.view);
    const query = params.toString();
    return `/live${query ? `?${query}` : ''}`;
  },
  /** `who` is a user id, or everyone's, whose settings to show instead of this device's. */
  settings: (tab?: string, who?: string) => {
    const params = new URLSearchParams();
    if (tab) params.set('tab', tab);
    if (who) params.set('for', who);
    const query = params.toString();
    return `/settings${query ? `?${query}` : ''}`;
  },
  search: (term?: string) =>
    term ? `/search?q=${encodeURIComponent(term)}` : '/search',
  discover: (
    viewId?: string,
    opts: { genre?: string; kind?: string; filter?: string; sort?: string } = {}
  ): string => {
    if (!viewId) return '/discover';
    const params = new URLSearchParams();
    if (opts.genre) params.set('genre', opts.genre);
    if (opts.kind) params.set('kind', opts.kind);
    if (opts.filter) params.set('filter', opts.filter);
    if (opts.sort) params.set('sort', opts.sort);
    const query = params.toString();
    return `/discover/${viewId}${query ? `?${query}` : ''}`;
  },
  item: (itemId: string) => `/item/${itemId}`,
  person: (personId: string) => `/person/${personId}`,
  /** With `playlist`, it plays on through that playlist. */
  play: (itemId: string, sourceId: string, startMs = 0, playlist?: string) =>
    `/play/${itemId}?source=${sourceId}${startMs ? `&start=${Math.round(startMs)}` : ''}${playlist ? `&playlist=${playlist}` : ''}`,
  trailer: (itemId: string, index = 0) =>
    `/play/trailer/${itemId}${index ? `?trailer=${index}` : ''}`,
  /** A pasted address, magnet or info hash, played outside any title. */
  link: (
    text: string,
    {
      name,
      startMs,
      request,
    }: { name?: string; startMs?: number; request?: string } = {}
  ) =>
    `/play/link?url=${encodeURIComponent(text)}${name ? `&name=${encodeURIComponent(name)}` : ''}${startMs ? `&start=${Math.round(startMs)}` : ''}${request ? `&request=${encodeURIComponent(request)}` : ''}`,
};

/** An episode has no page of its own; it opens its show at its season. */
export function itemPath(
  item: Pick<BaseItemDto, 'Id' | 'Type' | 'SeriesId' | 'SeasonId'>
): string {
  if (item.Type === 'Episode' && item.SeriesId) {
    const params = new URLSearchParams();
    if (item.SeasonId) params.set('season', item.SeasonId);
    if (item.Id) params.set('episode', item.Id);
    return `${to.item(item.SeriesId)}?${params}`;
  }
  return to.item(item.Id!);
}

/** A film's page, or an episode's show opening on its Play; nothing else has one. */
export function titlePath(
  item: Pick<BaseItemDto, 'Id' | 'Type' | 'SeriesId'>
): string | undefined {
  if (item.Type === 'Movie') return to.item(item.Id!);
  if (item.Type === 'Episode' && item.SeriesId) return to.item(item.SeriesId);
  return undefined;
}

/** The item's page, opening on its version list. */
export function versionsPath(
  item: Pick<BaseItemDto, 'Id' | 'Type' | 'SeriesId' | 'SeasonId'>,
  playlist?: string
): string {
  const path = itemPath(item);
  return `${path}${path.includes('?') ? '&' : '?'}pick=${item.Id}${playlist ? `&playlist=${playlist}` : ''}`;
}

export const href = (path: string) => `#${path}`;

/** The server's configuration page, when it has one. */
/** The server's own when it names one; the hosting server's page otherwise. */
export function configureUrl(base: string, info: ServerInfo): string | null {
  const url =
    info.configureUrl ?? (__STANDALONE__ ? null : '/stremio/configure');
  return url ? new URL(url, base).href : null;
}

interface NavigateOptions {
  replace?: boolean;
  keepScroll?: boolean;
  fromHero?: boolean;
  /** Slides in over this page, as a title does. */
  over?: boolean;
}

type Push = (path: string, opts: NavigateOptions) => void;
type Restart = (path: string) => Promise<void>;

let push: Push = (path) => {
  window.location.hash = path;
};

let restart: Restart = async (path) => {
  window.location.hash = path;
};

export function setNavigator(fn: Push, fresh: Restart): void {
  push = fn;
  restart = fresh;
}

const PLAYER = '/play/';

/** The page the player's page opened over; null where it took that page's place. */
let opener: string | null = null;

export const playerOpener = (): string | null => opener;

export function navigate(path: string, opts: NavigateOptions = {}) {
  const pathname = path.split('?')[0];
  const here = location.hash.slice(1).split('?')[0];
  // Another version or episode in the player keeps the page it opened over.
  if (pathname.startsWith(PLAYER) && !here.startsWith(PLAYER))
    opener = opts.replace ? null : here;
  const opensTitle =
    pathname.startsWith(to.item('')) &&
    pathname !== here &&
    !opts.replace &&
    !opts.keepScroll;
  if (opensTitle || opts.over)
    openPage(() => push(path, opts), {
      fromHero: opts.fromHero,
      title: opensTitle,
    });
  else push(path, opts);
}

/** `path` as the history's first entry, so back can't reach the pages before it. */
export function startOver(path: string): Promise<void> {
  return restart(path);
}

/** Back where the user came from, or to `fallback` on a page opened directly. */
export function goBack(fallback: string): void {
  if (window.history.length > 1) window.history.back();
  else navigate(fallback, { replace: true });
}

/** As `goBack`, but to `fallback` where back would leave the app, as after a link from another site. */
export function goBackInApp(fallback: string): void {
  if ((window.history.state?.__TSR_index ?? 0) > 0) window.history.back();
  else navigate(fallback, { replace: true });
}
