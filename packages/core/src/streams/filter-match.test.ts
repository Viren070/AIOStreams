import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getExcludedMatch, matchesExcluded } from './filter-match.js';

const EXCLUDED = ['TrueHD', 'DTS-HD MA'];

describe('matchesExcluded', () => {
  describe('mode any', () => {
    for (const mode of ['any', undefined] as const) {
      const label = mode ?? 'undefined (default)';

      it(`drops a stream with one excluded tag (${label})`, () => {
        assert.equal(matchesExcluded(['TrueHD'], EXCLUDED, mode), true);
      });

      it(`drops a stream with an excluded and a playable tag (${label})`, () => {
        assert.equal(matchesExcluded(['TrueHD', 'DD'], EXCLUDED, mode), true);
      });

      it(`keeps a stream with no excluded tag (${label})`, () => {
        assert.equal(matchesExcluded(['DD', 'AAC'], EXCLUDED, mode), false);
      });
    }

    it('reports the first excluded value as the detail', () => {
      assert.equal(
        getExcludedMatch(['DD', 'DTS-HD MA', 'TrueHD'], EXCLUDED, 'any'),
        'TrueHD'
      );
    });
  });

  describe('mode all', () => {
    it('drops a stream whose only tag is excluded', () => {
      assert.equal(matchesExcluded(['TrueHD'], EXCLUDED, 'all'), true);
    });

    it('drops a stream whose tags are all excluded', () => {
      assert.equal(
        matchesExcluded(['TrueHD', 'DTS-HD MA'], EXCLUDED, 'all'),
        true
      );
    });

    it('keeps a stream that also carries a tag that is not excluded', () => {
      assert.equal(matchesExcluded(['TrueHD', 'DD'], EXCLUDED, 'all'), false);
    });

    it('keeps a stream with no excluded tag', () => {
      assert.equal(matchesExcluded(['DD'], EXCLUDED, 'all'), false);
    });

    it('reports every tag of the stream as the detail', () => {
      assert.equal(
        getExcludedMatch(['TrueHD', 'DTS-HD MA'], EXCLUDED, 'all'),
        'TrueHD, DTS-HD MA'
      );
    });
  });

  describe('streams without tags are treated as Unknown', () => {
    for (const mode of ['any', 'all'] as const) {
      it(`keeps an empty stream when Unknown is not excluded (${mode})`, () => {
        assert.equal(matchesExcluded([], EXCLUDED, mode), false);
        assert.equal(matchesExcluded(undefined, EXCLUDED, mode), false);
      });

      it(`drops an empty stream when Unknown is excluded (${mode})`, () => {
        assert.equal(matchesExcluded([], ['Unknown'], mode), true);
        assert.equal(getExcludedMatch([], ['Unknown'], mode), 'Unknown');
      });
    }
  });

  describe('empty or missing excluded list', () => {
    for (const mode of ['any', 'all'] as const) {
      it(`never drops (${mode})`, () => {
        assert.equal(matchesExcluded(['TrueHD'], [], mode), false);
        assert.equal(matchesExcluded(['TrueHD'], undefined, mode), false);
        assert.equal(matchesExcluded([], [], mode), false);
      });
    }
  });
});
