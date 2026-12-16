import type { Migration } from './types.js';

/** Files this instance probed without keeping their tracks. */
const ddl = (big: string) => `
      CREATE TABLE IF NOT EXISTS media_info_probed (
        release_key TEXT NOT NULL,
        file        TEXT NOT NULL,
        version     INTEGER NOT NULL,
        probed_at   ${big} NOT NULL,
        PRIMARY KEY (release_key, file)
      );
`;

export const mediaInfoProbed: Migration = {
  id: 59,
  name: 'media_info_probed',
  up: { sqlite: ddl('INTEGER'), postgres: ddl('BIGINT') },
};
