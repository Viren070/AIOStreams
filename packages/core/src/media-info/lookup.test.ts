import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { closeDb, initDb, settingsStore } from '../index.js';
import { MediaInfoRepository } from '../db/repositories/media-info.js';
import type { MediaInfoRecord } from './record.js';
import { findRecords, storedMediaInfoFor } from './lookup.js';

const record = (codec: string, duration: number): MediaInfoRecord => ({
  container: 'matroska,webm',
  chapters: false,
  duration,
  tracks: [
    { index: 0, type: 'video', codec: 'hevc', width: 1920, height: 1080 },
    { index: 1, type: 'audio', codec, language: 'eng', channels: 6 },
  ],
});

describe('stored media info of a pack', () => {
  let dir: string;
  let packs = 0;

  before(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'lookup-test-'));
    await initDb(`sqlite:${path.join(dir, 'lookup.db')}`);
    await settingsStore.initialise();
  });
  after(async () => {
    await closeDb();
    await rm(dir, { recursive: true, force: true });
  });

  async function store(codecs: string[]): Promise<string> {
    const releaseKey = `btih:${String(++packs).padStart(40, '0')}`;
    await MediaInfoRepository.upsert(
      codecs.map((codec, i) => ({
        releaseKey,
        file: `Show.S01E${String(i + 1).padStart(3, '0')}.1080p.mkv`,
        origin: 'local',
        releaseFiles: codecs.length,
        size: 1_000_000_000,
        info: record(codec, 1000 + i),
        version: 1,
      }))
    );
    return releaseKey;
  }

  // No stored file is this episode, so all of them have to agree.
  const lookup = (releaseKey: string) =>
    storedMediaInfoFor(
      { releaseKeys: [releaseKey], title: 'Show S01-S02 1080p' },
      { titles: ['Show'], season: 2, episode: 1 }
    );

  const pack = (length: number, odd?: number) =>
    Array.from({ length }, (_, i) => (i === odd ? 'aac' : 'eac3'));

  for (const length of [2, 4, 5, 33, 60]) {
    it(`fills a pack of ${length} only when every file has the same tracks`, async () => {
      const shared = await lookup(await store(pack(length)));
      assert.equal(shared?.tracks.length, 2);
      assert.equal(shared?.duration, undefined);
      for (const odd of [0, 1, length - 1]) {
        const mixed = await lookup(await store(pack(length, odd)));
        assert.equal(mixed, undefined, `file ${odd} of ${length} differs`);
      }
    });
  }

  it('stops reading a mixed pack early, and sees a file change', async (t) => {
    const read = t.mock.method(MediaInfoRepository, 'getInfos');
    const reads = () => {
      const files = read.mock.calls.reduce(
        (sum, call) => sum + (call.arguments[0]?.length ?? 0),
        0
      );
      read.mock.resetCalls();
      return files;
    };
    const mixed = await store(pack(60).map((c, i) => (i < 30 ? c : 'aac')));
    const shared = await store(pack(60));
    await lookup(mixed);
    assert.equal(reads(), 4);
    assert.equal((await lookup(shared))?.tracks.length, 2);
    assert.equal(reads(), 4 + 60);
    await MediaInfoRepository.upsert([
      {
        releaseKey: shared,
        file: 'Show.S01E031.1080p.mkv',
        origin: 'local',
        releaseFiles: 60,
        size: 1_000_000_000,
        info: record('aac', 1030),
        version: 2,
      },
    ]);
    assert.equal(await lookup(shared), undefined);
  });

  it('tells apart packs that differ in one file between the first and last', async () => {
    const file = (releaseKey: string, episode: number, codec: string) => ({
      releaseKey,
      file: `Show.S01E00${episode}.1080p.mkv`,
      origin: releaseKey.startsWith('nu1') ? 'local' : 'community',
      releaseFiles: 3,
      size: 1_000_000_000,
      info: record(codec, 1000),
      version: 1,
    });
    const shared = 'wd1:shared';
    const own = 'nu1:own';
    await MediaInfoRepository.upsert([
      ...[1, 2, 3].map((episode) => file(shared, episode, 'eac3')),
      file(own, 2, 'aac'),
    ]);
    const title = 'Show S01-S02 1080p';
    const mixed = { releaseKeys: [shared, own], title };
    const uniform = { releaseKeys: [shared], title };
    const found = async (...packs: (typeof mixed)[]) =>
      (
        await findRecords(packs, async () => ({
          titles: ['Show'],
          season: 2,
          episode: 1,
        }))
      ).map((result) => !!result);
    assert.deepEqual(await found(mixed, uniform), [false, true]);
    assert.deepEqual(await found(uniform, mixed), [true, false]);
  });
});
