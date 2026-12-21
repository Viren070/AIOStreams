import { useQuery } from '@tanstack/react-query';
import type { UserData } from '@aiostreams/core';
import { useStatus } from '@/context/status';
import { checkCommunity, communityOf } from '@/lib/community';
import { compareVersions } from '@/lib/templates/storage';

export type AppliedFormatter = NonNullable<
  UserData['appliedFormatters']
>[number];

export interface FormatterUpdate {
  entry: AppliedFormatter;
  latest: { version: string; payload: string; changelog: string };
}

export function useFormatterUpdates(applied: AppliedFormatter[] | undefined) {
  const community = communityOf(useStatus().status);
  const watched = (applied ?? []).filter((entry) => !entry.ignored);
  return useQuery({
    queryKey: ['formatter-updates', community?.base, community?.tag, watched],
    queryFn: async (): Promise<FormatterUpdate[]> => {
      const results = await checkCommunity(
        community!,
        watched.map((entry) => ({ id: entry.id, version: entry.version }))
      );
      return watched.flatMap((entry) => {
        const result = results.find((r) => r.id === entry.id);
        if (result?.status !== 'update' || !result.latest) return [];
        if (
          entry.dismissedVersion &&
          compareVersions(entry.dismissedVersion, result.latest.version) >= 0
        )
          return [];
        return [{ entry, latest: result.latest }];
      });
    },
    enabled: !!community && watched.length > 0,
    staleTime: 10 * 60_000,
  });
}
