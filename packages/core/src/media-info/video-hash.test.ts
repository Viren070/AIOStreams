import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FileReader } from './loopback.js';
import { hashVideo, videoHashOf } from './video-hash.js';

const CHUNK = 64 * 1024;

/** Serves the bytes in uneven pieces, as a network does. */
function fileOf(data: Buffer, reads: [number, number][] = []): FileReader {
  return {
    size: data.length,
    open: async (start, end) => {
      reads.push([start, end]);
      const pieces: Buffer[] = [];
      for (let at = start; at < end; at += 1021) {
        pieces.push(data.subarray(at, Math.min(at + 1021, end)));
      }
      return Readable.from(pieces);
    },
  };
}

const signal = () => new AbortController().signal;

describe('hashVideo', () => {
  it('is the padded size for a file of zeros', async () => {
    const size = CHUNK * 3;
    assert.deepEqual(await hashVideo(fileOf(Buffer.alloc(size)), signal()), {
      hash: size.toString(16).padStart(16, '0'),
      size,
    });
  });

  it('sums little-endian words from both ends and wraps at 64 bits', async () => {
    const data = Buffer.alloc(CHUNK * 2 + 8);
    data.writeBigUInt64LE(0xffff_ffff_ffff_ffffn, 0);
    data.writeBigUInt64LE(0x0102n, data.length - 8);
    // -1 + 0x102 + the size
    const expected = BigInt(data.length) + 0x101n;
    const result = await hashVideo(fileOf(data), signal());
    assert.equal(result?.hash, expected.toString(16).padStart(16, '0'));
  });

  it('reads only the first and last 64 KB', async () => {
    const reads: [number, number][] = [];
    const size = CHUNK * 10 + 3;
    await hashVideo(fileOf(Buffer.alloc(size, 7), reads), signal());
    assert.deepEqual(reads, [
      [0, CHUNK],
      [size - CHUNK, size],
    ]);
  });

  it('has none for a file without two whole ends, or of unknown size', async () => {
    const small = fileOf(Buffer.alloc(CHUNK * 2 - 1));
    assert.equal(await hashVideo(small, signal()), undefined);
    const unknown = { ...small, size: NaN };
    assert.equal(await hashVideo(unknown, signal()), undefined);
  });

  it('refuses a read that ends early', async () => {
    const cut: FileReader = {
      size: CHUNK * 4,
      open: async () => Readable.from([Buffer.alloc(100)]),
    };
    await assert.rejects(hashVideo(cut, signal()), /read 100 of 65536/);
  });
});

describe('videoHashOf', () => {
  it('reads a file once for requests at the same time and after', async () => {
    let opened = 0;
    const open = async () => {
      opened++;
      return fileOf(Buffer.alloc(CHUNK * 2, 1));
    };
    const [a, b] = await Promise.all([
      videoHashOf('once', open, 1000),
      videoHashOf('once', open, 1000),
    ]);
    const c = await videoHashOf('once', open, 1000);
    assert.ok(a);
    assert.deepEqual(b, a);
    assert.deepEqual(c, a);
    assert.equal(opened, 1);
  });

  it('answers once the wait ends and keeps what the read finds later', async () => {
    const open = async () => {
      await sleep(60);
      return fileOf(Buffer.alloc(CHUNK * 2, 1));
    };
    assert.equal(await videoHashOf('slow', open, 5), undefined);
    await sleep(120);
    const never = async () => assert.fail('was not kept');
    assert.ok(await videoHashOf('slow', never, 1000));
  });

  it('has none when the file cannot be read, and tries again', async () => {
    const fails = async () => {
      throw new Error('gone');
    };
    assert.equal(await videoHashOf('fails', fails, 1000), undefined);
    const skipped = async () => undefined;
    assert.equal(await videoHashOf('fails', skipped, 1000), undefined);
    const open = async () => fileOf(Buffer.alloc(CHUNK * 2, 1));
    assert.ok(await videoHashOf('fails', open, 1000));
  });
});
