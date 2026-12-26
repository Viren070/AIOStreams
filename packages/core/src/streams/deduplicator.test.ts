import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import StreamDeduplicator from './deduplicator.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

type Quality = 'probe' | 'indexer' | 'addon' | undefined;

interface StreamOptions {
  quality?: Quality;
  languages?: string[];
  subtitles?: string[];
  filename?: string;
}

let nextStreamId = 1;

function makeStream({
  quality,
  languages = [],
  subtitles = [],
  filename,
}: StreamOptions = {}): ParsedStream {
  return {
    id: `stream-${nextStreamId++}`,
    type: 'p2p',
    filename,
    parsedFile: {
      audioChannels: [],
      visualTags: [],
      audioTags: [],
      languages,
      subtitles,
      mediaInfoQuality: quality,
    },
    addon: {
      instanceId: 'test-instance',
      resultPassthrough: false,
      preset: { id: 'test-preset' },
    },
  } as unknown as ParsedStream;
}

// Access the private merge method directly to exercise it without
// standing up a full dedup grouping/winner-selection pipeline.
function merge(winner: ParsedStream, others: ParsedStream[]) {
  const dedup = new StreamDeduplicator({} as UserData) as unknown as {
    mergeLanguagesAndSubtitles: (
      winner: ParsedStream,
      others: ParsedStream[],
      fields: readonly string[]
    ) => void;
  };
  dedup.mergeLanguagesAndSubtitles(winner, others, ['languages', 'subtitles']);
}

async function dedup(streams: ParsedStream[]) {
  const deduplicator = new StreamDeduplicator({
    deduplicator: {
      enabled: true,
      keys: ['filename'],
      p2p: 'single_result',
    },
    presets: [],
    services: [],
  } as unknown as UserData);
  return deduplicator.deduplicate(streams);
}

describe('deduplicate', () => {
  const cases: Array<[string, string, string]> = [
    ['file extension gets stripped correctly', 'Name.mkv', 'Name'],
    ['repost suffix gets stripped correctly', 'Name-xpost', 'Name'],
    [
      'repost suffix and file extension get stripped correctly together',
      'Name.mkv-xpost',
      'Name',
    ],
  ];

  for (const [name, filename1, filename2] of cases) {
    it(name, async () => {
      const results = await dedup([
        makeStream({ filename: filename1 }),
        makeStream({ filename: filename2 }),
      ]);
      assert.equal(results.length, 1);
    });
  }
});

describe('mergeLanguagesAndSubtitles', () => {
  const cases: Array<{
    name: string;
    winner: StreamOptions;
    others: StreamOptions[];
    expected: { languages: string[]; subtitles: string[]; quality: Quality };
  }> = [
    {
      name: 'takes only the probe, discarding the indexer entirely',
      winner: {},
      others: [
        { quality: 'indexer', languages: ['English'], subtitles: ['English'] },
        { quality: 'probe', languages: ['French'], subtitles: ['French'] },
      ],
      expected: { languages: ['French'], subtitles: ['French'], quality: 'probe' },
    },
    {
      name: 'takes only the indexer, discarding the addon entirely',
      winner: {},
      others: [
        { quality: 'indexer', languages: ['English'], subtitles: ['English'] },
        { quality: 'addon', languages: ['French'], subtitles: ['French'] },
      ],
      expected: { languages: ['English'], subtitles: ['English'], quality: 'indexer' },
    },
    {
      name: 'never lets a lower-tier other contaminate a winner already at the best tier',
      winner: { quality: 'probe', languages: ['English'], subtitles: ['English'] },
      others: [
        { quality: 'addon', languages: ['French'], subtitles: ['French'] },
      ],
      expected: { languages: ['English'], subtitles: ['English'], quality: 'probe' },
    },
    {
      name: 'unions two sources that share the same tier',
      winner: { quality: 'addon', languages: ['English'] },
      others: [
        { quality: 'addon', languages: ['French'], subtitles: ['French'] },
      ],
      expected: {
        languages: ['English', 'French'],
        subtitles: ['French'],
        quality: 'addon',
      },
    },
    {
      name: 'falls back to merging everything when nobody has any tier',
      winner: {},
      others: [
        { languages: ['English'] },
        { languages: ['French'], subtitles: ['French'] },
      ],
      expected: {
        languages: ['English', 'French'],
        subtitles: ['French'],
        quality: undefined,
      },
    },
    {
      name: 'any real tier beats a source with no tier at all',
      winner: {},
      others: [
        { quality: 'addon', languages: ['English'] },
        { languages: ['French'], subtitles: ['French'] },
      ],
      expected: { languages: ['English'], subtitles: [], quality: 'addon' },
    },
  ];

  for (const { name, winner: winnerOpts, others, expected } of cases) {
    it(name, () => {
      const winner = makeStream(winnerOpts);
      merge(winner, others.map(makeStream));
      assert.deepEqual(winner.parsedFile?.languages, expected.languages);
      assert.deepEqual(winner.parsedFile?.subtitles, expected.subtitles);
      assert.equal(winner.parsedFile?.mediaInfoQuality, expected.quality);
    });
  }
});
