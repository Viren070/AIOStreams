import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import StreamFilterer from './filterer.js';
import type { StreamContext } from './context.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

function makeStream(
  id: string,
  parsed: {
    languages?: string[];
    subtitles?: string[];
    audioTags?: string[];
    audioChannels?: string[];
    visualTags?: string[];
  }
): ParsedStream {
  return {
    id,
    type: 'p2p',
    filename: `${id}.mkv`,
    parsedFile: {
      audioChannels: parsed.audioChannels ?? [],
      visualTags: parsed.visualTags ?? [],
      audioTags: parsed.audioTags ?? [],
      languages: parsed.languages ?? [],
      subtitles: parsed.subtitles ?? [],
    },
    addon: {
      instanceId: 'test-instance',
      resultPassthrough: false,
      preset: { id: 'test-preset' },
    },
  } as unknown as ParsedStream;
}

// The filterer only calls these async getters on the context for a request
// without metadata, so a minimal stub is enough to drive filter().
const context = {
  type: 'movie',
  id: 'tt0000001',
  parsedId: undefined,
  isAnime: false,
  getPermittedPatterns: async () => undefined,
  getMetadata: async () => undefined,
  getReleaseDates: async () => undefined,
  getEpisodeAirDate: async () => undefined,
  getEpisodeRuntime: async () => undefined,
  toExpressionContext: () => ({ type: 'movie', id: 'tt0000001' }),
} as unknown as StreamContext;

async function keptIds(userData: Partial<UserData>, streams: ParsedStream[]) {
  const filterer = new StreamFilterer(userData as UserData);
  const kept = await filterer.filter(streams, context);
  return kept.map((stream) => stream.id).sort();
}

describe('StreamFilterer excluded match mode', () => {
  const streams = () => [
    makeStream('only-truehd', { audioTags: ['TrueHD'] }),
    makeStream('both-excluded', { audioTags: ['TrueHD', 'DTS-HD MA'] }),
    makeStream('truehd-and-dd', { audioTags: ['TrueHD', 'DD'] }),
    makeStream('untagged', {}),
  ];
  const excludedAudioTags = [
    'TrueHD',
    'DTS-HD MA',
  ] as UserData['excludedAudioTags'];

  it('drops any stream with an excluded audio tag by default', async () => {
    assert.deepEqual(await keptIds({ excludedAudioTags }, streams()), [
      'untagged',
    ]);
  });

  it('treats mode any exactly like the default', async () => {
    assert.deepEqual(
      await keptIds(
        { excludedAudioTags, excludedAudioTagsMatchMode: 'any' },
        streams()
      ),
      ['untagged']
    );
  });

  it('keeps a stream with a playable tag in mode all', async () => {
    assert.deepEqual(
      await keptIds(
        { excludedAudioTags, excludedAudioTagsMatchMode: 'all' },
        streams()
      ),
      ['truehd-and-dd', 'untagged']
    );
  });

  it('drops an untagged stream in mode all when Unknown is excluded', async () => {
    assert.deepEqual(
      await keptIds(
        {
          excludedAudioTags: [
            'TrueHD',
            'DTS-HD MA',
            'Unknown',
          ] as UserData['excludedAudioTags'],
          excludedAudioTagsMatchMode: 'all',
        },
        streams()
      ),
      ['truehd-and-dd']
    );
  });

  it('applies the audio tag mode to audio tags only', async () => {
    const mixed = [
      // Kept by the audio filter in mode all; no visual tags to drop it.
      makeStream('audio-kept', { audioTags: ['TrueHD', 'DD'] }),
      // Kept by the audio filter in mode all, but the visual list (default
      // any) drops it for its 3D tag even though it also has HDR.
      makeStream('visual-dropped', {
        audioTags: ['TrueHD', 'DD'],
        visualTags: ['3D', 'HDR'],
      }),
    ];
    assert.deepEqual(
      await keptIds(
        {
          excludedAudioTags,
          excludedAudioTagsMatchMode: 'all',
          excludedVisualTags: ['3D'] as UserData['excludedVisualTags'],
        },
        mixed
      ),
      ['audio-kept']
    );
  });

  it('supports mode all for visual tags', async () => {
    const visual = [
      makeStream('only-3d', { visualTags: ['3D'] }),
      makeStream('3d-and-hdr', { visualTags: ['3D', 'HDR'] }),
    ];
    assert.deepEqual(
      await keptIds(
        {
          excludedVisualTags: ['3D'] as UserData['excludedVisualTags'],
          excludedVisualTagsMatchMode: 'all',
        },
        visual
      ),
      ['3d-and-hdr']
    );
  });

  it('supports mode all for audio channels', async () => {
    const channels = [
      makeStream('only-7.1', { audioChannels: ['7.1'] }),
      makeStream('7.1-and-5.1', { audioChannels: ['7.1', '5.1'] }),
    ];
    assert.deepEqual(
      await keptIds(
        {
          excludedAudioChannels: ['7.1'] as UserData['excludedAudioChannels'],
          excludedAudioChannelsMatchMode: 'all',
        },
        channels
      ),
      ['7.1-and-5.1']
    );
  });
});

describe('StreamFilterer required match mode', () => {
  const requiredAudioTags = ['DD', 'AAC'] as UserData['requiredAudioTags'];
  const streams = () => [
    makeStream('dd', { audioTags: ['DD'] }),
    makeStream('dd-aac', { audioTags: ['DD', 'AAC'] }),
    makeStream('truehd', { audioTags: ['TrueHD'] }),
    makeStream('untagged', {}),
  ];

  it('keeps a stream with any required audio tag by default', async () => {
    assert.deepEqual(await keptIds({ requiredAudioTags }, streams()), [
      'dd',
      'dd-aac',
    ]);
  });

  it('treats mode any exactly like the default', async () => {
    assert.deepEqual(
      await keptIds(
        { requiredAudioTags, requiredAudioTagsMatchMode: 'any' },
        streams()
      ),
      ['dd', 'dd-aac']
    );
  });

  it('keeps only streams with every required audio tag in mode all', async () => {
    assert.deepEqual(
      await keptIds(
        { requiredAudioTags, requiredAudioTagsMatchMode: 'all' },
        streams()
      ),
      ['dd-aac']
    );
  });

  it('supports mode all for visual tags', async () => {
    const visual = [
      makeStream('hdr', { visualTags: ['HDR'] }),
      makeStream('hdr-dv', { visualTags: ['HDR', 'DV'] }),
    ];
    assert.deepEqual(
      await keptIds(
        {
          requiredVisualTags: ['HDR', 'DV'] as UserData['requiredVisualTags'],
          requiredVisualTagsMatchMode: 'all',
        },
        visual
      ),
      ['hdr-dv']
    );
  });

  it('supports mode all for audio channels', async () => {
    const channels = [
      makeStream('5.1', { audioChannels: ['5.1'] }),
      makeStream('5.1-2.0', { audioChannels: ['5.1', '2.0'] }),
    ];
    assert.deepEqual(
      await keptIds(
        {
          requiredAudioChannels: [
            '5.1',
            '2.0',
          ] as UserData['requiredAudioChannels'],
          requiredAudioChannelsMatchMode: 'all',
        },
        channels
      ),
      ['5.1-2.0']
    );
  });
});

describe('StreamFilterer excluded languages and subtitles', () => {
  it('drops a result only when all of its languages are excluded', async () => {
    const results = [
      makeStream('only-french', { languages: ['French'] }),
      makeStream('french-english', { languages: ['French', 'English'] }),
      makeStream('untagged', {}),
    ];
    assert.deepEqual(
      await keptIds(
        { excludedLanguages: ['French'] as UserData['excludedLanguages'] },
        results
      ),
      ['french-english', 'untagged']
    );
  });

  it('drops an untagged result when Unknown is excluded', async () => {
    const results = [
      makeStream('english', { languages: ['English'] }),
      makeStream('untagged', {}),
    ];
    assert.deepEqual(
      await keptIds(
        { excludedLanguages: ['Unknown'] as UserData['excludedLanguages'] },
        results
      ),
      ['english']
    );
  });

  it('drops a result only when all of its subtitles are excluded', async () => {
    const results = [
      makeStream('only-french', { subtitles: ['French'] }),
      makeStream('french-english', { subtitles: ['French', 'English'] }),
      makeStream('untagged', {}),
    ];
    assert.deepEqual(
      await keptIds(
        { excludedSubtitles: ['French'] as UserData['excludedSubtitles'] },
        results
      ),
      ['french-english', 'untagged']
    );
  });
});
