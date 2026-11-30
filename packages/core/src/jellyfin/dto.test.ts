import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { playableItemSources, type ItemBuildContext } from './dto.js';

const base: ItemBuildContext = {
  serverId: 'server',
  userId: 'user',
  uuid: '00000000-0000-0000-0000-000000000000',
  listVersions: false,
  sourcesRequested: false,
  markUnaired: false,
};
const path = '/aiostreams/series/tt1/Season 1/Pilot.mkv';

describe('playableItemSources', () => {
  it('gives the version list document to list-version clients', () => {
    const fields = playableItemSources(
      { ...base, listVersions: true, sourcesRequested: true },
      'item',
      'Pilot',
      path
    );
    assert.equal(fields.EnableMediaSourceDisplay, true);
    assert.equal(fields.MediaSources?.length, 2);
  });

  it('gives one pending Matroska source when MediaSources were asked for', () => {
    const fields = playableItemSources(
      { ...base, sourcesRequested: true },
      'item',
      'Pilot',
      path
    );
    assert.equal(fields.EnableMediaSourceDisplay, undefined);
    assert.equal(fields.MediaSources?.length, 1);
    const [source] = fields.MediaSources ?? [];
    assert.equal(source.Id, 'item');
    assert.equal(source.Container, 'mkv');
    assert.equal(source.Type, 'Placeholder');
  });

  it('adds nothing when MediaSources were not asked for', () => {
    assert.deepEqual(playableItemSources(base, 'item', 'Pilot', path), {});
  });
});
