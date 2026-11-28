import React from 'react';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  EngineLibraryItem,
  EngineLibraryKind,
  EngineLibraryPage,
  EngineLibrarySort,
  EngineLibraryState,
  RepairOutcome,
  TorrentDetails,
  TorrentLibraryItem,
  UsenetLibraryFile,
  UsenetLibraryItem,
} from '@aiostreams/core';
import { api } from '@/lib/api';

export type {
  EngineLibraryItem,
  EngineLibraryKind,
  EngineLibrarySort,
  EngineLibraryState,
  RepairOutcome,
  TorrentDetails,
  TorrentLibraryItem,
  UsenetLibraryFile,
  UsenetLibraryItem,
};

const ROOT = ['dashboard', 'engine', 'library'] as const;

/** Selection and React keys: the two kinds' hashes share one id space. */
export function itemKey(item: Pick<EngineLibraryItem, 'kind' | 'id'>): string {
  return `${item.kind}:${item.id}`;
}

/** Whether an item changes without the library saying so: a swarm or a rebuild. */
function isMoving(item: EngineLibraryItem): boolean {
  return item.kind === 'torrent'
    ? !!item.torrent.swarm && !item.torrent.swarm.parked
    : !!item.usenet.rebuild?.running;
}

export interface LibraryQuery {
  kind?: EngineLibraryKind;
  states: EngineLibraryState[];
  search: string;
  sort: EngineLibrarySort;
  dir: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export function useEngineLibrary(query: LibraryQuery) {
  const qs = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
    sort: query.sort,
    dir: query.dir,
  });
  if (query.kind) qs.set('kind', query.kind);
  if (query.states.length) qs.set('states', [...query.states].sort().join());
  if (query.search.trim()) qs.set('q', query.search.trim());
  const search = qs.toString();
  return useQuery({
    queryKey: [...ROOT, 'page', search],
    queryFn: () =>
      api<EngineLibraryPage>(`/dashboard/engine/library?${search}`),
    // The last page stays up while the next loads, so the pager keeps its total.
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    // Library changes arrive over the stream; rates and progress don't.
    refetchInterval: (q) =>
      q.state.data?.items.some(isMoving) ? 3_000 : false,
  });
}

/** Refetches the library whenever the server says it changed. */
export function useEngineLibraryStream() {
  const qc = useQueryClient();
  React.useEffect(() => {
    const es = new EventSource('/api/v1/dashboard/engine/library/stream', {
      withCredentials: true,
    });
    es.onmessage = () => void qc.invalidateQueries({ queryKey: ROOT });
    // Browsers reconnect SSE on their own.
    return () => es.close();
  }, [qc]);
}

function useLibraryMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ROOT }),
  });
}

export interface BatchResult {
  added?: number;
  requeued?: number;
  failed: number;
  /** The first failure's message. */
  error?: string;
}

export function useAddNzbUrl() {
  return useLibraryMutation((url: string) =>
    api<{ status: string; failReason?: string }>(
      'POST /dashboard/usenet/library',
      { body: { url } }
    )
  );
}

export function useUploadNzb() {
  return useLibraryMutation((file: File) => {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('name', file.name);
    return api<{ status: string; failReason?: string }>(
      'POST /dashboard/usenet/library/upload',
      { body: form }
    );
  });
}

/** Adds magnets, info hashes, `.torrent` links and `.torrent` files. */
export function useAddTorrents() {
  return useLibraryMutation((input: { links?: string[]; files?: File[] }) => {
    const form = new FormData();
    if (input.links?.length) form.append('links', input.links.join('\n'));
    for (const file of input.files ?? []) {
      form.append('torrents', file, file.name);
    }
    return api<BatchResult>('POST /dashboard/torrents', { body: form });
  });
}

/** Downloads a torrent whole and seeds it, or goes back to streaming it. */
export function useSetKept() {
  return useLibraryMutation((input: { hash: string; keep: boolean }) =>
    api(`POST /dashboard/torrents/${encodeURIComponent(input.hash)}/keep`, {
      body: { keep: input.keep },
    })
  );
}

/** Keeps an item until someone deletes it, or lets the retention remove it. */
export function useSetProtected() {
  return useLibraryMutation(
    (input: { item: EngineLibraryItem; protected: boolean }) =>
      api(
        `POST /dashboard/engine/library/${input.item.kind}/${encodeURIComponent(input.item.id)}/protect`,
        { body: { protected: input.protected } }
      )
  );
}

export function useRequeue() {
  return useLibraryMutation(
    async (ids: { usenet: string[]; torrent: string[] }) => {
      const results = await Promise.all([
        ids.usenet.length
          ? api<BatchResult>('POST /dashboard/usenet/library/requeue', {
              body: { hashes: ids.usenet },
            })
          : undefined,
        ids.torrent.length
          ? api<BatchResult>('POST /dashboard/torrents/requeue', {
              body: { hashes: ids.torrent },
            })
          : undefined,
      ]);
      const done = results.filter((r): r is BatchResult => !!r);
      return {
        requeued: done.reduce((n, r) => n + (r.requeued ?? 0), 0),
        failed: done.reduce((n, r) => n + r.failed, 0),
        error: done.find((r) => r.error)?.error,
      } satisfies BatchResult;
    }
  );
}

const itemPath = (
  item: Pick<EngineLibraryItem, 'kind' | 'id'>
): `/dashboard/${string}` =>
  item.kind === 'usenet'
    ? `/dashboard/usenet/library/${encodeURIComponent(item.id)}`
    : `/dashboard/torrents/${encodeURIComponent(item.id)}`;

/**
 * Has the arr that grabbed an item replace it: the imported file record goes
 * and the grab is marked failed, so the arr looks again. Safe to repeat.
 */
export function useRepair() {
  return useLibraryMutation((item: EngineLibraryItem) =>
    api<{ outcome: RepairOutcome }>(`POST ${itemPath(item)}/repair`)
  );
}

export function useDeleteItems() {
  return useLibraryMutation(async (items: EngineLibraryItem[]) => {
    const results = await Promise.allSettled(
      items.map((item) => api(`DELETE ${itemPath(item)}`))
    );
    return results.filter((r) => r.status === 'rejected').length;
  });
}

/** Deletes every item of a kind, or of both. */
export function useClearLibrary() {
  return useLibraryMutation(async (kind: EngineLibraryKind | undefined) => {
    if (kind !== 'torrent') await api('DELETE /dashboard/usenet/library');
    if (kind !== 'usenet') await api('DELETE /dashboard/torrents');
  });
}

/** Releases that have a key to block under; the rest are left out. */
function releases(items: EngineLibraryItem[]): string[][] {
  return items.map((i) => i.releaseKeys).filter((keys) => keys.length > 0);
}

/** Marks items' releases dead on this instance's blocklist. */
export function useBlockReleases() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: EngineLibraryItem[]) =>
      api('POST /dashboard/blocklist/mark', {
        body: { releases: releases(items), verdict: 'dead' },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ROOT });
      qc.invalidateQueries({ queryKey: ['dashboard', 'blocklist'] });
    },
  });
}

/**
 * Drops this instance's verdict for items' releases and overrides remote
 * lists, so they stop filtering them too.
 */
export function useUnblockReleases() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: EngineLibraryItem[]) =>
      api('POST /dashboard/blocklist/unmark', {
        body: { releases: releases(items) },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ROOT });
      qc.invalidateQueries({ queryKey: ['dashboard', 'blocklist'] });
    },
  });
}

/** A usenet entry's files, archive contents included. */
export function useNzbFiles(hash: string | null) {
  return useQuery({
    queryKey: [...ROOT, 'nzb-files', hash],
    enabled: !!hash,
    queryFn: () =>
      api<{ hash: string; name?: string; files: UsenetLibraryFile[] }>(
        `/dashboard/usenet/library/${encodeURIComponent(hash!)}/files`
      ),
  });
}

/** A library torrent with its files and what the engine reports of it. */
export function useTorrentDetails(hash: string | null) {
  return useQuery({
    queryKey: [...ROOT, 'torrent', hash],
    enabled: !!hash,
    queryFn: () =>
      api<TorrentDetails>(`/dashboard/torrents/${encodeURIComponent(hash!)}`),
    refetchInterval: 2_000,
  });
}

/**
 * A short-lived URL for one of an item's files: a usenet file by its path or
 * index, a torrent file by its index. Without a file, an item's only feature
 * file.
 */
export function useFileUrl() {
  return useMutation({
    mutationFn: (input: {
      item: Pick<EngineLibraryItem, 'kind' | 'id'>;
      file?: string;
      download: boolean;
    }) => {
      const action = input.download ? 'download' : 'play';
      const file = input.file ? `/${encodeURIComponent(input.file)}` : '';
      return api<{ url: string; filename: string }>(
        `${itemPath(input.item)}/${action}${file}`
      );
    },
  });
}

/** A URL for every file of an item, as one `.tar`. */
export function useArchiveUrl() {
  return useMutation({
    mutationFn: (item: Pick<EngineLibraryItem, 'kind' | 'id'>) =>
      api<{ url: string; filename: string }>(
        `/dashboard/engine/library/${item.kind}/${encodeURIComponent(item.id)}/archive`
      ),
  });
}

/** Where an item's source file downloads from: its NZB or its `.torrent`. */
export function sourceFileUrl(item: EngineLibraryItem): string {
  return item.kind === 'usenet'
    ? `/api/v1${itemPath(item)}/nzb`
    : `/api/v1${itemPath(item)}/torrent`;
}
