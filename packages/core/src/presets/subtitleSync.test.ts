import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the dependency graph.
import '../index.js';
import { SubtitleSyncPreset } from './subtitleSync.js';
import type { CacheKeyRequestOptions } from './preset.js';

const LINK = 'https://subtitlesync.stream/sealed-settings-of-a/manifest.json';

const key = (over: Partial<CacheKeyRequestOptions> = {}, link = LINK) =>
  SubtitleSyncPreset.getCacheKey({
    resource: 'subtitles',
    type: 'movie',
    id: 'tt1254207',
    headers: undefined,
    options: { url: link, timeout: 5000 },
    extras: 'videoHash=abc&filename=a.mkv',
    ...over,
  });

describe('SubtitleSyncPreset.getCacheKey', () => {
  it('never holds the install link', () => {
    for (const resource of ['subtitles', 'manifest'] as const) {
      const made = key({ resource });
      assert.ok(made);
      assert.ok(!made.includes('sealed-settings-of-a'));
      assert.ok(!made.includes('subtitlesync.stream'));
    }
  });

  it('is the same for the same request', () => {
    assert.equal(key(), key());
  });

  it('keeps apart whatever changes the answer', () => {
    const keys = [
      key(),
      key({}, LINK.replace('-of-a', '-of-b')),
      key({ resource: 'manifest' }),
      key({ type: 'series' }),
      key({ id: 'tt0000001' }),
      key({ extras: 'videoHash=def&filename=a.mkv' }),
      key({ extras: undefined }),
      key({ options: { url: LINK, timeout: 9000 } }),
    ];
    assert.equal(new Set(keys).size, keys.length);
  });
});
