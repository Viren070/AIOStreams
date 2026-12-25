import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getExcludedMatch,
  matchesExcluded,
  satisfiesRequired,
} from './filter-match.js';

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

describe('satisfiesRequired', () => {
  const required = ['DD', 'AAC'];

  describe('mode any', () => {
    for (const mode of ['any', undefined] as const) {
      const label = mode ?? 'undefined (default)';

      it(`keeps a stream with one required tag (${label})`, () => {
        assert.equal(satisfiesRequired(['DD'], required, mode), true);
      });

      it(`drops a stream with no required tag (${label})`, () => {
        assert.equal(satisfiesRequired(['TrueHD'], required, mode), false);
      });
    }
  });

  describe('mode all', () => {
    it('keeps a stream that has every required tag', () => {
      assert.equal(satisfiesRequired(['DD', 'AAC'], required, 'all'), true);
    });

    it('keeps a stream that has every required tag and more', () => {
      assert.equal(
        satisfiesRequired(['DD', 'AAC', 'TrueHD'], required, 'all'),
        true
      );
    });

    it('drops a stream that has only some of the required tags', () => {
      assert.equal(satisfiesRequired(['DD'], required, 'all'), false);
    });
  });

  describe('streams without tags are treated as Unknown', () => {
    for (const mode of ['any', 'all'] as const) {
      it(`drops an empty stream unless Unknown is required (${mode})`, () => {
        assert.equal(satisfiesRequired([], required, mode), false);
        assert.equal(satisfiesRequired(undefined, required, mode), false);
        assert.equal(satisfiesRequired([], ['Unknown'], mode), true);
      });
    }

    it('cannot satisfy Unknown together with a real tag in mode all', () => {
      assert.equal(satisfiesRequired([], ['Unknown', 'DD'], 'all'), false);
      assert.equal(satisfiesRequired([], ['Unknown', 'DD'], 'any'), true);
    });
  });

  describe('empty or missing required list', () => {
    for (const mode of ['any', 'all'] as const) {
      it(`keeps everything (${mode})`, () => {
        assert.equal(satisfiesRequired(['DD'], [], mode), true);
        assert.equal(satisfiesRequired(['DD'], undefined, mode), true);
        assert.equal(satisfiesRequired([], undefined, mode), true);
      });
    }
  });
});
