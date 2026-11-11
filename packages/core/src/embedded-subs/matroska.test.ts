import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
