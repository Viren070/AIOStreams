import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  languageToStreamTag,
  regionFromTitle,
  tagLanguage,
  withRegionalFallbacks,
} from './languages.js';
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
    assert.equal(regionFromTitle('Portuguese', 'Brasil'), 'pt-BR');
    assert.equal(regionFromTitle('Português', 'pt-BR'), 'pt-BR');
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
    assert.equal(regionFromTitle('pt-PT', 'Brasil'), 'pt-PT');
    assert.equal(regionFromTitle('eng', 'Brazil commentary'), 'eng');
    assert.equal(regionFromTitle('spa', 'Latin American'), 'es-MX');
    assert.equal(regionFromTitle('Spanish', 'Latin American'), 'es-MX');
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

describe('withRegionalFallbacks', () => {
  it('adds regional variants after a base language unless already listed', () => {
    assert.deepEqual(withRegionalFallbacks(['por']), ['por', 'pt-BR']);
    assert.deepEqual(withRegionalFallbacks(['spa']), ['spa', 'es-MX']);
    assert.deepEqual(withRegionalFallbacks(['por', 'eng']), [
      'por',
      'pt-BR',
      'eng',
    ]);
    assert.deepEqual(withRegionalFallbacks(['pt-BR', 'por']), ['pt-BR', 'por']);
    assert.deepEqual(withRegionalFallbacks(['por', 'eng', 'pt-BR']), [
      'por',
      'eng',
      'pt-BR',
    ]);
    assert.deepEqual(withRegionalFallbacks(['por', 'eng', 'pt_BR']), [
      'por',
      'eng',
      'pt_BR',
    ]);
    assert.deepEqual(withRegionalFallbacks(['por', 'por']), ['por', 'pt-BR']);
  });

  it('keeps explicit regional preferences without expanding to other regions', () => {
    for (const tag of [
      'pt-BR',
      'pt_BR',
      'pt-PT',
      'pt-AO',
      'es-MX',
      'es-419',
      'es-ES',
      'es-AR',
    ])
      assert.deepEqual(withRegionalFallbacks([tag]), [tag], tag);
    assert.equal(tagLanguage('pt_BR'), 'Portuguese (Brazil)');
    assert.equal(tagLanguage('es_419'), 'Latino');
  });
});

describe('languageToStreamTag', () => {
  const streamsOf = (
    items: Array<Record<string, unknown>>
  ): JellyfinMediaStream[] => items as unknown as JellyfinMediaStream[];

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
    const streams = streamsOf(
      ['Portuguese', 'Portuguese (Brazil)'].map((name, i) => ({
        Type: 'Subtitle',
        Index: i,
        Language: languageToStreamTag(name),
      }))
    );
    const prefs = trackPreferencesFrom({
      SubtitleLanguages: ['pt-BR', 'por'],
      SubtitleMode: 'Always',
    });
    assert.equal(defaultTrackIndexes(streams, prefs).subtitle, 1);
  });

  it('keeps base-language defaults working for regional-only tracks', () => {
    const brOnly = streamsOf([
      { Type: 'Audio', Index: 0, Language: 'eng' },
      { Type: 'Subtitle', Index: 1, Language: 'pt-BR' },
    ]);
    assert.equal(
      defaultTrackIndexes(
        brOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['por'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      1
    );
    assert.equal(
      defaultTrackIndexes(
        brOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['por'],
          SubtitleMode: 'Smart',
        })
      ).subtitle,
      1
    );

    const latamOnly = streamsOf([
      { Type: 'Subtitle', Index: 0, Language: 'es-MX' },
    ]);
    assert.equal(
      defaultTrackIndexes(
        latamOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['spa'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      0
    );

    // Exact base match still wins over the regional fallback.
    const both = streamsOf([
      { Type: 'Subtitle', Index: 0, Language: 'pt-BR' },
      { Type: 'Subtitle', Index: 1, Language: 'por' },
    ]);
    assert.equal(
      defaultTrackIndexes(
        both,
        trackPreferencesFrom({
          SubtitleLanguages: ['por'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      1
    );

    // Regional fallback beats an undetermined forced track and later languages.
    const withUndForced = streamsOf([
      { Type: 'Subtitle', Index: 0, Language: 'und', IsForced: true },
      { Type: 'Subtitle', Index: 1, Language: 'eng' },
      { Type: 'Subtitle', Index: 2, Language: 'pt-BR' },
    ]);
    assert.equal(
      defaultTrackIndexes(
        withUndForced,
        trackPreferencesFrom({
          SubtitleLanguages: ['por', 'eng'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      2
    );

    // OnlyForced and Default modes also find regional fallbacks before und/other languages.
    const forcedTracks = streamsOf([
      { Type: 'Subtitle', Index: 0, Language: 'und', IsForced: true },
      { Type: 'Subtitle', Index: 1, Language: 'pt-BR', IsForced: true },
    ]);
    assert.equal(
      defaultTrackIndexes(
        forcedTracks,
        trackPreferencesFrom({
          SubtitleLanguages: ['por'],
          SubtitleMode: 'OnlyForced',
        })
      ).subtitle,
      1
    );
    assert.equal(
      defaultTrackIndexes(
        streamsOf([
          { Type: 'Subtitle', Index: 0, Language: 'und', IsForced: true },
        ]),
        trackPreferencesFrom({
          SubtitleLanguages: ['por'],
          SubtitleMode: 'OnlyForced',
        })
      ).subtitle,
      0
    );
    const defaultTracks = streamsOf([
      { Type: 'Subtitle', Index: 0, Language: 'eng', IsDefault: true },
      { Type: 'Subtitle', Index: 1, Language: 'pt-BR', IsForced: true },
    ]);
    assert.equal(
      defaultTrackIndexes(
        defaultTracks,
        trackPreferencesFrom({
          SubtitleLanguages: ['por'],
          SubtitleMode: 'Default',
        })
      ).subtitle,
      1
    );
  });

  it('keeps explicit regional preferences from matching other regions', () => {
    const ptOnly = streamsOf([{ Type: 'Subtitle', Index: 0, Language: 'por' }]);
    assert.equal(
      defaultTrackIndexes(
        ptOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['pt-BR'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      -1
    );

    const brOnly = streamsOf([
      { Type: 'Subtitle', Index: 0, Language: 'pt-BR' },
    ]);
    assert.equal(
      defaultTrackIndexes(
        brOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['pt-PT'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      -1
    );

    const esOnly = streamsOf([{ Type: 'Subtitle', Index: 0, Language: 'spa' }]);
    assert.equal(
      defaultTrackIndexes(
        esOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['es-MX'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      -1
    );

    const latamOnly = streamsOf([
      { Type: 'Subtitle', Index: 0, Language: 'es-MX' },
    ]);
    assert.equal(
      defaultTrackIndexes(
        latamOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['es-ES'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      -1
    );

    // Underscore regional tags match their region and do not fall back to base.
    assert.equal(
      defaultTrackIndexes(
        brOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['por', 'pt_BR'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      0
    );
    assert.equal(
      defaultTrackIndexes(
        ptOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['pt_BR'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      -1
    );
    assert.equal(
      defaultTrackIndexes(
        latamOnly,
        trackPreferencesFrom({
          SubtitleLanguages: ['spa', 'es_419'],
          SubtitleMode: 'Always',
        })
      ).subtitle,
      0
    );
  });

  it('treats regional audio as matching base preferences in Smart mode and audio selection', () => {
    const streams = streamsOf([
      { Type: 'Audio', Index: 0, Language: 'eng' },
      { Type: 'Audio', Index: 1, Language: 'pt-BR', IsOriginal: true },
      { Type: 'Subtitle', Index: 2, Language: 'pt-BR' },
    ]);
    const smart = defaultTrackIndexes(
      streams,
      trackPreferencesFrom({
        AudioLanguages: ['por'],
        PlayDefaultAudioTrack: false,
        SubtitleLanguages: ['por'],
        SubtitleMode: 'Smart',
      })
    );
    assert.equal(smart.audio, 1);
    assert.equal(smart.subtitle, -1);

    const original = defaultTrackIndexes(
      streams,
      trackPreferencesFrom({
        AudioLanguages: ['OriginalLanguage'],
        PlayDefaultAudioTrack: false,
      }),
      'pt'
    );
    assert.equal(original.audio, 1);

    const explicitOriginal = defaultTrackIndexes(
      streams,
      trackPreferencesFrom({
        AudioLanguages: ['OriginalLanguage'],
        PlayDefaultAudioTrack: false,
      }),
      'pt-PT'
    );
    assert.equal(explicitOriginal.audio, 0);
  });
});
