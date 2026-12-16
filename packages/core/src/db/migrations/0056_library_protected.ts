import type { Migration } from './types.js';

/** Library entries kept until someone deletes them, whatever the retention. */
const ddl = (small: string, ifNotExists: string) => `
      ALTER TABLE usenet_library ADD COLUMN ${ifNotExists} protected ${small} NOT NULL DEFAULT 0;
      ALTER TABLE torrent_library ADD COLUMN ${ifNotExists} protected ${small} NOT NULL DEFAULT 0;
`;

export const libraryProtected: Migration = {
  id: 56,
  name: 'library_protected',
  up: {
    sqlite: ddl('INTEGER', ''),
    postgres: ddl('SMALLINT', 'IF NOT EXISTS'),
  },
};
