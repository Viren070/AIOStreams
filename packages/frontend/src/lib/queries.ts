import type { Credentials } from '@/lib/api';
import { queryOptions } from '@tanstack/react-query';
import {
  getSession,
  listConfigProfiles,
  fetchLinkedAccounts,
  fetchLinkedAccountPlatforms,
  getWatchStateTrackers,
  api,
  type LinkedAccount,
  type LinkedAccountPlatformInfo,
  type WatchStateOverview,
} from './api';
import { fetchDocsChangelog } from './changelog';
import type { StatusResponse } from '@aiostreams/core';

export const sessionQuery = queryOptions({
  queryKey: ['session'] as const,
  queryFn: getSession,
  staleTime: 60_000,
  retry: false,
});

export const statusQuery = queryOptions({
  queryKey: ['status'] as const,
  queryFn: () => api<StatusResponse>('/status'),
  staleTime: 60_000,
  retry: false,
});

export const docsChangelogQuery = queryOptions({
  queryKey: ['docs-changelog'] as const,
  queryFn: fetchDocsChangelog,
  staleTime: Infinity,
});

// 401s without a session, which is a normal state on the configure page.
export const configProfilesQuery = queryOptions({
  queryKey: ['config-profiles'] as const,
  queryFn: listConfigProfiles,
  staleTime: 30_000,
  retry: false,
});

/**
 * Shared so the install card and the save flow cannot disagree about what is
 * linked. The password is deliberately not part of the key.
 */
export const linkedAccountsQuery = (
  credentials: { uuid: string; password: string | null } | null
) =>
  queryOptions({
    queryKey: ['linked-accounts', credentials?.uuid ?? null] as const,
    queryFn: (): Promise<LinkedAccount[]> =>
      credentials ? fetchLinkedAccounts(credentials) : Promise.resolve([]),
    enabled: !!credentials,
    staleTime: 30_000,
    retry: false,
  });

export const LINKED_ACCOUNTS_QUERY_ROOT = ['linked-accounts'] as const;

export const WATCH_STATE_TRACKERS_QUERY_ROOT = [
  'watch-state-trackers',
] as const;

export const watchStateTrackersQuery = (credentials: Credentials | null) =>
  queryOptions({
    queryKey: [
      ...WATCH_STATE_TRACKERS_QUERY_ROOT,
      credentials?.uuid ?? null,
    ] as const,
    queryFn: (): Promise<WatchStateOverview> =>
      credentials
        ? getWatchStateTrackers(credentials)
        : Promise.resolve({
            push: false,
            pull: false,
            trackers: [],
            available: [],
          }),
    enabled: !!credentials,
    staleTime: 30_000,
    retry: false,
  });

/** Descriptors are static per instance, so they are cached for the session. */
export const linkedAccountPlatformsQuery = (credentials: Credentials | null) =>
  queryOptions({
    queryKey: ['linked-account-platforms'] as const,
    queryFn: (): Promise<LinkedAccountPlatformInfo[]> =>
      credentials
        ? fetchLinkedAccountPlatforms(credentials)
        : Promise.resolve([]),
    enabled: !!credentials,
    staleTime: Infinity,
    retry: false,
  });
