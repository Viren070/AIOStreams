import type { HistoryLocation, HistoryState } from '@tanstack/react-router';
import { currentHost } from './hosts';
import { to } from './paths';

interface Entry {
  key: string;
  title: string;
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    titleEntryKey?: string;
    previousTitleEntry?: Entry;
    playbackTitle?: string;
  }
}

const titlePrefix = to.item('');
const storagePrefix = 'aiostreams-title-history:';
const changed = new Map<string, string>();

/** The preceding slot travels with the history entry, not the rendered page. */
export function titleHistoryState(
  location: HistoryLocation,
  path: string,
  replace?: boolean,
  playbackTitle?: string
): HistoryState | undefined {
  if (currentHost().name !== 'android-app') return;
  const { pathname, search, state } = location;
  const key = state.titleEntryKey ?? state.__TSR_key ?? state.key;
  if (!key) return;
  const title = pathname.startsWith(titlePrefix) ? pathname + search : '';
  if (!replace) return { previousTitleEntry: { key, title }, playbackTitle };

  const nextTitle = path.startsWith(titlePrefix) ? path.split('#', 1)[0] : '';
  if (nextTitle !== title) {
    // Replacing a slot doesn't discard its forward entries. Keep their reference valid.
    changed.set(key, nextTitle);
    try {
      sessionStorage.setItem(storagePrefix + key, nextTitle);
    } catch {
      // Still usable until reload when the WebView denies storage.
    }
  }
  return {
    titleEntryKey: key,
    previousTitleEntry: state.previousTitleEntry,
    // Changing versions of the same item doesn't change its title page.
    playbackTitle:
      playbackTitle ??
      (path.split('?')[0] === pathname ? state.playbackTitle : undefined),
  };
}

export const playbackTitlePage = (): string | undefined =>
  window.history.state?.playbackTitle;

export function previousTitlePage(): string | undefined {
  const entry: Entry | undefined = window.history.state?.previousTitleEntry;
  if (!entry) return;
  let title = changed.get(entry.key);
  if (title === undefined) {
    try {
      title = sessionStorage.getItem(storagePrefix + entry.key) ?? undefined;
    } catch {
      // Use the original snapshot when storage is unavailable.
    }
  }
  return (title ?? entry.title) || undefined;
}
