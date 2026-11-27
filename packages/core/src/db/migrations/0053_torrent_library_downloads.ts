import type { Migration } from './types.js';

/**
 * Torrents handed over through the qBittorrent API: where each came from, its
 * category and arr link, and its state while its metadata is still on the
 * way. Rows from before are `playback` torrents that are `ready`.
 */
const ddl = (big: string, ifNotExists: string) => `
      ALTER TABLE torrent_library ADD COLUMN ${ifNotExists} origin TEXT NOT NULL DEFAULT 'playback';
      ALTER TABLE torrent_library ADD COLUMN ${ifNotExists} category TEXT;
      ALTER TABLE torrent_library ADD COLUMN ${ifNotExists} status TEXT NOT NULL DEFAULT 'ready';
      ALTER TABLE torrent_library ADD COLUMN ${ifNotExists} fail_reason TEXT;
      ALTER TABLE torrent_library ADD COLUMN ${ifNotExists} arr_link TEXT;
      ALTER TABLE torrent_library ADD COLUMN ${ifNotExists} hidden_at ${big};

      CREATE INDEX IF NOT EXISTS idx_torrent_library_origin
        ON torrent_library (origin, status);
`;

export const torrentLibraryDownloads: Migration = {
  id: 53,
  name: 'torrent_library_downloads',
  up: {
    sqlite: ddl('INTEGER', ''),
    postgres: ddl('BIGINT', 'IF NOT EXISTS'),
  },
};
