import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DOT_TERMINATOR, NntpOnreadParser } from './protocol.js';

/**
 * Regression test for the issue #1946 wire-fetch churn: a release whose NZB
 * `bytes=` under-declares the real encoded article size (the measured case:
 * declared 716800, actual ~745 KB) forces the parser's geometric-growth
 * branch on EVERY article — each growth allocates a fresh doubled buffer that
 * is discarded when the next body starts from the undersized slot again. The
 * parser now records a per-connection high-water (`maxBodyBytes`) so
 * connections can size slots from reality and growth fires at most once.
 */

const CHUNK = 256 * 1024;

/** A raw (dot-stuffed) article window: body bytes, terminator, pipelined spill. */
function articleWindow(bodyLen: number, spill: string): Buffer {
  return Buffer.concat([
    Buffer.alloc(bodyLen, 0x61),
    DOT_TERMINATOR,
    Buffer.from(spill, 'latin1'),
  ]);
}

interface FeedResult {
  ended: boolean;
  /** Value of `off` returned by the ended step (spill stays in the read). */
  consumedInLast: number;
  lastChunkLen: number;
}

function feed(parser: NntpOnreadParser, window: Buffer): FeedResult {
  let ended = false;
  let consumedInLast = -1;
  let lastChunkLen = 0;
  for (let pos = 0; pos < window.length && !ended; pos += CHUNK) {
    const chunk = window.subarray(pos, Math.min(pos + CHUNK, window.length));
    lastChunkLen = chunk.length;
    const step = parser.feedBody(chunk, 0, chunk.length);
    if (step.ended) {
      ended = true;
      consumedInLast = step.off;
    }
  }
  return { ended, consumedInLast, lastChunkLen };
}

describe('NntpOnreadParser buffered-body growth (issue #1946)', () => {
  test('an undersized slot grows once, records the true extent, and a high-water-sized slot never grows again', () => {
    const parser = new NntpOnreadParser();
    const bodyLen = 750 * 1024; // declared 716800 → 720896 slot; real body overflows it
    const spill = '222 article <next@test> exists\r\n';
    const window = articleWindow(bodyLen, spill);

    // First serve: slot sized from the (under-)declaration only.
    parser.beginBufferedBody(Buffer.allocUnsafe(720896));
    const first = feed(parser, window);
    assert.ok(first.ended, 'terminator must be found');
    // The terminator is consumed; the pipelined spill stays in the read.
    assert.equal(first.consumedInLast, first.lastChunkLen - spill.length);
    // Growth fired and doubled the slot exactly once.
    assert.equal(parser.dest!.length, 1441792, '720896 * 2');
    // The high-water covers body + terminator + spill — the extent the
    // connection actually needed, not just the terminator position.
    assert.equal(
      parser.maxBodyBytes,
      bodyLen + DOT_TERMINATOR.length + spill.length
    );

    // Second serve of the same article, slot sized the way the connection
    // now does it: max(declaration, high-water), rounded to slot granularity.
    const slotSize =
      Math.ceil(Math.max(716800, parser.maxBodyBytes) / 65536) * 65536;
    const slot = Buffer.allocUnsafe(slotSize);
    parser.beginBufferedBody(slot);
    const second = feed(parser, window);
    assert.ok(second.ended);
    assert.equal(second.consumedInLast, second.lastChunkLen - spill.length);
    assert.equal(
      parser.dest,
      slot,
      'a high-water-sized slot must not be replaced by a grown buffer'
    );
    // The high-water is stable: no second growth recorded a larger extent.
    assert.equal(
      parser.maxBodyBytes,
      bodyLen + DOT_TERMINATOR.length + spill.length
    );
  });

  test('a correctly declared article never grows and records its extent', () => {
    const parser = new NntpOnreadParser();
    const bodyLen = 500 * 1024;
    const window = articleWindow(bodyLen, '');

    const slot = Buffer.allocUnsafe(
      Math.ceil((bodyLen + DOT_TERMINATOR.length) / 65536) * 65536
    );
    parser.beginBufferedBody(slot);
    const result = feed(parser, window);
    assert.ok(result.ended);
    assert.equal(parser.bodyLen, bodyLen);
    assert.equal(
      parser.dest,
      slot,
      'a fitting slot must never be replaced by the growth path'
    );
    assert.equal(parser.maxBodyBytes, bodyLen + DOT_TERMINATOR.length);
  });
});
