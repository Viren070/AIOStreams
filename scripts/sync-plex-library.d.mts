import type { PlexMediaItem, jellyfinClient } from './export-plex-movie.mjs';

export interface PlexLibraryConfig {
  plexUrl: string;
  catalogIds: string[];
  groups?: boolean;
  movies?: { directory: string; section: string; plexDirectory?: string };
  shows?: { directory: string; section: string; plexDirectory?: string };
}

export function syncPlexLibrary(
  config: PlexLibraryConfig,
  client: (
    path: string,
    query?: Record<string, string | number | boolean>
  ) => Promise<unknown>,
  plexToken?: string,
  log?: Pick<Console, 'log' | 'error'>,
  writeItem?: (
    client: ReturnType<typeof jellyfinClient>,
    item: PlexMediaItem,
    directory: string,
    options: { series?: PlexMediaItem }
  ) => Promise<{ path: string; created: boolean }>,
  beforeRefresh?: (catalogFailed: boolean) => boolean | void
): Promise<number>;
