import type { Migration } from './types.js';

const ddl = `
      DROP TABLE IF EXISTS community_likes;
      DROP TABLE IF EXISTS community_blocks;
      DROP TABLE IF EXISTS community_items;
`;

export const dropCommunity: Migration = {
  id: 58,
  name: 'drop_community',
  up: { sqlite: ddl, postgres: ddl },
};
