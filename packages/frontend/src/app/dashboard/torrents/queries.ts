import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  LibraryTorrent,
  TorrentDetails,
  TorrentOverview,
} from '@aiostreams/core';
import { api } from '@/lib/api';

export type { LibraryTorrent, TorrentDetails, TorrentOverview };

const ROOT = ['dashboard', 'torrents'] as const;

export function useTorrents() {
  return useQuery({
    queryKey: ROOT,
    queryFn: () => api<TorrentOverview>('/dashboard/torrents'),
    refetchInterval: 5_000,
  });
}

export function useTorrent(hash: string | null) {
  return useQuery({
    queryKey: [...ROOT, hash],
    enabled: !!hash,
    queryFn: () =>
      api<TorrentDetails>(`/dashboard/torrents/${encodeURIComponent(hash!)}`),
    refetchInterval: 2_000,
  });
}

/** Deletes what the engine holds of it too. */
export function useRemoveTorrent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (hash: string) =>
      api<{ removed: boolean }>(
        `DELETE /dashboard/torrents/${encodeURIComponent(hash)}`
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ROOT }),
  });
}
