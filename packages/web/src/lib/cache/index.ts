import { settings } from '@/lib/settings';
import { storage } from '@/lib/storage';
import type { UserDto } from '@/lib/jellyfin/types';
import {
  prune,
  removeAll,
  removeCategory,
  removeScope,
  savedImageUrls,
  type CacheCategory,
} from './store';

declare global {
  interface Window {
    renderer?: { clearPictures(): void };
  }
}

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: {
      /** Saved on the device under this category; unsaved without it. */
      cache?: CacheCategory;
      /** False for an answer that isn't saved. */
      keep?: (data: unknown) => boolean;
    };
  }
}

const USER_KEY = 'aiostreams-web-saved-user:';

/** Scopes signed out of this session, whose answers still on the way aren't saved. */
const signedOut = new Set<string>();

export const isSignedOut = (scope: string): boolean => signedOut.has(scope);

export function saving(category: CacheCategory): boolean {
  return (
    settings.cache.enabled.read() && settings.cache.categories[category].read()
  );
}

let savedArtwork: Set<string> | null = null;

void savedImageUrls().then(
  (urls) => (savedArtwork = urls),
  () => undefined
);

/** False only for an image known not to be saved, which then skips the read. */
export function maybeSaved(url: string): boolean {
  return !savedArtwork || savedArtwork.has(url);
}

export function noteSaved(url: string): void {
  savedArtwork?.add(url);
}

let pruneTimer: ReturnType<typeof setTimeout> | undefined;
/** What the last prune counted and what was saved since, so it only reads every entry again once the limit could be passed. */
let counted: number | null = null;
let savedSince = 0;

const maxBytes = () => settings.cache.maxSizeMb.read() * 1_000_000;

export function pruneCache(): Promise<void> {
  const before = savedSince;
  return prune(maxBytes())
    .then(({ total, removed }) => {
      counted = total;
      savedSince -= before;
      for (const id of removed) savedArtwork?.delete(id);
    })
    .catch(() => undefined);
}

export function schedulePrune(bytes: number): void {
  savedSince += bytes;
  if (counted !== null && counted + savedSince <= maxBytes()) return;
  clearTimeout(pruneTimer);
  pruneTimer = setTimeout(() => void pruneCache(), 10_000);
}

/** The signed-in user, so the app can open before the server answers. */
export function savedUser(base: string, userId: string): UserDto | null {
  if (!saving('account')) return null;
  const user = storage.get<UserDto>(USER_KEY + base);
  return user?.Id === userId ? user : null;
}

export function saveUser(base: string, user: UserDto): void {
  signedOut.delete(`${base}|${user.Id}`);
  if (saving('account')) storage.set(USER_KEY + base, user);
}

function forgetSavedUsers(): void {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(USER_KEY)) localStorage.removeItem(key);
  } catch {}
}

export function forgetSavedUser(base: string): void {
  storage.remove(USER_KEY + base);
}

export function forgetUser(base: string, userId: string | undefined): void {
  forgetSavedUser(base);
  if (!userId) return;
  signedOut.add(`${base}|${userId}`);
  void removeScope(`${base}|${userId}`).catch(() => undefined);
}

function forgetArtwork(): void {
  savedArtwork = new Set();
  window.renderer?.clearPictures();
}

export async function clearCategory(category: CacheCategory): Promise<void> {
  if (category === 'account') forgetSavedUsers();
  if (category === 'artwork') forgetArtwork();
  await removeCategory(category);
}

export async function clearCache(): Promise<void> {
  forgetSavedUsers();
  forgetArtwork();
  await removeAll();
}

export { CACHE_CATEGORIES, usage, type CacheCategory } from './store';
