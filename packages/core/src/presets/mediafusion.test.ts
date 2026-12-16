import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the preset dependency graph.
import '../index.js';
import { MediaFusionPreset } from './mediafusion.js';

function cacheKey(url: string, encodedUserData = 'user-data') {
  return MediaFusionPreset.getCacheKey({
    resource: 'stream',
    type: 'movie',
    id: 'tt0111161',
    options: { url },
    headers: { encoded_user_data: encodedUserData },
  });
}

describe('MediaFusionPreset.getCacheKey', () => {
  it('differs between instances with the same user data', () => {
    assert.notEqual(
      cacheKey('https://mediafusion.example.com'),
      cacheKey('https://other-mediafusion.example.org')
    );
  });

  it('ignores a trailing slash in the instance URL', () => {
    assert.equal(
      cacheKey('https://mediafusion.example.com'),
      cacheKey('https://mediafusion.example.com/')
    );
  });

  it('differs between user data on the same instance', () => {
    assert.notEqual(
      cacheKey('https://mediafusion.example.com', 'a'),
      cacheKey('https://mediafusion.example.com', 'b')
    );
  });
});
