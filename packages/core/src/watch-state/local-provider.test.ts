import { after, before, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  closeDb,
  getDb,
  identityFor,
  initDb,
  LocalWatchStateProvider,
  settingsStore,
  sql,
  type WatchStateRow,
} from '../index.js';

const scope = { uuid: 'watcher', profile: '' };
const identity = identityFor({
  kind: 'episode',
  type: 'series',
  baseId: 'tt1234567',
  season: 1,
  episode: 2,
  videoId: 'tt1234567:1:2',
});
let dir: string;

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'watch-state-test-'));
  await initDb(`sqlite:${path.join(dir, 'watch.db')}`);
  await settingsStore.initialise();
  await getDb()
    .exec(sql`INSERT INTO users (uuid, password_hash, config, config_salt)
    VALUES (${scope.uuid}, 'x', 'x', 'x')`);
});
after(async () => {
  await closeDb();
  await rm(dir, { recursive: true, force: true });
});

it('saves progress without telling listeners, and tells them of the stop', async () => {
  const provider = new LocalWatchStateProvider();
  const heard: WatchStateRow[] = [];
  provider.onChange((_scope, rows) => heard.push(...rows));

  await provider.record(scope, {
    type: 'progress',
    identity,
    positionMs: 600_000,
    durationMs: 3_000_000,
  });
  await provider.flush();
  const saved = await provider.getMany(scope, [identity.itemKey]);
  assert.equal(saved.get(identity.itemKey)?.positionMs, 600_000);
  assert.equal(heard.length, 0);

  await provider.record(scope, {
    type: 'stop',
    identity,
    positionMs: 700_000,
    durationMs: 3_000_000,
  });
  assert.deepEqual(
    heard.map((row) => [row.itemKey, row.positionMs]),
    [[identity.itemKey, 700_000]]
  );
});
