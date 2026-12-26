import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatNabQuery, nabQueryStyle } from './query-styles.js';

function query(
  preset: string | undefined,
  params: Record<string, string>,
  extra: Record<string, string> = {}
): string {
  const style = nabQueryStyle(preset);
  return formatNabQuery(style, style.search, params, extra, 'key');
}

describe('formatNabQuery categories', () => {
  it("sends the style's categories when the user set none", () => {
    assert.equal(
      query('prowlarr', { t: 'movie', cat: '2000', imdbid: '1' }),
      't=movie&cat=2000&apikey=key&imdbid=1'
    );
  });

  it("sends the user's categories once, in place of the style's", () => {
    assert.equal(
      query(
        'prowlarr',
        { t: 'movie', cat: '2000', imdbid: '1' },
        { cat: '2000,2100' }
      ),
      't=movie&cat=2000,2100&apikey=key&imdbid=1'
    );
    assert.equal(
      query('nzbhydra2', { t: 'movie', cat: '2000' }, { cat: '2100' }),
      'apikey=key&t=movie&cat=2100'
    );
  });

  it("keeps a user's category from adding other query fields", () => {
    assert.equal(
      query('prowlarr', { t: 'movie', cat: '2000' }, { cat: '2100,9&t=x' }),
      't=movie&cat=2100,9%26t%3Dx&apikey=key'
    );
  });

  it("still sends the user's categories when the style picks none", () => {
    assert.equal(
      query(undefined, { t: 'movie' }, { cat: '2100' }),
      't=movie&cat=2100&apikey=key'
    );
  });

  it('keeps other user parameters from replacing search parameters', () => {
    assert.equal(
      query('prowlarr', { t: 'movie', limit: '100' }, { limit: '5' }),
      't=movie&apikey=key&limit=100'
    );
  });
});
