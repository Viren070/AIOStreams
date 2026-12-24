import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  closeDb,
  config,
  deriveKey,
  encryptString,
  getDb,
  getTextHash,
  initDb,
  settingsStore,
  sql,
  UserRepository,
} from '../../index.js';

describe('user reads', () => {
  const password = 'test-password';
  let dir: string;
  before(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'users-test-'));
    const db = await initDb(`sqlite:${path.join(dir, 'users.db')}`);
    await settingsStore.initialise();
    const hash = await getTextHash(password);
    const { key, salt } = await deriveKey(
      `${password}:${config.bootstrap.secretKey}`
    );
    const data = encryptString('{"addonName":"Test"}', key).data!;
    for (const uuid of ['fresh', 'stale']) {
      await db.exec(sql`INSERT INTO users (uuid, password_hash, config, config_salt)
        VALUES (${uuid}, ${hash}, ${data}, ${salt})`);
    }
    await db.exec(
      "UPDATE users SET accessed_at = datetime('now', '-61 minutes') WHERE uuid = 'stale'"
    );
  });
  after(async () => {
    await closeDb();
    await rm(dir, { recursive: true, force: true });
  });

  it('touches accessed_at only when it is stale', async (t) => {
    const db = getDb();
    const exec = t.mock.method(db, 'exec');
    await UserRepository.getUser('fresh', password);
    assert.equal(exec.mock.callCount(), 0);
    await UserRepository.getUser('stale', password);
    await UserRepository.getUser('stale', password);
    assert.equal(exec.mock.callCount(), 1);
    assert.equal(
      await db.count(sql`SELECT COUNT(*) FROM users WHERE uuid = 'stale'
        AND accessed_at >= ${db.intervalAgo(1, 'hours')}`),
      1
    );
  });
});
