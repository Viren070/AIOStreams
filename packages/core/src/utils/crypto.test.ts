import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { decryptString, encryptString } from './crypto.js';
import { toUrlSafeBase64 } from './general.js';

describe('encrypted strings', () => {
  it('fails cleanly on malformed envelopes and the wrong key', () => {
    const otherKey = encryptString('hello', Buffer.alloc(32, 7)).data!;
    const untyped = toUrlSafeBase64(JSON.stringify({ x: 1 }));
    const missingIv = toUrlSafeBase64(JSON.stringify({ t: 'a', e: 'abc' }));
    for (const invalid of [otherKey, 'plaintext', 'eyJ', untyped, missingIv]) {
      assert.deepEqual(decryptString(invalid), {
        success: false,
        error: 'Failed to decrypt data',
        data: null,
      });
    }
  });
});
