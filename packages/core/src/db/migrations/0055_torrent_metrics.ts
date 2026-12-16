import type { Migration } from './types.js';

/** What the torrent engine moved, by the hour. */
const ddl = (big: string) => `
      CREATE TABLE IF NOT EXISTS torrent_metrics (
        hour_ms ${big} PRIMARY KEY,
        downloaded ${big} NOT NULL DEFAULT 0,
        uploaded ${big} NOT NULL DEFAULT 0,
        wasted ${big} NOT NULL DEFAULT 0,
        cache_reads ${big} NOT NULL DEFAULT 0
      );
`;

export const torrentMetrics: Migration = {
  id: 55,
  name: 'torrent_metrics',
  up: {
    sqlite: ddl('INTEGER'),
    postgres: ddl('BIGINT'),
  },
};
