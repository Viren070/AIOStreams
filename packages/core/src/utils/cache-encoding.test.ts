import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import './index.js';
import { decodeValue, encodeValue } from './cache-adapter.js';

const value = (files: number) => ({
  title: 'Séries 🎬',
  files: Array.from({ length: files }, (_, i) => ({ name: `é${i}.mkv`, i })),
});

describe('cache value encoding', () => {
  it('keeps small values as plain JSON', () => {
    assert.equal(encodeValue(value(3)), JSON.stringify(value(3)));
  });

  for (const files of [300, 3_000, 60_000]) {
    it(`round-trips ${files} files, readable by older versions`, async () => {
      const packed = await encodeValue(value(files));
      assert.ok(Buffer.isBuffer(packed));
      assert.equal(
        zstdDecompressSync(packed).toString('utf8'),
        JSON.stringify(value(files))
      );
      assert.deepEqual(await decodeValue(packed), value(files));
    });

    it(`reads ${files} files written by older versions`, async () => {
      const packed = zstdCompressSync(
        Buffer.from(JSON.stringify(value(files)))
      );
      assert.deepEqual(await decodeValue(packed), value(files));
    });
  }

  it('round-trips a small value that unpacks to megabytes', async () => {
    const repeated = 'a'.repeat(4 * 1024 * 1024);
    const packed = await encodeValue(repeated);
    assert.ok(packed.length < 8 * 1024);
    assert.equal(await decodeValue(packed), repeated);
  });
});
