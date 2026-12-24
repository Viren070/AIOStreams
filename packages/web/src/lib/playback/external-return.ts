import { t } from '@lingui/core/macro';
import React from 'react';
import { useRouterState } from '@tanstack/react-router';
import { toast } from '@/lib/toast';
import { currentHost, inBrowser } from '@/lib/hosts';
import { itemPath } from '@/lib/paths';
import { PlaybackReporter } from './reporter';
import { shortOfTitle } from './sources';
import { useRefreshAll } from '@/lib/jellyfin/watch-state';
import { useSession } from '@/lib/jellyfin/session';
import { clock, ticksToMs } from '@/lib/format';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';

/**
 * The item's page, marked with what played, for a player that reports where it
 * stopped: a browser tab reopens it by its address, the apps by their link.
 */
export function externalReturnUrl(
  item: BaseItemDto,
  source: SourceInfo,
  template: string
): string | undefined {
  const app = !!currentHost().returnLinks;
  if (!app && !inBrowser()) return undefined;
  // A player an intent link opens answers only the Android app that opened it.
  if (!app && template.startsWith('intent:')) return undefined;
  const path = itemPath(item);
  const marks = new URLSearchParams({ played: item.Id!, source: source.Id! });
  const runtime = Math.round(ticksToMs(item.RunTimeTicks) / 1000);
  if (runtime > 0) marks.set('runtime', String(runtime));
  const marked = `${path}${path.includes('?') ? '&' : '?'}${marks}`;
  if (app) return `aiostreams://return${marked}`;
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#${marked}`;
}

const MARKS = [
  'played',
  'source',
  'runtime',
  'position',
  'duration',
  'finished',
  'lastPlayedUrl',
];

/** Saves the position a player sent back, which lands before or after the hash depending on the player. */
export function useExternalReturn() {
  const { client, user } = useSession();
  const refreshAll = useRefreshAll();
  // A return to a page already open changes only the hash.
  const href = useRouterState({ select: (s) => s.location.href });
  React.useEffect(() => {
    const { hash } = window.location;
    const split = hash.includes('?') ? hash.indexOf('?') : hash.length;
    const hashPath = hash.slice(0, split);
    // A player that sees no query before the hash may start its own with another `?`.
    const hashQuery = hash.slice(split + 1).replace(/\?/g, '&');
    const query = new URLSearchParams(window.location.search);
    const inHash = new URLSearchParams(hashQuery);
    const read = (key: string) => query.get(key) ?? inHash.get(key);
    const itemId = read('played');
    const sourceId = read('source');
    if (!itemId || !sourceId) return;
    const ms = Number(read('position')) * 1000;
    // A player that played to the end may not say where that was.
    const finished = read('finished') === '1';
    const lengthMs = Number(read('duration')) * 1000;
    const runtimeMs = Number(read('runtime')) * 1000;

    for (const key of MARKS) inHash.delete(key);
    const rest = inHash.toString();
    // The router reads its place in the history from the entry's state.
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${hashPath}${rest ? `?${rest}` : ''}`
    );
    if (shortOfTitle(lengthMs, runtimeMs)) return;
    if (finished) {
      void client
        .post(`/UserPlayedItems/${itemId}`, undefined, { userId: user.Id })
        .then(() => {
          void refreshAll();
          toast.success(t`Marked as watched`);
        });
      return;
    }
    if (!(ms > 0) || (lengthMs > 0 && ms > lengthMs)) return;
    void new PlaybackReporter(
      client,
      { itemId, mediaSourceId: sourceId },
      () => ({ ms, paused: true })
    )
      .stop()
      .then(() => {
        void refreshAll();
        const at = clock(ms);
        toast.success(t`Saved your place at ${at}`);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href]);
}
