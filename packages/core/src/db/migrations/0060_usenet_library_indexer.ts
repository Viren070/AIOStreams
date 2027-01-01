import type { Migration } from './types.js';

const ddl = (ifNotExists: string) => `
      ALTER TABLE usenet_library ADD COLUMN ${ifNotExists} indexer TEXT;
`;

export const usenetLibraryIndexer: Migration = {
  id: 60,
  name: 'usenet_library_indexer',
  up: {
    sqlite: ddl(''),
    postgres: ddl('IF NOT EXISTS'),
  },
};
