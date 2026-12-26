import React from 'react';
import { ticksToMs } from '@/lib/format';
import { useVersionPicker } from '@/features/versions/version-picker';
import { useSession } from './session';
import type { JellyfinClient } from './client';
import type { BaseItemDtoQueryResult, PickableUser } from './types';

import { aeroResumeTarget, aeroSeriesIds, findAeroLaunchItem, MAX_AERO_ITEMS, projectAeroItems, rememberAeroSnapshot, type AeroSnapshot } from './aero-items';

const NONCE = /^[0-9a-f]{32}$/;

/** Share only on a verified request for the active, non-PIN profile. */
export function useAeroSharing(client?: JellyfinClient, userId?: string): { stop(): void } {
  const bridge = window.aiostreamsApp;
  const available = !!client && !!userId && bridge?.platform === 'tizen' && bridge.aeroSharing === true;
  const grant = React.useRef(false);
  const generation = React.useRef(0);
  const latest = React.useRef<AeroSnapshot[]>([]);
  const stop = React.useCallback(() => {
    grant.current = false;
    generation.current++;
    latest.current = [];
  }, []);
  React.useLayoutEffect(() => {
    stop();
    if (!available || !bridge || !client || !userId) return;
    let active = true;
    grant.current = true;
    const canShare = async () => {
      const users = await client.get<PickableUser[]>('/AIOStreams/Users');
      return users.find((entry) => entry.user.Id === userId)?.needs === null;
    };
    const unsubscribe = bridge.subscribe((message) => {
      if (message.type !== 'aero-read' && message.type !== 'aero-open') return;
      const { nonce } = message;
      if (!NONCE.test(nonce)) return;
      const version = ++generation.current;
      const valid = () => active && grant.current && version === generation.current;
      if (message.type === 'aero-open') {
        const log = (message: string) => bridge.send({ type: 'log', level: 'info', message: 'AeroCW: ' + message });
        log('webpage received launch');
        const item = findAeroLaunchItem(latest.current, nonce, message.id, Date.now());
        if (!valid() || !item) { log('no matching active snapshot or item'); return; }
        void canShare().then((allowed) => {
          if (!allowed || !valid()) { log('profile or request no longer active'); return; }
          if (aeroResumeTarget.resume(client, userId, item)) {
            log('native resume requested');
          } else log('active playback target unavailable');
        }).catch(() => log('native resume failed'));
        return;
      }
      const send = (records: ReturnType<typeof projectAeroItems>) => {
        if (active && generation.current === version) {
          if (!records.length) latest.current = [];
          bridge.send({ type: 'aero-result', nonce, records });
        }
      };
      if (!valid()) { send([]); return; }
      void (async () => {
        try {
          if (!(await canShare()) || !valid()) { send([]); return; }
          const result = await client.get<BaseItemDtoQueryResult>('/UserItems/Resume', {
            userId, Limit: MAX_AERO_ITEMS * 4, MediaTypes: 'Video',
          });
          if (!valid()) return;
          const items = result.Items ?? [];
          const series = new Map<string, string>();
          // One bounded request, with a short deadline. Failed artwork must not
          // hide a valid resume feed or keep the TV waiting.
          const ids = aeroSeriesIds(items);
          if (ids.length) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 2500);
            try {
              const shows = await client.get<BaseItemDtoQueryResult>(
                '/Items', { userId, Ids: ids.join(',') }, controller.signal
              );
              for (const show of shows.Items ?? []) {
                if (show.Id && ids.includes(show.Id) && show.Type === 'Series' && show.ProviderIds?.Imdb)
                  series.set(show.Id, show.ProviderIds.Imdb);
              }
            } catch { /* The resume list remains usable without the artwork. */ }
            finally { clearTimeout(timeout); }
          }
          if (!valid()) return;
          const records = projectAeroItems(items, series);
          const selected = items.filter((item) => records.some((r) => r.id === item.Id));
          latest.current = rememberAeroSnapshot(latest.current, nonce, selected, Date.now());
          send(records);
        } catch { send([]); }
      })();
    });
    return () => {
      active = false;
      grant.current = false;
      generation.current++;
      latest.current = [];
      unsubscribe();
    };
  }, [available, bridge, client, userId, stop]);

  return { stop };
}


/** Mounted inside the normal version picker; no title/trailer page is opened. */
export function AeroResumeTarget() {
  const { client, user } = useSession();
  const picker = useVersionPicker();
  React.useLayoutEffect(() => {
    const bridge = window.aiostreamsApp;
    if (!user.Id || bridge?.platform !== 'tizen' || bridge.aeroSharing !== true) return;
    return aeroResumeTarget.register(client, user.Id, (item) => {
      picker.play(item, { startMs: ticksToMs(item.UserData?.PlaybackPositionTicks) });
    });
  }, [client, user.Id, picker]);
  return null;
}
