export function jellyfinClient(
  server: string,
  token: string
): (
  path: string,
  query?: Record<string, string | number | boolean>,
  options?: { signal?: AbortSignal; body?: unknown }
) => Promise<unknown>;

interface PlexTitle {
  Name: string;
  ProductionYear?: number;
  ProviderIds?: { Imdb?: string };
}

export function moviePath(item: PlexTitle & { Type: string }): string;

export function episodePath(
  episode: { ParentIndexNumber: number; IndexNumber: number },
  series: PlexTitle
): string;

export interface PlexMediaItem extends PlexTitle {
  Id: string;
  Type: string;
  ParentIndexNumber: number;
  IndexNumber: number;
}

export function resolvePlexSource(
  client: ReturnType<typeof jellyfinClient>,
  item: PlexMediaItem,
  sourceId?: string,
  signal?: AbortSignal
): Promise<{ url: string; headers: Record<string, string>; extension: string }>;
