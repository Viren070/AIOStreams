import { it } from 'node:test';
import assert from 'node:assert/strict';
import { encodeItemId, isPackedId, sharedEpisodeId } from '../index.js';

const episode = (i: string, v: string) => ({
  k: 'episode' as const,
  t: 'series',
  i,
  s: 2,
  e: 3,
  v,
});

it('packs an episode only when its video id follows from its series', () => {
  const own = episode('tt1234567', 'tt1234567:2:3');
  assert.equal(isPackedId(encodeItemId(own)), true);
  assert.equal(sharedEpisodeId(own), undefined);

  // Known by another id: hashed, with the id any server resolves beside it.
  const other = episode('tmdb:55', 'tt1234567:2:3');
  assert.equal(isPackedId(encodeItemId(other)), false);
  assert.equal(sharedEpisodeId(other), encodeItemId(own));

  const unknown = episode('tt1234567', 'custom-video');
  assert.equal(isPackedId(encodeItemId(unknown)), false);
  assert.equal(sharedEpisodeId(unknown), undefined);
});
