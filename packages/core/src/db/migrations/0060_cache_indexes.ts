import type { Migration } from './types.js';

const ddl = `
  CREATE INDEX IF NOT EXISTS idx_cache_expires_at ON cache (expires_at);
  CREATE INDEX IF NOT EXISTS idx_cache_last_accessed ON cache (last_accessed, key);
  CREATE INDEX IF NOT EXISTS idx_distributed_locks_expires_at ON distributed_locks (expires_at);
`;

export const cacheIndexes: Migration = {
  id: 60,
  name: 'cache_indexes',
  up: { sqlite: ddl, postgres: ddl },
};
