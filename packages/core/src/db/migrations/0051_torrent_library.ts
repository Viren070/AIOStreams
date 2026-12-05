import type { Migration } from './types.js';

/**
 * Torrents the built-in engine has resolved or been given. `files` and
 * `sources` are JSON arrays; `torrent_file` is a private torrent's `.torrent`
 * in base64, which a hash alone can't start again.
 */
const ddl = (big: string, small: string) => `
      CREATE TABLE IF NOT EXISTS torrent_library (
        hash          TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        size          ${big} NOT NULL DEFAULT 0,
        files         TEXT NOT NULL DEFAULT '[]',
        sources       TEXT NOT NULL DEFAULT '[]',
        private       ${small} NOT NULL DEFAULT 0,
        kept          ${small} NOT NULL DEFAULT 0,
        torrent_file  TEXT,
        owner         TEXT,
        added_at      ${big} NOT NULL,
        last_used_at  ${big} NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_torrent_library_last_used
        ON torrent_library (last_used_at);
`;

export const torrentLibrary: Migration = {
  id: 51,
  name: 'torrent_library',
  up: {
    sqlite: ddl('INTEGER', 'INTEGER'),
    postgres: ddl('BIGINT', 'SMALLINT'),
  },
};
