import { currentHost } from '@/lib/hosts';
import { appBridge, appKind } from '@/lib/hosts/shell/bridge';
import { useServerInfo } from '@/lib/jellyfin/server-info';

export interface CommunityCard {
  id: string;
  slug: string;
  kind: string;
  name: string;
  summary: string;
  tags: string[];
  author: { handle: string; displayName: string } | null;
  likes: number;
  installs: number;
  version: string | null;
  screenshot: string | null;
}

export type CheckStatus =
  'current' | 'update' | 'incompatible' | 'removed' | 'missing';

export interface CheckResult {
  id: string;
  name?: string;
  status: CheckStatus;
  major?: boolean;
  latest?: { version: string; payload: string; changelog: string };
}

/** The app's own release in the desktop, Android and TV apps; the server's in a browser. */
export function appTag(serverTag: string | null): string | null {
  const bridge = appBridge();
  const kind = appKind();
  if (bridge && kind) {
    return `${kind === 'android-tv' ? 'android' : kind}-v${bridge.version}`;
  }
  const host = currentHost().name;
  if ((host === 'webos' || host === 'tizen') && __APP_VERSION__) {
    return `smart-tv-v${__APP_VERSION__}`;
  }
  return serverTag;
}

/** The server's community site, if it has one, and this app's release on it. */
export function useCommunity(): { base: string | null; tag: string | null } {
  const server = useServerInfo();
  return { base: server.community, tag: appTag(server.tag) };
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

export const syncUrl = (base: string, id: string) => `${base}/s/${id}`;

/** A sync URL answers with the newest version this app can run. */
export function withTag(
  url: string,
  base: string | null,
  tag: string | null
): string {
  if (!base || !tag || !url.startsWith(`${base}/s/`)) return url;
  const parsed = new URL(url);
  if (!parsed.searchParams.has('tag')) parsed.searchParams.set('tag', tag);
  return parsed.toString();
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`${response.status}`);
  return (await response.json()) as T;
}

export const communityPage = (
  base: string,
  item: { id: string; slug: string }
) => `${base}/i/${item.id}/${item.slug}`;

export const communityMedia = (base: string, sha: string) =>
  `${base}/v1/media/${sha}.webp`;

export async function browseCommunity(
  base: string,
  query: { kind: string; q?: string; tag: string | null; cursor?: number }
): Promise<{ items: CommunityCard[]; next: number | null }> {
  const params = new URLSearchParams({
    kind: query.kind,
    cursor: String(query.cursor ?? 0),
  });
  if (query.q) params.set('q', query.q);
  if (query.tag) params.set('compat', query.tag);
  return json(await fetch(`${base}/v1/items?${params}`));
}

export async function checkCommunity(
  base: string,
  items: { id: string; version?: string }[],
  tag: string | null
): Promise<CheckResult[]> {
  if (!items.length) return [];
  const response = await fetch(`${base}/v1/items/check`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items, tag: tag ?? undefined }),
  });
  return (await json<{ items: CheckResult[] }>(response)).items;
}

export async function communityPayload(
  base: string,
  sha: string
): Promise<string> {
  const response = await fetch(`${base}/v1/payloads/${sha}`);
  if (!response.ok) throw new Error(`${response.status}`);
  return response.text();
}

export function countInstall(base: string, id: string): void {
  void fetch(`${base}/v1/items/${id}/installs`, { method: 'POST' }).catch(
    () => undefined
  );
}
