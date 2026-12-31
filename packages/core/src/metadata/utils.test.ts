import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deduplicateTitles, mergeEpisodeTitles } from './utils.js';

describe('mergeEpisodeTitles', () => {
  it("keeps skyhook's en tag when TMDB has the same title untagged (#1769)", () => {
    const tmdb = [
      { title: 'Vertrottelt Lisa?', language: 'de' },
      { title: 'Lisa the Simpson' }, // base episode name, untagged
    ];
    const skyhook = [{ title: 'Lisa the Simpson', language: 'en' }];
    const tvdb = [{ title: 'Lisa the Simpson' }];

    const titles = deduplicateTitles(mergeEpisodeTitles([tmdb, skyhook, tvdb]));

    assert.deepEqual(titles, [
      { title: 'Vertrottelt Lisa?', language: 'de' },
      { title: 'Lisa the Simpson', language: 'en' },
    ]);
  });

  it('matches titles case-insensitively and keeps the first spelling', () => {
    const titles = mergeEpisodeTitles([
      [{ title: 'Lisa The Simpson' }],
      [{ title: 'lisa the simpson', language: 'en' }],
    ]);

    assert.deepEqual(titles, [{ title: 'Lisa The Simpson', language: 'en' }]);
  });

  it('never replaces a tag an earlier source already set', () => {
    const titles = mergeEpisodeTitles([
      [{ title: 'Episode 17', language: 'nl' }],
      [{ title: 'Episode 17', language: 'en' }],
    ]);

    assert.deepEqual(titles, [{ title: 'Episode 17', language: 'nl' }]);
  });

  it('keeps titles in source priority order', () => {
    const titles = mergeEpisodeTitles([
      [{ title: 'A', language: 'fr' }],
      [{ title: 'B', language: 'en' }],
      [{ title: 'C' }],
    ]);

    assert.deepEqual(
      titles.map((t) => t.title),
      ['A', 'B', 'C']
    );
  });
});
