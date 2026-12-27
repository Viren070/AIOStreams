import React from 'react';

/** The title the user is looking at or playing, for linking to a Discord profile. */
export interface OnScreenTitle {
  id: string;
  ids: string[];
  name: string;
  poster?: string;
  year?: string;
  type?: 'movie' | 'series' | 'anime';
}

let current: OnScreenTitle | null = null;
const listeners = new Set<() => void>();

function keyOf(title: OnScreenTitle | null): string {
  return title ? JSON.stringify(title) : '';
}

export function setOnScreenTitle(next: OnScreenTitle | null): void {
  if (keyOf(next) === keyOf(current)) return;
  current = next;
  for (const listener of listeners) listener();
}

export function onScreenTitle(): OnScreenTitle | null {
  return current;
}

export function useOnScreenTitle(): OnScreenTitle | null {
  return React.useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current
  );
}
