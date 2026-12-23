import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { languageToStreamTag, regionFromTitle } from './languages.js';
import { parseMediaInfo } from './media-info.js';
import { subtitleLanguage } from '../jellyfin/enrichment.js';
import {
  defaultTrackIndexes,
  trackPreferencesFrom,
} from '../jellyfin/track-defaults.js';
import type { JellyfinMediaStream } from '../jellyfin/types.js';

describe('regionFromTitle', () => {
  it('reads Brazilian Portuguese from the titles files give it', () => {
    for (const title of [
      'Brazilian',
      'Portuguese (Brazil)',
      'Português (Brasil)',
      'Brasileiro [Forced]',
      'pt-BR',
      'PT_BR',
      'ptbr',
    ])
      assert.equal(regionFromTitle('por', title), 'pt-BR', title);
    assert.equal(regionFromTitle('pt', 'Brasil'), 'pt-BR');
  });

  it('leaves other titles and languages alone', () => {
    for (const title of [
      undefined,
      '',
      'Português',
      'European',
      'Iberian',
      'SDH',
    ])
      assert.equal(regionFromTitle('por', title), 'por', String(title));
    assert.equal(regionFromTitle('eng', 'Brazil commentary'), 'eng');
    assert.equal(regionFromTitle('spa', 'Latin American'), 'es-MX');
    assert.equal(regionFromTitle('spa', 'Castilian'), 'spa');
  });

  it('applies to the tracks of a probed file', () => {
    const result = parseMediaInfo({
      subtitle: [
        { codec: 'subrip', lang: 'por', title: 'Português (Brasil)' },
        { codec: 'subrip', lang: 'por', title: 'Português (Portugal)' },
      ],
    });
    assert.deepEqual(
      result?.subtitleTracks?.map((t) => t.lang),
      ['Portuguese (Brazil)', 'Portuguese']
    );
  });
});

describe('languageToStreamTag', () => {
  it('keeps the region of the languages the filters tell apart', () => {
    assert.equal(languageToStreamTag('Portuguese (Brazil)'), 'pt-BR');
    assert.equal(languageToStreamTag('Latino'), 'es-MX');
    assert.equal(languageToStreamTag('Portuguese'), 'por');
    assert.equal(languageToStreamTag('Spanish'), 'spa');
    assert.equal(languageToStreamTag('English'), 'eng');
  });

  it('applies to addon subtitles', () => {
    assert.equal(subtitleLanguage('pob').code, 'pt-BR');
    assert.equal(subtitleLanguage('por').code, 'por');
    assert.equal(subtitleLanguage('eng').code, 'eng');
  });

  it('lets a Brazilian preference find its track after a European one', () => {
    const streams = ['Portuguese', 'Portuguese (Brazil)'].map((name, i) => ({
      Type: 'Subtitle',
      Index: i,
      Language: languageToStreamTag(name),
    })) as unknown as JellyfinMediaStream[];
    const prefs = trackPreferencesFrom({
      SubtitleLanguages: ['pt-BR', 'por'],
      SubtitleMode: 'Always',
    });
    assert.equal(defaultTrackIndexes(streams, prefs).subtitle, 1);
  });
});
