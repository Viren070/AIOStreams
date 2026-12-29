import type { StatusResponse } from '@aiostreams/core';

export type CommunityKind =
  'template' | 'formatter' | 'css' | 'regexes' | 'expressions';

export interface CommunityCard {
  id: string;
  slug: string;
  kind: CommunityKind;
  name: string;
  summary: string;
  tags: string[];
  author: { handle: string; displayName: string } | null;
  likes: number;
  installs: number;
  version: string | null;
  vouched: boolean;
  /** A formatter's two templates, for its preview. */
  formatter: { name: string; description: string } | null;
}

export interface CheckResult {
  id: string;
  name?: string;
  status: 'current' | 'update' | 'incompatible' | 'removed' | 'missing';
  major?: boolean;
  latest?: { version: string; payload: string; changelog: string };
}

/** The site and this build's tag, or null when the instance turned the site off. */
export function communityOf(status: StatusResponse | null) {
  const base = status?.settings.community?.url;
  if (!base) return null;
  return { base, tag: status.channel === 'dev' ? null : status.tag || null };
}

export type Community = NonNullable<ReturnType<typeof communityOf>>;

async function json<T>(response: Response): Promise<T> {
  if (!response.ok)
    throw new Error(`The community site answered ${response.status}`);
  return (await response.json()) as T;
}

export const itemPage = (
  community: Community,
  item: { id: string; slug?: string }
) => `${community.base}/i/${item.id}${item.slug ? `/${item.slug}` : ''}`;

export const syncUrl = (community: Community, id: string) =>
  `${community.base}/s/${id}`;

/** The item a link on the community site points at: its sync URL or its page. */
export function communityItemId(url: string): string | null {
  try {
    return (
      /^\/(?:s|i)\/([a-z0-9]+)(?:[@/]|$)/.exec(new URL(url).pathname)?.[1] ??
      null
    );
  } catch {
    return null;
  }
}

export function isCommunityUrl(
  url: string,
  community: Community | null
): boolean {
  if (!community) return false;
  try {
    return new URL(url).origin === new URL(community.base).origin;
  } catch {
    return false;
  }
}

/** Community URLs answer with the newest version this build can run. */
export function withTag(url: string, community: Community | null): string {
  if (!community?.tag || !isCommunityUrl(url, community)) return url;
  const parsed = new URL(url);
  if (!parsed.searchParams.has('tag'))
    parsed.searchParams.set('tag', community.tag);
  return parsed.toString();
}

export type CommunityListing = CommunityCard & { page: string };

export async function browseCommunity(
  community: Community,
  query: {
    kind: CommunityKind;
    q?: string;
    tags?: string;
    sort?: string;
    cursor?: number;
  }
): Promise<{ items: CommunityCard[]; next: number | null; total: number }> {
  const params = new URLSearchParams({
    kind: query.kind,
    cursor: String(query.cursor ?? 0),
  });
  if (query.q) params.set('q', query.q);
  if (query.tags) params.set('tags', query.tags);
  if (query.sort) params.set('sort', query.sort);
  if (community.tag) params.set('compat', community.tag);
  return json(await fetch(`${community.base}/v1/items?${params}`));
}

export async function communityTags(community: Community, kind: CommunityKind) {
  const { tags } = await json<{ tags: { tag: string; count: number }[] }>(
    await fetch(`${community.base}/v1/tags?kind=${kind}`)
  );
  return tags;
}

export async function checkCommunity(
  community: Community,
  items: { id: string; version?: string }[]
): Promise<CheckResult[]> {
  if (!items.length) return [];
  const response = await fetch(`${community.base}/v1/items/check`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items, tag: community.tag ?? undefined }),
  });
  return (await json<{ items: CheckResult[] }>(response)).items;
}

export async function communityPayload<T = unknown>(
  community: Community,
  sha: string
): Promise<T> {
  return json<T>(await fetch(`${community.base}/v1/payloads/${sha}`));
}

export function countInstall(community: Community, id: string): void {
  void fetch(`${community.base}/v1/items/${id}/installs`, {
    method: 'POST',
  }).catch(() => undefined);
}

/**
 * Opens the site's submit page and hands it the payload once it says it's
 * ready; the person signs in there and sends it themselves.
 */
export function shareToCommunity(
  community: Community,
  share: {
    kind: CommunityKind;
    payload: unknown;
    name?: string;
    summary?: string;
  }
): boolean {
  const origin = new URL(community.base).origin;
  const popup = window.open(
    `${community.base}/submit`,
    'aiostreams-share',
    'popup,width=900,height=900'
  );
  if (!popup) return false;
  const onMessage = (event: MessageEvent) => {
    if (event.source !== popup || event.origin !== origin) return;
    if ((event.data as { type?: string })?.type !== 'community:ready') return;
    popup.postMessage(
      { type: 'aiostreams:share', ...share, build: community.tag ?? undefined },
      origin
    );
    window.removeEventListener('message', onMessage);
  };
  window.addEventListener('message', onMessage);
  return true;
}
