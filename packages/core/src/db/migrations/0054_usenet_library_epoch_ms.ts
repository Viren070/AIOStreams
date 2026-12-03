import type { Migration } from './types.js';

/**
 * `usenet_library.added_at` and `last_used_at` move from TIMESTAMP to epoch
 * ms like every other time column. Postgres stored the session's local time,
 * so the old values are read in that zone. SQLite stored UTC text, and can't
 * change a column's type, so it copies into a new column and swaps it in.
 */
const swap = (column: string) => `
      ALTER TABLE usenet_library ADD COLUMN ${column}_ms INTEGER NOT NULL DEFAULT 0;
      UPDATE usenet_library
        SET ${column}_ms = COALESCE(CAST(strftime('%s', ${column}) AS INTEGER) * 1000, 0);
      ALTER TABLE usenet_library DROP COLUMN ${column};
      ALTER TABLE usenet_library RENAME COLUMN ${column}_ms TO ${column};
`;

const convert = (column: string) => `
      ALTER TABLE usenet_library ALTER COLUMN ${column} DROP DEFAULT;
      ALTER TABLE usenet_library ALTER COLUMN ${column} TYPE BIGINT
        USING (EXTRACT(EPOCH FROM ${column} AT TIME ZONE current_setting('TimeZone')) * 1000)::BIGINT;
      ALTER TABLE usenet_library ALTER COLUMN ${column} SET DEFAULT 0;
`;

export const usenetLibraryEpochMs: Migration = {
  id: 54,
  name: 'usenet_library_epoch_ms',
  up: {
    sqlite: `
      DROP INDEX IF EXISTS idx_usenet_library_last_used;
      ${swap('added_at')}
      ${swap('last_used_at')}
      CREATE INDEX IF NOT EXISTS idx_usenet_library_last_used
        ON usenet_library (last_used_at);
    `,
    postgres: `
      ${convert('added_at')}
      ${convert('last_used_at')}
    `,
  },
};
