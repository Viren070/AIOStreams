import type { Migration } from './types.js';

const ddl = (ifNotExists: string) => `
      ALTER TABLE usenet_library ADD COLUMN ${ifNotExists} rebuilds TEXT;
`;

export const usenetLibraryRebuilds: Migration = {
  id: 57,
  name: 'usenet_library_rebuilds',
  up: {
    sqlite: ddl(''),
    postgres: ddl('IF NOT EXISTS'),
  },
};
