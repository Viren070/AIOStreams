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
  log?: Pick<Console, 'log' | 'error'>
): Promise<number>;
