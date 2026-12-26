import type { PlexMediaItem, jellyfinClient } from './export-plex-movie.mjs';

export interface PlexLibraryConfig {
  plexUrl: string;
  catalogIds: string[];
  groups?: boolean;
  downloadTimeoutMs?: number;
  movies?: { directory: string; section: string; plexDirectory?: string };
  shows?: { directory: string; section: string; plexDirectory?: string };
}

export function syncPlexLibrary(
  config: PlexLibraryConfig,
  client: (
    path: string,
    query?: Record<string, string | number | boolean>,
    options?: { signal?: AbortSignal; body?: unknown }
  ) => Promise<unknown>,
  plexToken?: string,
  log?: Pick<Console, 'log' | 'error'>,
  writeItem?: (
    client: ReturnType<typeof jellyfinClient>,
    item: PlexMediaItem,
    directory: string,
    options: { series?: PlexMediaItem; timeoutMs?: number }
  ) => Promise<{ path: string; created: boolean }>,
  beforeRefresh?: (
    catalogFailed: boolean
  ) => boolean | void | Promise<boolean | void>,
  shared?: (run: () => Promise<void>) => Promise<void>
): Promise<number>;
