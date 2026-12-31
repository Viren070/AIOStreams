import React from 'react';
import { tvLayout } from '@/lib/device';
import { currentHost } from '@/lib/hosts';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { goBack, goBackInApp, itemPath, navigate, to } from '@/lib/paths';
import { settings } from '@/lib/settings';
import { playbackTitlePage, previousTitlePage } from '@/lib/title-history';
import { chosenPlayer } from './player-choice';

/** The title the player plays, which plays on in the mini player while pages open over it. */
export interface Playback {
  itemId: string;
  sourceId: string;
  startMs: number;
  playlist?: string;
  titlePage?: string;
}

/** A link from search, played outside any title. */
export interface LinkPlayback {
  link: string;
  /** Where the link's own name says nothing, as with a file another app opened. */
  name?: string;
  startMs?: number;
  /** Another app's ask, which plays anew even for the same link. */
  request?: string;
}

/** `docked` when it plays in a page's preview, which Back from the player returns to. */
export type Playing = (Playback | LinkPlayback) & {
  mini: boolean;
  docked?: boolean;
};

let current: Playing | null = null;
/** A channel zapped to in the player keeps the preview Back returns to. */
let zapping = false;
/** What leaving the player's page does, when the player itself chose. */
let leaving: 'keep' | 'stop' | null = null;
/** The playback whose stop is already navigating away. */
let stopping: Playing | null = null;
const listeners = new Set<() => void>();

function set(next: typeof current) {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const usePlayback = () =>
  React.useSyncExternalStore(subscribe, () => current);

export const playbackNow = () => current;

export const playbackIsStopping = () =>
  current !== null && current === stopping;

export const titleOf = (
  playing: Playing | null
): Extract<Playing, Playback> | null =>
  playing && 'itemId' in playing ? playing : null;

export const playbackKey = (playing: Playback | LinkPlayback): string =>
  'link' in playing
    ? `link|${playing.link}|${playing.request ?? ''}`
    : `${playing.itemId}|${playing.sourceId}|${playing.playlist ?? ''}`;

const onPlayerPage = () => /^#\/play\/(?!trailer\/)/.test(window.location.hash);

/** Apps that can draw their video small over the page, and the page's own video. */
function framed(): boolean {
  const host = currentHost();
  return host.player
    ? !!host.playerFeatures?.includes('miniPlayer')
    : !host.play;
}

export const canMinimise = (): boolean => !tvLayout() && framed();

/** On Android, Back leaves playback; the mini player is opened separately. */
export function playerBack() {
  return currentHost().name === 'android-app'
    ? settings.player.androidBack.read()
    : settings.player.back.read();
}

/** A page's preview, which TVs show too, needs the app's own player. */
export const canPreview = (): boolean =>
  framed() && chosenPlayer().kind === 'app';

/** The player's page opened: what already plays grows back, anything else starts afresh. */
export function openPlayback(next: Playback | LinkPlayback): void {
  if (current && playbackKey(current) === playbackKey(next)) {
    if (current.mini) set({ ...current, mini: false });
    return;
  }
  set({ ...next, mini: false, docked: zapping || undefined });
  zapping = false;
}

/**
 * The player's page closed: a title plays on in the mini player when the
 * player asked to, else after a page opened from it, or after Back where the
 * setting says so.
 */
export function leftPlayback(how: 'back' | 'forward' | 'replace'): void {
  const chosen = leaving;
  leaving = null;
  stopping = null;
  if (!current) return;
  const keep =
    chosen === 'keep' ||
    (chosen === null && !launched && how === 'back' && !!current.docked) ||
    (chosen === null &&
      canMinimise() &&
      !launched &&
      (how === 'forward' || (how === 'back' && playerBack() === 'minimise')));
  set(keep ? { ...current, mini: true } : null);
}

/** A player launched outside the page, which has no video for the mini player. */
let launched = false;

export function setLaunched(on: boolean): void {
  launched = on;
}

export function minimisePlayback(fallback: string): void {
  leaving = 'keep';
  goBackInApp(fallback);
}

function beginStop(): boolean {
  if (!onPlayerPage() || !current || playbackIsStopping()) return false;
  stopping = current;
  leaving = 'stop';
  return true;
}

/** Leaves the player's page and stops, whatever Back does. */
export function stopPlayback(fallback: string): void {
  if (!beginStop()) return;
  if (currentHost().name === 'android-app') goBackInApp(fallback);
  else goBack(fallback);
}

export const titlePageOf = (item: BaseItemDto) =>
  currentHost().name === 'android-app' &&
  (item.Type === 'Movie' || (item.Type === 'Episode' && item.SeriesId))
    ? itemPath(item)
    : undefined;

function sameTitlePage(
  path: string,
  previousPage: string | undefined
): boolean {
  if (!previousPage) return false;
  const [previousTitle, previousSearch] = previousPage.split('?');
  // A show's episode and season change its selection, not its history destination.
  return (
    previousTitle === path.split('?')[0] &&
    !new URLSearchParams(previousSearch).has('pick')
  );
}

/** Explicit Back from a title, not the end of playback or a link without a title. */
export function backFromTitlePlayback(
  itemId: string,
  item: BaseItemDto | undefined
): void {
  const path =
    playerBack() === 'title'
      ? ((item && titlePageOf(item)) ?? playbackTitlePage())
      : undefined;
  if (!path) return stopPlayback(to.item(itemId));
  if (!beginStop()) return;
  if (sameTitlePage(path, previousTitlePage())) goBackInApp(path);
  else navigate(path, { replace: true });
}

export function closePlayback(): void {
  set(null);
}

/** Opens a player's page in place of the one showing, so Back leaves both. */
export function playInPlace(path: string): void {
  navigate(path, { replace: onPlayerPage() });
}

function openPlayer(next: Playback, replace?: boolean): void {
  const { itemId, sourceId, startMs, playlist, titlePage } = next;
  navigate(to.play(itemId, sourceId, startMs, playlist), {
    replace,
    playbackTitle: titlePage,
  });
}

/** Carries a known title destination even before the player fetches details. */
export function playTitle(
  item: BaseItemDto,
  {
    replace,
    ...next
  }: Omit<Playback, 'itemId' | 'titlePage'> & {
    replace?: boolean;
  }
): void {
  openPlayer(
    { ...next, itemId: item.Id!, titlePage: titlePageOf(item) },
    replace
  );
}

export function expandPlayback(): void {
  if (!current) return;
  if ('link' in current) {
    const { link, name, request } = current;
    navigate(to.link(link, { name, request }));
    return;
  }
  openPlayer(current);
}

/** A title the player moves on to lists its versions on its page; in the mini player, it stops. */
export function listVersionsFromPlayer(path: string): void {
  if (onPlayerPage()) navigate(path, { replace: true });
  else closePlayback();
}

/** Plays in the page's preview; the title already there opens full screen. */
export function playDocked(next: Playback): void {
  if (current?.docked && titleOf(current)?.itemId === next.itemId)
    return expandPlayback();
  set({ ...next, mini: true, docked: true });
}

export function zapTo(next: Playback): void {
  zapping = !!current?.docked && onPlayerPage();
  playOn(next);
}

/** A title the player moves on to: its page shows it, or the mini player plays it on. */
export function playOn(next: Playback): void {
  if (onPlayerPage()) openPlayer(next, true);
  else set({ ...next, mini: true, docked: current?.docked });
}
