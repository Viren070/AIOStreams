import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import StreamDeduplicator from './deduplicator.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

function makeStream(
  mediaInfoQuality: 'probe' | 'indexer' | 'addon' | undefined,
  languages: string[],
  subtitles: string[],
  filename?: string
): ParsedStream {
  return {
    id: Math.random().toString(),
    type: 'p2p',
    filename,
    parsedFile: {
      audioChannels: [],
      visualTags: [],
      audioTags: [],
      languages,
      subtitles,
      mediaInfoQuality,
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

describe('edition-aware duplicate groups', () => {
  function release(
    filename: string,
    hash: string,
    size: number,
    edition?: string
  ) {
    const stream = makeStream(undefined, [], [], filename);
    stream.torrent = { infoHash: hash.repeat(40), fileIdx: 0 };
    stream.size = size;
    if (edition) stream.parsedFile!.editions = [edition];
    return stream;
  }

  function group(
    streams: ParsedStream[],
    options: NonNullable<UserData['deduplicator']> = {}
  ) {
    return new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename', 'infoHash', 'smartDetect'],
        p2p: 'single_result',
        ...options,
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate(streams);
  }

  it('does not connect different cuts through an unmarked release', async () => {
    // A-B share only a filename, B-C only a hash. All size buckets differ.
    for (const order of ['012', '021', '102', '120', '201', '210']) {
      const streams = [
        release('One.mkv', 'a', 1e9, 'Theatrical'),
        release('One.mkv', 'b', 2e9),
        release('Two.mkv', 'b', 4e9, "Director's Cut"),
      ];
      const results = await group(
        [...order].map((i) => streams[Number(i)]),
        { smartDetectAttributes: ['size', 'edition'] }
      );
      assert.deepEqual(
        new Set(results.map((s) => s.id)),
        new Set(streams.map((s) => s.id))
      );
    }
  });

  it('keeps distinct editions with identical smart attributes separate', async () => {
    const results = await group([
      release('One.mkv', 'a', 1e9, 'Theatrical'),
      release('Two.mkv', 'b', 1e9, "Director's Cut"),
      release('Three.mkv', 'c', 1e9, 'Extended Edition'),
      release('Four.mkv', 'd', 1e9),
      release('Five.mkv', 'e', 1e9, "Director's Cut"),
    ]);
    assert.equal(results.length, 4);
    assert.deepEqual(
      new Set(results.map((s) => s.parsedFile?.editions?.[0])),
      new Set(['Theatrical', "Director's Cut", 'Extended Edition', undefined])
    );
  });

  it('collapses exact copies of the same cut, including unmarked copies', async () => {
    for (const edition of ['Theatrical', undefined]) {
      const results = await group([
        release('One.mkv', 'a', 1e9, edition),
        release('One.mkv', 'a', 1e9, edition),
      ]);
      assert.equal(results.length, 1);
    }
  });

  it('recognises the same set of editions regardless of order or duplicates', async () => {
    const a = release('One.mkv', 'a', 1e9);
    const b = release('Two.mkv', 'b', 1e9);
    a.parsedFile!.editions = ['Uncut', 'Extended Edition', 'Uncut'];
    b.parsedFile!.editions = ['Extended Edition', 'Uncut'];
    assert.equal((await group([a, b])).length, 1);
  });

  it('preserves existing behaviour when edition matching is off', async () => {
    const pair = () => [
      release('One.mkv', 'a', 1e9, 'Theatrical'),
      release('One.mkv', 'a', 1e9, "Director's Cut"),
    ];
    assert.equal(
      (await group(pair(), { keys: ['filename', 'infoHash'] })).length,
      1
    );
    assert.equal(
      (await group(pair(), { smartDetectAttributes: ['size'] })).length,
      1
    );
  });

  it('honours an explicit edition attribute with Smart Detect alone', async () => {
    const results = await group(
      [
        release('One.mkv', 'a', 1e9, 'Theatrical'),
        release('Two.mkv', 'b', 1e9, "Director's Cut"),
      ],
      { keys: ['smartDetect'], smartDetectAttributes: ['edition', 'size'] }
    );
    assert.equal(results.length, 2);
  });

  it('retains transitive matching within a single cut', async () => {
    const results = await group([
      release('One.mkv', 'a', 1e9, 'Theatrical'),
      release('One.mkv', 'b', 2e9, 'Theatrical'),
      release('Two.mkv', 'b', 4e9, 'Theatrical'),
    ]);
    assert.equal(results.length, 1);
  });
});

describe('deduplicate', () => {
  it('file extension gets stripped correctly', async () => {
    const stream1 = makeStream(undefined, [], [], 'Name.mkv');
    const stream2 = makeStream(undefined, [], [], 'Name');
    const results = await dedup([stream1, stream2]);
    assert.equal(results.length, 1);
  });

  it('repost suffix gets stripped correctly', async () => {
    const stream1 = makeStream(undefined, [], [], 'Name-xpost');
    const stream2 = makeStream(undefined, [], [], 'Name');
    const results = await dedup([stream1, stream2]);
    assert.equal(results.length, 1);
  });

  it('repost suffix and file extension get stripped correctly together', async () => {
    const stream1 = makeStream(undefined, [], [], 'Name.mkv-xpost');
    const stream2 = makeStream(undefined, [], [], 'Name');
    const results = await dedup([stream1, stream2]);
    assert.equal(results.length, 1);
  });
});

describe('mergeLanguagesAndSubtitles', () => {
  it('takes only the probe, discarding the indexer entirely', () => {
    const winner = makeStream(undefined, [], []);
    const indexerOther = makeStream('indexer', ['English'], ['English']);
    const probeOther = makeStream('probe', ['French'], ['French']);
    merge(winner, [indexerOther, probeOther]);
    assert.deepEqual(winner.parsedFile?.languages, ['French']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['French']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'probe');
  });

  it('takes only the indexer, discarding the addon entirely', () => {
    const winner = makeStream(undefined, [], []);
    const indexerOther = makeStream('indexer', ['English'], ['English']);
    const addonOther = makeStream('addon', ['French'], ['French']);
    merge(winner, [indexerOther, addonOther]);
    assert.deepEqual(winner.parsedFile?.languages, ['English']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['English']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'indexer');
  });

  it('never lets a lower-tier other contaminate a winner already at the best tier', () => {
    const winner = makeStream('probe', ['English'], ['English']);
    const other = makeStream('addon', ['French'], ['French']);
    merge(winner, [other]);
    assert.deepEqual(winner.parsedFile?.languages, ['English']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['English']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'probe');
  });

  it('unions two sources that share the same tier', () => {
    const winner = makeStream('addon', ['English'], []);
    const other = makeStream('addon', ['French'], ['French']);
    merge(winner, [other]);
    assert.deepEqual(winner.parsedFile?.languages, ['English', 'French']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['French']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'addon');
  });

  it('falls back to merging everything when nobody has any tier', () => {
    const winner = makeStream(undefined, [], []);
    const other1 = makeStream(undefined, ['English'], []);
    const other2 = makeStream(undefined, ['French'], ['French']);
    merge(winner, [other1, other2]);
    assert.deepEqual(winner.parsedFile?.languages, ['English', 'French']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['French']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, undefined);
  });

  it('any real tier beats a source with no tier at all', () => {
    const winner = makeStream(undefined, [], []);
    const addonOther = makeStream('addon', ['English'], []);
    const unrankedOther = makeStream(undefined, ['French'], ['French']);
    merge(winner, [addonOther, unrankedOther]);
    assert.deepEqual(winner.parsedFile?.languages, ['English']);
    assert.deepEqual(winner.parsedFile?.subtitles, []);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'addon');
  });
});
