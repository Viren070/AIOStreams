import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { decodeFrame } from './frame-encoding.js';
import {
  elementBody,
  findBlock,
  parseCues,
  parseInfo,
  parseTracks,
  readSegmentLayout,
} from './matroska.js';

const file = new Uint8Array(
  readFileSync(
    fileURLToPath(new URL('./fixtures/fixture.mkv', import.meta.url))
  )
);

// Reads like an HTTP Range request would.
const range = (start: number, length: number) =>
  file.subarray(start, Math.min(file.length, start + length));

function readElement(segmentStart: number, relative: number): Uint8Array {
  const at = segmentStart + relative;
  const { headerLength, size } = elementBody(range(at, 16));
  return range(at + headerLength, size);
}

function fixtureIndex() {
  const layout = readSegmentLayout(range(0, 65536));
  const { segmentStart, positions } = layout;
  return {
    segmentStart,
    positions,
    info: parseInfo(readElement(segmentStart, positions.info!)),
    tracks: parseTracks(readElement(segmentStart, positions.tracks!)),
    cuesBody: readElement(segmentStart, positions.cues!),
  };
}

describe('matroska reader', () => {
  it('layoutFindsTracksAndCues', () => {
    const { positions } = readSegmentLayout(range(0, 65536));
    assert.notEqual(positions.tracks, undefined);
    assert.notEqual(positions.cues, undefined);
  });

  it('tracksOfFixture', () => {
    const { tracks } = fixtureIndex();
    assert.deepEqual(
      tracks.map((t) => [t.number, t.kind, t.codecId, t.language]),
      [
        [1, 'video', 'V_MPEG4/ISO/AVC', 'und'],
        [2, 'subtitle', 'S_TEXT/UTF8', 'spa'],
        [3, 'subtitle', 'S_TEXT/ASS', 'eng'],
      ]
    );
  });

  it('infoDuration', () => {
    const { info } = fixtureIndex();
    assert.equal(info.timecodeScaleNs, 1_000_000);
    assert.ok(Math.abs(info.durationMs! - 15000) <= 100);
  });

  it('cuesOfSpanishTrack', () => {
    const { cuesBody, info } = fixtureIndex();
    const cues = parseCues(cuesBody, 2, info.timecodeScaleNs);
    assert.deepEqual(
      cues.map((c) => c.timeMs),
      [1000, 5000, 12000]
    );
    assert.deepEqual(
      cues.map((c) => [c.clusterPosition, c.relativePosition]),
      [
        [1297, 4548],
        [12009, 3849],
        [32314, 2633],
      ]
    );
  });

  it('blocksOfSpanishTrack', () => {
    const { segmentStart, cuesBody, info } = fixtureIndex();
    const cues = parseCues(cuesBody, 2, info.timecodeScaleNs);
    const blocks = cues.map((c) =>
      findBlock(
        range(
          segmentStart + c.clusterPosition + c.relativePosition + 5,
          4096 + 8
        ),
        2
      )
    );
    assert.deepEqual(
      blocks.map((b) => new TextDecoder().decode(b!.payload)),
      ['Hola mundo', 'Segunda línea', 'Tercera']
    );
    assert.equal(blocks[0]!.durationMs, 1500);
  });

  it('blocksOfAssTrack', () => {
    const { segmentStart, cuesBody, info } = fixtureIndex();
    const cues = parseCues(cuesBody, 3, info.timecodeScaleNs);
    const texts = cues.map((c) =>
      new TextDecoder().decode(
        findBlock(
          range(
            segmentStart + c.clusterPosition + c.relativePosition + 5,
            4096 + 8
          ),
          3
        )!.payload
      )
    );
    assert.equal(texts[0], '0,0,Default,,0,0,0,,{\\i1}Hello{\\i0}\\Nworld');
    assert.equal(texts[1], '1,0,Default,,0,0,0,,Second line');
  });

  it('findBlock returns undefined for another track', () => {
    const { segmentStart, cuesBody, info } = fixtureIndex();
    const [c] = parseCues(cuesBody, 2, info.timecodeScaleNs);
    const window = range(
      segmentStart + c!.clusterPosition + c!.relativePosition + 5,
      4096 + 8
    );
    assert.equal(findBlock(window, 3), undefined);
  });
});

describe('findBlock timecode scale', () => {
  it('returns BlockDuration in ms for a non-default scale', () => {
    // BlockGroup(a0) { Block(a1) track 1, tc 0, flags 0, "hi"; BlockDuration(9b) = 4 ticks }
    const window = Uint8Array.from([
      0xa0, 0x8b, 0xa1, 0x86, 0x81, 0, 0, 0, 0x68, 0x69, 0x9b, 0x81, 4,
    ]);
    // 4 ticks * 500 000 ns = 2 ms
    assert.equal(findBlock(window, 1, 500_000)!.durationMs, 2);
    assert.equal(findBlock(window, 1)!.durationMs, 4);
    // 4 ticks * 300 000 ns = 1.2 ms: whole milliseconds only
    assert.equal(findBlock(window, 1, 300_000)!.durationMs, 1);
  });
});

/** One EBML element; ids and sizes here fit the short forms used. */
function el(id: number[], body: number[]): number[] {
  return [...id, 0x80 | body.length, ...body];
}
const ascii = (s: string) => [...new TextEncoder().encode(s)];

describe('matroska synthetic elements', () => {
  it('readsFlagForced', () => {
    const entry = (number: number, forced?: number) =>
      el(
        [0xae],
        [
          ...el([0xd7], [number]),
          ...el([0x83], [0x11]),
          ...el([0x86], ascii('S_TEXT/UTF8')),
          ...el([0x22, 0xb5, 0x9c], ascii('spa')),
          ...(forced === undefined ? [] : el([0x55, 0xaa], [forced])),
        ]
      );
    const tracks = parseTracks(
      Uint8Array.from([...entry(1, 1), ...entry(2, 0), ...entry(3)])
    );
    assert.deepEqual(
      tracks.map((t) => [t.number, t.forced]),
      [
        [1, true],
        [2, false],
        [3, false],
      ]
    );
  });

  it('roundsTimesToWholeMilliseconds', () => {
    const duration = new Uint8Array(8);
    new DataView(duration.buffer).setFloat64(0, 1500.5);
    assert.equal(
      parseInfo(Uint8Array.from(el([0x44, 0x89], [...duration]))).durationMs,
      1501
    );
    const cues = Uint8Array.from(
      el(
        [0xbb],
        [
          ...el([0xb3], [3]),
          ...el(
            [0xb7],
            [...el([0xf7], [1]), ...el([0xf1], [0]), ...el([0xf0], [0])]
          ),
        ]
      )
    );
    // 3 ticks * 500 000 ns = 1.5 ms
    assert.equal(parseCues(cues, 1, 500_000)[0]!.timeMs, 2);
  });
});

// Minimal EBML writer for hand-built track entries (sizes < 127).
const ebml = (id: number[], ...body: (number[] | Uint8Array)[]) => {
  const bytes = body.flatMap((b) => [...b]);
  return [...id, 0x80 | bytes.length, ...bytes];
};
const subtitleTrack = (...extra: number[][]) =>
  new Uint8Array(
    ebml(
      [0xae],
      ebml([0xd7], [2]),
      ebml([0x83], [0x11]),
      ebml([0x86], [...new TextEncoder().encode('S_TEXT/UTF8')]),
      ...extra
    )
  );
const encodings = (...fields: number[][]) =>
  ebml([0x6d, 0x80], ebml([0x62, 0x40], ...fields));

describe('track content encodings', () => {
  it('a track without ContentEncodings has no encoding', () => {
    assert.equal(parseTracks(subtitleTrack())[0]!.encoding, undefined);
  });

  it('reads zlib frame compression, the default algorithm', () => {
    const [track] = parseTracks(subtitleTrack(encodings(ebml([0x50, 0x34]))));
    assert.deepEqual(track!.encoding, { kind: 'zlib' });
    const plain = new TextEncoder().encode('Hola mundo');
    assert.deepEqual(
      decodeFrame(track!.encoding, new Uint8Array(deflateSync(plain))),
      plain
    );
  });

  it('reads header stripping and restores the stripped bytes', () => {
    const [track] = parseTracks(
      subtitleTrack(
        encodings(
          ebml(
            [0x50, 0x34],
            ebml([0x42, 0x54], [3]),
            ebml([0x42, 0x55], [72, 111])
          )
        )
      )
    );
    assert.deepEqual(
      new TextDecoder().decode(
        decodeFrame(track!.encoding, new TextEncoder().encode('la'))
      ),
      'Hola'
    );
  });

  it('marks encryption and unknown algorithms as unsupported', () => {
    const encrypted = parseTracks(
      subtitleTrack(encodings(ebml([0x50, 0x33], [1])))
    );
    const bzlib = parseTracks(
      subtitleTrack(encodings(ebml([0x50, 0x34], ebml([0x42, 0x54], [1]))))
    );
    assert.deepEqual(encrypted[0]!.encoding, { kind: 'unsupported' });
    assert.deepEqual(bzlib[0]!.encoding, { kind: 'unsupported' });
  });

  it('ignores an encoding that does not cover block data', () => {
    const [track] = parseTracks(
      subtitleTrack(encodings(ebml([0x50, 0x32], [2]), ebml([0x50, 0x34])))
    );
    assert.equal(track!.encoding, undefined);
  });

  it('decodeFrame refuses a frame that inflates beyond the frame limit', () => {
    const bomb = new Uint8Array(deflateSync(new Uint8Array(1024 * 1024)));
    assert.ok(bomb.length < 4096);
    assert.equal(decodeFrame({ kind: 'zlib' }, bomb), undefined);
  });

  it('decodeFrame returns undefined for corrupt zlib data', () => {
    assert.equal(
      decodeFrame({ kind: 'zlib' }, new Uint8Array([1, 2, 3])),
      undefined
    );
  });
});

describe('findBlock with a block larger than the window', () => {
  it('reports how many bytes are missing', () => {
    const { segmentStart, cuesBody, info } = fixtureIndex();
    const [c] = parseCues(cuesBody, 2, info.timecodeScaleNs);
    const at = segmentStart + c!.clusterPosition + c!.relativePosition + 5;
    const whole = findBlock(range(at, 4096 + 8), 2)!;
    assert.equal(whole.missingBytes, undefined);
    const clipped = findBlock(range(at, 16), 2)!;
    assert.ok(clipped.missingBytes! > 0);
    const reread = findBlock(range(at, 16 + clipped.missingBytes!), 2)!;
    assert.equal(reread.missingBytes, undefined);
    assert.equal(new TextDecoder().decode(reread.payload), 'Hola mundo');
  });
});
