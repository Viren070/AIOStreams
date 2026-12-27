import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../../utils/index.js';
import { initialiseConfig } from '../../config/index.js';
import {
  closeDb,
  getDb,
  initDb,
  UsenetLibraryRepository,
} from '../../db/index.js';
import { sql } from '../../db/sql.js';
import { sabnzbd } from './arr-bridge.js';
import { handleSabnzbdRequest } from './sabnzbd.js';

let dir: string;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aiostreams-sabnzbd-'));
  await initDb(`sqlite://${join(dir, 'test.db')}`);
  await initialiseConfig();
});

afterEach(() => getDb().exec(sql`DELETE FROM usenet_library`));

after(async () => {
  await closeDb();
  await rm(dir, { recursive: true, force: true });
});

async function add(nzbHash: string): Promise<void> {
  await UsenetLibraryRepository.create({
    nzbHash,
    name: 'Test',
    origin: 'sabnzbd',
  });
  await UsenetLibraryRepository.setStatus(nzbHash, 'available');
}

async function history(): Promise<string[]> {
  const { payload } = await handleSabnzbdRequest({
    mode: 'history',
    params: {},
    owner: 'test',
    apikey: 'test',
  });
  const { slots } = (payload as { history: { slots: { nzo_id: string }[] } })
    .history;
  return slots.map((slot) => slot.nzo_id);
}

function remove(value: string) {
  return handleSabnzbdRequest({
    mode: 'history',
    params: { name: 'delete', value },
    owner: 'test',
    apikey: 'test',
  });
}

describe('SABnzbd nzo_id', () => {
  it('changes when a hidden NZB is added again', async () => {
    await add('a'.repeat(40));
    const [first] = await history();
    await remove(first);
    assert.deepEqual(await history(), []);

    await add('a'.repeat(40));
    const [second] = await history();
    assert.notEqual(second, first);

    // The old id no longer reaches the row, the new one does.
    await remove(first);
    assert.deepEqual(await history(), [second]);
    await remove(second);
    assert.deepEqual(await history(), []);
  });

  it('changes when a deleted NZB is added again', async () => {
    const hash = 'b'.repeat(40);
    await add(hash);
    const [first] = await history();
    await UsenetLibraryRepository.delete(hash);

    await add(hash);
    const [second] = await history();
    assert.notEqual(second, first);
  });

  it('stays the same while the row is listed', async () => {
    const hash = 'c'.repeat(40);
    await add(hash);
    const before = await history();
    await add(hash);
    assert.deepEqual(await history(), before);
  });

  it('drops the arr link of the removed download', async () => {
    const hash = 'e'.repeat(40);
    await add(hash);
    const [first] = await history();
    await UsenetLibraryRepository.setArrLink(hash, {
      instanceId: 'sonarr',
      downloadId: first,
      linkedAt: 1,
    });

    await add(hash);
    const listed = await UsenetLibraryRepository.get(hash);
    assert.equal(listed?.arrLink?.downloadId, first);

    await remove(first);
    await add(hash);
    const readded = await UsenetLibraryRepository.get(hash);
    assert.equal(readded?.arrLink, undefined);
  });

  it('is not hidden by a repair of the removed download', async () => {
    const hash = 'f'.repeat(40);
    await add(hash);
    const [first] = await history();
    await remove(first);
    await add(hash);
    const [second] = await history();

    await sabnzbd.retire(first);
    assert.deepEqual(await history(), [second]);
    await sabnzbd.retire(second);
    assert.deepEqual(await history(), []);
  });

  it('still accepts the plain id of rows added before', async () => {
    const hash = 'd'.repeat(40);
    await add(hash);
    await getDb().exec(
      sql`UPDATE usenet_library SET nzo_id = nzb_hash WHERE nzb_hash = ${hash}`
    );
    assert.deepEqual(await history(), [`SABnzbd_nzo_${hash}`]);
    await remove(`SABnzbd_nzo_${hash}`);
    assert.deepEqual(await history(), []);
  });
});
