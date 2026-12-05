import { useQuery } from '@tanstack/react-query';
import type {
  EngineDisk,
  EngineLibraryCounts,
  EngineLibraryKind,
  EngineProgramStatus,
  EngineRoute,
  EngineRouteFailure,
  EngineRouteLive,
  EngineRunState,
  TorrentOverview,
} from '@aiostreams/core';
import { api } from '@/lib/api';

export type {
  EngineRoute,
  EngineRouteFailure,
  EngineRouteLive,
  EngineRunState,
  TorrentOverview,
};

export interface EngineStatus {
  program: EngineProgramStatus;
  engines: Record<EngineLibraryKind, EngineRunState & { route: EngineRoute }>;
  library: EngineLibraryCounts;
  disk: EngineDisk;
}

/**
 * The program, where each engine stands, each one's part of the library, and
 * what each stores on disk.
 */
export function useEngineStatus() {
  return useQuery({
    queryKey: ['dashboard', 'engine', 'status'],
    queryFn: () => api<EngineStatus>('/dashboard/engine/status'),
    refetchInterval: 2_000,
  });
}

/** The torrent engine as a whole; read without starting it. */
export function useTorrentOverview() {
  return useQuery({
    queryKey: ['dashboard', 'torrents', 'overview'],
    queryFn: () => api<TorrentOverview>('/dashboard/torrents'),
    refetchInterval: 2_000,
  });
}
