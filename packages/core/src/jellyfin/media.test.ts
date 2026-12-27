import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildMediaSource, buildMediaStreams } from './media.js';
import { trackPreferencesFrom } from './track-defaults.js';
import type { MediaSourceRecord } from './types.js';

const record = (...langs: string[]) =>
  ({
    msid: 'a',
    url: 'http://host/a.mkv',
    container: 'mkv',
    label: 'a',
    live: false,
    subtitles: langs.map((lang, i) => ({
      id: String(i),
      url: `http://host/${i}.srt`,
      lang,
      source: 'addon',
      title: 'Same.Release',
    })),
    extension: {},
  }) as unknown as MediaSourceRecord;

const opts = {
  subtitleFormat: () => 'vtt' as const,
  subtitleUrl: (index: number) => `/${index}`,
};

const languages = (listed: string[] | undefined, ...langs: string[]) =>
  buildMediaStreams(record(...langs), { ...opts, subtitleLanguages: listed })
    .filter((s) => s.Type === 'Subtitle')
    .map((s) => s.Language);

describe('buildMediaStreams', () => {
  it('tags a region the user lists apart from its language', () => {
    const listed = ['por', 'pt-BR', 'eng'];
    assert.deepEqual(languages(listed, 'pob', 'por', 'pt-br', 'eng'), [
      'pt-BR',
      'por',
      'pt-BR',
      'eng',
    ]);
    assert.deepEqual(languages(['es-MX'], 'spn', 'spa'), ['es-MX', 'spa']);
  });

  it('keeps the language code when the user lists only the language', () => {
    assert.deepEqual(languages(['por'], 'pob', 'por'), ['por', 'por']);
    assert.deepEqual(languages([], 'pob'), ['por']);
  });

  it('keeps the language code for a region read as its language', () => {
    assert.deepEqual(languages(['fr-CA'], 'fre'), languages(undefined, 'fre'));
    assert.deepEqual(languages(['pt-PT'], 'por', 'pob'), ['por', 'por']);
  });

  it('tags nothing when neither language is known', () => {
    assert.deepEqual(
      languages(['qq-QQ'], 'gibberish'),
      languages(undefined, 'gibberish')
    );
  });

  it('keeps the language code for a client that is not given the languages', () => {
    assert.deepEqual(languages(undefined, 'pob', 'por'), ['por', 'por']);
  });
});

describe('buildMediaSource', () => {
  const start = (subtitleLanguages: string[], ...langs: string[]) => {
    const source = buildMediaSource(record(...langs), {
      ...opts,
      id: 'a',
      includeExtension: false,
      tracks: trackPreferencesFrom({
        SubtitleLanguages: subtitleLanguages,
        SubtitleMode: 'Always',
      }),
      subtitleLanguages,
    });
    return source.DefaultSubtitleStreamIndex;
  };

  it('starts on the region the user lists first, wherever it is in the list', () => {
    const [first, second] = [
      start(['pt-BR', 'por'], 'pob', 'por'),
      start(['por', 'pt-BR'], 'pob', 'por'),
    ];
    assert.equal(Number(second) - Number(first), 1);
  });

  it('falls back to the other region', () => {
    const [eng, pob] = buildMediaStreams(record('eng', 'pob'), opts)
      .filter((s) => s.Type === 'Subtitle')
      .map((s) => s.Index);
    assert.notEqual(eng, pob);
    assert.equal(start(['por', 'pt-BR'], 'eng', 'pob'), pob);
    assert.equal(start(['pt-BR'], 'eng', 'pob'), pob);
  });
});
