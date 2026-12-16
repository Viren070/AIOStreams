import React from 'react';
import type { EngineLibraryItem } from './queries';

/** What an item's controls can do; the page owns the dialogs and toasts. */
export interface LibraryActions {
  browse(item: EngineLibraryItem): void;
  details(item: EngineLibraryItem): void;
  block(items: EngineLibraryItem[]): void;
  unblock(items: EngineLibraryItem[]): void;
  requeue(items: EngineLibraryItem[]): void;
  repair(item: EngineLibraryItem): void;
  remove(items: EngineLibraryItem[]): void;
  setKept(item: EngineLibraryItem, keep: boolean): void;
  setProtected(item: EngineLibraryItem, value: boolean): void;
}

/** A usenet entry imports again from its source NZB, which some lack. */
export const canRequeue = (item: EngineLibraryItem): boolean =>
  item.kind === 'torrent' || !!item.usenet.nzbUrl;

export const LibraryActionsContext = React.createContext<LibraryActions | null>(
  null
);

export function useLibraryActions(): LibraryActions {
  const actions = React.useContext(LibraryActionsContext);
  if (!actions) throw new Error('library actions used outside the library');
  return actions;
}
