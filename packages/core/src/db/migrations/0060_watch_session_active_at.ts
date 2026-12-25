import type { Migration } from './types.js';

export const watchSessionActiveAt: Migration = {
  id: 60,
  name: 'watch_session_active_at',
  up: {
    sqlite: `ALTER TABLE watch_sessions ADD COLUMN active_at INTEGER;`,
    postgres: `ALTER TABLE watch_sessions ADD COLUMN IF NOT EXISTS active_at BIGINT;`,
  },
};
