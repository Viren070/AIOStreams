import React from 'react';
import { ticksToMs } from '@/lib/format';
import { useVersionPicker } from '@/features/versions/version-picker';
import { useSession } from './session.js';
import type { JellyfinClient } from './client.js';
import type { BaseItemDtoQueryResult, PickableUser } from './types.js';

import {
  AERO_READ_BUDGET_MS,
  AERO_REQUEST_TIMEOUT_MS,
  aeroResumeTarget,
  aeroSeriesIds,
  createAeroRequestGate,
  findAeroLaunchItem,
  MAX_AERO_ITEMS,
  projectAeroItems,
  rememberAeroSnapshot,
  withAeroDeadline,
  type AeroSnapshot,
} from './aero-items.js';

const NONCE = /^[0-9a-f]{32}$/;

/** Share only on a verified request for the active, non-PIN profile. */
export function useAeroSharing(client?: JellyfinClient, userId?: string): { stop(): () => void } {
  const bridge = window.aiostreamsApp;
  const available = !!client && !!userId && bridge?.platform === 'tizen' && bridge.aeroSharing === true;
  const gate = React.useRef(createAeroRequestGate());
  const latest = React.useRef<AeroSnapshot[]>([]);
  const stop = React.useCallback(() => {
    latest.current = [];
    return gate.current.stop();
  }, []);
  React.useLayoutEffect(() => {
    stop();
    if (!available || !bridge || !client || !userId) return;
    let active = true;
    gate.current.start();
    const canShare = async (timeoutMs = AERO_REQUEST_TIMEOUT_MS) => {
      const users = await withAeroDeadline(
        (signal) => client.get<PickableUser[]>('/AIOStreams/Users', undefined, signal),
        timeoutMs
      );
      return users.find((entry) => entry.user.Id === userId)?.needs === null;
    };
    const unsubscribe = bridge.subscribe((message) => {
      if (message.type !== 'aero-read' && message.type !== 'aero-open') return;
      const { nonce } = message;
      if (!NONCE.test(nonce)) return;
      const request = gate.current.begin(message.type === 'aero-open' ? 'open' : 'read');
      const valid = () => active && request.valid();
      if (message.type === 'aero-open') {
        const log = (message: string) => bridge.send({ type: 'log', level: 'info', message: 'AeroCW: ' + message });
        log('webpage received launch');
        const item = findAeroLaunchItem(latest.current, nonce, message.id, Date.now());
        if (!valid() || !item) { log('no matching active snapshot or item'); return; }
        void canShare().then((allowed) => {
          if (!allowed || !valid()) { log('profile or request no longer active'); return; }
          const current = findAeroLaunchItem(latest.current, nonce, message.id, Date.now());
          if (!current) { log('lease expired before resume'); return; }
          if (aeroResumeTarget.resume(client, userId, current)) {
            log('native resume requested');
          } else log('active playback target unavailable');
        }).catch(() => log('native resume failed'));
        return;
      }
      const send = (records: ReturnType<typeof projectAeroItems>) => {
        if (active && request.current()) {
          if (!records.length) latest.current = [];
          bridge.send({ type: 'aero-result', nonce, records });
        }
      };
      if (!valid()) { send([]); return; }
      void (async () => {
        const deadline = performance.now() + AERO_READ_BUDGET_MS;
        const remaining = () => deadline - performance.now();
        const requestBudget = () => Math.min(AERO_REQUEST_TIMEOUT_MS, remaining());
        try {
          if (!(await canShare(requestBudget())) || !valid()) { send([]); return; }
          const result = await withAeroDeadline(
            (signal) => client.get<BaseItemDtoQueryResult>('/UserItems/Resume', {
              userId, Limit: MAX_AERO_ITEMS * 4, MediaTypes: 'Video',
            }, signal),
            requestBudget()
          );
          if (!valid()) return;
          const items = result.Items ?? [];
          const series = new Map<string, string>();
          // One bounded request, with a short deadline. Failed artwork must not
          // hide a valid resume feed or keep the TV waiting.
          const ids = aeroSeriesIds(items);
          const artworkBudget = Math.min(AERO_REQUEST_TIMEOUT_MS, remaining() - AERO_REQUEST_TIMEOUT_MS);
          if (ids.length && artworkBudget > 0) {
            try {
              const shows = await withAeroDeadline(
                (signal) => client.get<BaseItemDtoQueryResult>(
                  '/Items', { userId, Ids: ids.join(',') }, signal
                ),
                artworkBudget
              );
              for (const show of shows.Items ?? []) {
                if (show.Id && ids.includes(show.Id) && show.Type === 'Series' && show.ProviderIds?.Imdb)
                  series.set(show.Id, show.ProviderIds.Imdb);
              }
            } catch { /* The resume list remains usable without the artwork. */ }
          }
          // A PIN may have been set while resume/artwork data was loading.
          // Recheck immediately before the feed leaves this session.
          if (!valid()) return;
          if (!(await canShare(requestBudget())) || !valid() || remaining() <= 0) { send([]); return; }
          const records = projectAeroItems(items, series);
          const selected = items.filter((item) => records.some((r) => r.id === item.Id));
          if (!valid() || remaining() <= 0) { send([]); return; }
          latest.current = rememberAeroSnapshot(latest.current, nonce, selected, Date.now());
          send(records);
        } catch { send([]); }
      })();
    });
    return () => {
      active = false;
      stop();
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
