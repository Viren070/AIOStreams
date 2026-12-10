import { config as appConfig } from '../config/index.js';

export function communityUrl(): string | null {
  return appConfig.community.url;
}

/** This build's release tag, which the site maps to a position on main; dev builds have none. */
export function communityTag(): string | null {
  if (appConfig.bootstrap.channel === 'dev') return null;
  return appConfig.bootstrap.tag || null;
}

export function isCommunityUrl(url: string): boolean {
  const base = communityUrl();
  if (!base) return false;
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

/** Community URLs answer with the newest version this build can run. */
export function withBuild(url: string): string {
  const tag = communityTag();
  if (!tag || !isCommunityUrl(url)) return url;
  const parsed = new URL(url);
  if (!parsed.searchParams.has('tag')) parsed.searchParams.set('tag', tag);
  return parsed.toString();
}
