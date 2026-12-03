import type { JellyfinClient, Query } from './client';
import type { BaseItemDto, BaseItemDtoQueryResult } from './types';

const EPISODE_PAGE_SIZE = 1000;

/** Reads the complete episode list, even when the server caps each response. */
export async function fetchAllEpisodes(
  client: Pick<JellyfinClient, 'get'>,
  seriesId: string,
  query: Query,
  signal?: AbortSignal
): Promise<BaseItemDtoQueryResult> {
  const items: BaseItemDto[] = [];
  const seenPages = new Set<string>();
  for (;;) {
    const result = await client.get<BaseItemDtoQueryResult>(
      `/Shows/${seriesId}/Episodes`,
      {
        ...query,
        StartIndex: items.length,
        Limit: EPISODE_PAGE_SIZE,
        EnableTotalRecordCount: true,
      },
      signal
    );
    const page = result.Items ?? [];
    if (!page.length) break;
    // Some servers ignore StartIndex. Do not append the same page again.
    const key = JSON.stringify(page.map((item) => item.Id ?? item));
    if (seenPages.has(key)) break;
    seenPages.add(key);
    items.push(...page);
    if (
      result.TotalRecordCount != null &&
      result.TotalRecordCount > 0 &&
      items.length >= result.TotalRecordCount
    )
      break;
  }
  return { Items: items, TotalRecordCount: items.length, StartIndex: 0 };
}

/** Resolves neighbours from AdjacentTo, fetching the whole show if needed. */
export async function fetchAdjacentEpisodes(
  client: Pick<JellyfinClient, 'get'>,
  seriesId: string,
  itemId: string,
  query: Query,
  isSkipped: (episode: BaseItemDto) => boolean,
  pickable: (episode: BaseItemDto) => boolean,
  signal?: AbortSignal
) {
  const skipped = (episode: BaseItemDto) =>
    episode.Id !== itemId && isSkipped(episode);
  const adjacent = await client.get<BaseItemDtoQueryResult>(
    `/Shows/${seriesId}/Episodes`,
    { ...query, AdjacentTo: itemId, EnableTotalRecordCount: true },
    signal
  );
  let items = adjacent.Items ?? [];
  let at = items.findIndex((episode) => episode.Id === itemId);
  const total = adjacent.TotalRecordCount ?? 0;
  // A native window has at most three items and may report the show's total.
  // A longer list that ends at the current episode may be a truncated page.
  if (
    items.some(skipped) ||
    at < 0 ||
    (items.length > 3 &&
      at === items.length - 1 &&
      (total <= 0 || total > items.length))
  ) {
    const all = await fetchAllEpisodes(client, seriesId, query, signal);
    items = all.Items ?? [];
    at = items.findIndex((episode) => episode.Id === itemId);
  }
  const along = (step: 1 | -1) => {
    for (let i = at + step; at >= 0 && i >= 0 && i < items.length; i += step) {
      if (!pickable(items[i])) return null;
      if (!skipped(items[i])) return items[i];
    }
    return null;
  };
  return { previous: along(-1), next: along(1) };
}
