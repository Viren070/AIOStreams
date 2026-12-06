import { storage } from '@/lib/storage';
import {
  checkCommunity,
  communityPayload,
  countInstall,
  type CommunityCard,
} from '@/lib/community';
import type { CssItem } from '@/lib/settings';

const PREFIX = 'aiostreams-web-css:';

/** Tells an address's CSS apart from what was applied; community items carry the site's sha256. */
export function textHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `t${hex(h2)}${hex(h1)}`;
}

export function storedCss(hash: string): string | null {
  return storage.get<string>(PREFIX + hash);
}

function keep(hash: string, text: string): void {
  storage.set(PREFIX + hash, text);
}

export function pruneStoredCss(items: CssItem[]): void {
  const used = new Set(items.map((item) => PREFIX + item.hash));
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) && !used.has(key))
        localStorage.removeItem(key);
    }
  } catch {}
}

async function fetchCss(url: string): Promise<string> {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.text();
}

/**
 * The CSS an item applied, for a device that doesn't have it yet; null when
 * its address now serves something else, which waits as an update instead.
 */
export async function loadCss(
  item: CssItem,
  community: string | null
): Promise<string | null> {
  const stored = storedCss(item.hash);
  if (stored !== null) return stored;
  if (item.kind === 'community') {
    if (!community) return null;
    const text = await communityPayload(community, item.hash);
    keep(item.hash, text);
    return text;
  }
  const text = await fetchCss(item.ref);
  if (textHash(text) !== item.hash) return null;
  keep(item.hash, text);
  return text;
}

/** The item a link on the community site points at: its sync URL or its page. */
export function communityItemId(url: string, base: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== new URL(base).origin) return null;
    return (
      /^\/(?:s|i)\/([a-z0-9]+)(?:[@/]|$)/.exec(parsed.pathname)?.[1] ?? null
    );
  } catch {
    return null;
  }
}

/** A community item at the newest version this app can run. */
export async function communityCssItem(
  base: string,
  card: Pick<CommunityCard, 'id'> & { name?: string },
  tag: string | null
): Promise<CssItem> {
  const [result] = await checkCommunity(base, [{ id: card.id }], tag);
  if (!result?.latest) throw new Error(result?.status ?? 'missing');
  keep(
    result.latest.payload,
    await communityPayload(base, result.latest.payload)
  );
  countInstall(base, card.id);
  return {
    kind: 'community',
    ref: card.id,
    name: card.name ?? result.name ?? card.id,
    version: result.latest.version,
    hash: result.latest.payload,
    on: true,
  };
}

export async function urlCssItem(url: string): Promise<CssItem> {
  const text = await fetchCss(url);
  const hash = textHash(text);
  keep(hash, text);
  const { hostname, pathname } = new URL(url);
  const file = pathname.split('/').filter(Boolean).pop();
  return { kind: 'url', ref: url, name: file ?? hostname, hash, on: true };
}

export type CssUpdate =
  | { kind: 'update'; next: CssItem; changelog?: string; major?: boolean }
  | { kind: 'removed' };

/** What changed since each item was applied, by its `ref`. */
export async function checkCssItems(
  items: CssItem[],
  community: string | null,
  tag: string | null
): Promise<Map<string, CssUpdate>> {
  const updates = new Map<string, CssUpdate>();
  const fromSite = items.filter((item) => item.kind === 'community');
  if (community && fromSite.length) {
    const results = await checkCommunity(
      community,
      fromSite.map((item) => ({ id: item.ref, version: item.version })),
      tag
    );
    for (const result of results) {
      const item = fromSite.find((i) => i.ref === result.id);
      if (!item) continue;
      if (result.status === 'removed')
        updates.set(item.ref, { kind: 'removed' });
      else if (result.status === 'update' && result.latest)
        updates.set(item.ref, {
          kind: 'update',
          next: {
            ...item,
            version: result.latest.version,
            hash: result.latest.payload,
          },
          changelog: result.latest.changelog,
          major: result.major,
        });
    }
  }
  await Promise.all(
    items
      .filter((item) => item.kind === 'url')
      .map(async (item) => {
        const text = await fetchCss(item.ref).catch(() => null);
        if (text === null) return;
        const hash = textHash(text);
        if (hash === item.hash) return;
        keep(hash, text);
        updates.set(item.ref, { kind: 'update', next: { ...item, hash } });
      })
  );
  return updates;
}

/** Keeps an update's CSS on this device before the item points at it. */
export async function fetchUpdate(
  next: CssItem,
  community: string | null
): Promise<CssItem> {
  if (next.kind === 'community' && community && storedCss(next.hash) === null)
    keep(next.hash, await communityPayload(community, next.hash));
  return next;
}
