import { t } from '@lingui/core/macro';
import {
  useQueries,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  checkCommunity,
  communityItemId,
  countInstall,
  syncUrl,
  useCommunity,
  withTag,
} from '@/lib/community';
import { ConnectionError } from '@/lib/jellyfin/client';

const HOUR_MS = 60 * 60_000;

export const isAddress = (text: string) =>
  /^https?:\/\/\S+$/i.test(text.trim());

/** What a kind of linked pack holds, and how to read it. */
export interface PackReader<T> {
  /** The kind on the community site. */
  kind: 'badges' | 'quickfilters';
  read(data: unknown): T[];
  /** Why an address gave nothing. */
  empty(): string;
}

export function readPackLinks(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((l): l is string => typeof l === 'string' && isAddress(l))
    : [];
}

/**
 * The links with one more. A community item's page or sync URL is linked as
 * its sync URL, which follows its reviewed versions, and counts an install.
 */
export function addPackLink(
  links: string[],
  url: string,
  base: string | null
): string[] {
  const id = base ? communityItemId(url, base) : null;
  const next = base && id ? syncUrl(base, id) : url.trim();
  if (links.includes(next)) return links;
  if (base && id) countInstall(base, id);
  return [...links, next];
}

/** A pack at an address, which the device keeps between visits. */
function packQuery<T>(
  reader: PackReader<T>,
  url: string,
  base: string | null,
  tag: string | null
) {
  return {
    queryKey: ['pack', reader.kind, url, tag],
    queryFn: async (): Promise<T[]> => {
      let res: Response;
      try {
        res = await fetch(withTag(url, base, tag), { cache: 'no-cache' });
      } catch {
        throw new ConnectionError();
      }
      const { status } = res;
      if (status === 410)
        throw new Error(t`The community site took this down.`);
      if (!res.ok) throw new Error(t`That address answered ${status}.`);
      const found = reader.read(await res.json().catch(() => null));
      if (!found.length) throw new Error(reader.empty());
      return found;
    },
    staleTime: 6 * HOUR_MS,
    meta: { cache: 'account' as const },
  };
}

export function usePacks<T>(
  reader: PackReader<T>,
  links: string[]
): UseQueryResult<T[]>[] {
  const { base, tag } = useCommunity();
  return useQueries({
    queries: links.map((url) => packQuery(reader, url, base, tag)),
  });
}

const allData = (results: UseQueryResult<unknown[]>[]) =>
  results.flatMap((result) => result.data ?? []);

/** Every linked pack's entries, in link order. */
export function usePackItems<T>(reader: PackReader<T>, links: string[]): T[] {
  const { base, tag } = useCommunity();
  return useQueries({
    queries: links.map((url) => packQuery(reader, url, base, tag)),
    combine: allData,
  }) as T[];
}

/** The community site's names for the links that point at it. */
export function usePackNames(links: string[]): Map<string, string> {
  const { base, tag } = useCommunity();
  const ids = base
    ? links.flatMap((url) => {
        const id = communityItemId(url, base);
        return id ? [{ url, id }] : [];
      })
    : [];
  const names = useQuery({
    queryKey: ['pack-names', base, tag, ids.map((i) => i.id).join()],
    queryFn: () =>
      checkCommunity(
        base!,
        ids.map(({ id }) => ({ id })),
        tag
      ),
    enabled: ids.length > 0,
    staleTime: HOUR_MS,
  });
  const found = new Map<string, string>();
  for (const { url, id } of ids) {
    const name = names.data?.find((r) => r.id === id)?.name;
    if (name) found.set(url, name);
  }
  return found;
}
