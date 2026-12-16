import { useQuery } from '@tanstack/react-query';
import type {
  ActivityWindow,
  TorrentActivity,
  TorrentActivityRow,
  TorrentLive,
} from '@aiostreams/core';
import { api } from '@/lib/api';

export type { TorrentActivity, TorrentActivityRow, TorrentLive };

const ROOT = ['engine', 'torrents'] as const;

/** Null while the torrent engine isn't running. */
export function useTorrentLive(enabled = true) {
  return useQuery({
    queryKey: [...ROOT, 'live'],
    queryFn: () => api<TorrentLive | null>('/dashboard/torrents/live'),
    enabled,
    refetchInterval: 2_000,
  });
}

export function useTorrentActivity(window: ActivityWindow, enabled = true) {
  return useQuery({
    queryKey: [...ROOT, 'activity', window],
    queryFn: () =>
      api<TorrentActivity>(`/dashboard/torrents/activity?window=${window}`),
    enabled,
    refetchInterval: 30_000,
  });
}
