import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { extractEmbeddedSubtitle, type RangeReader } from './extract.js';

const file = new Uint8Array(
  readFileSync(
    fileURLToPath(new URL('./fixtures/fixture.mkv', import.meta.url))
  )
);

interface Probe extends RangeReader {
  calls: { start: number; length: number }[];
  maxInFlight: number;
}

function memoryReader(
  tweak: (start: number, length: number, bytes: Uint8Array) => Uint8Array = (
    _s,
    _l,
    b
  ) => b
): Probe {
  let inFlight = 0;
  const probe: Probe = {
    calls: [],
    maxInFlight: 0,
    async read(start, length) {
      probe.calls.push({ start, length });
      inFlight++;
      probe.maxInFlight = Math.max(probe.maxInFlight, inFlight);
      await new Promise((r) => setImmediate(r));
      inFlight--;
      const bytes = file.slice(start, Math.min(file.length, start + length));
      return tweak(start, length, bytes);
    },
  };
  return probe;
}

// Duration element (0x4489) holding a float64 of 2 h in ms.
function withTwoHourDuration(
  _s: number,
  length: number,
  bytes: Uint8Array
): Uint8Array {
  if (length === 4096 + 8 || length === 65536) return bytes;
  for (let i = 0; i + 10 <= bytes.length; i++) {
    if (bytes[i] === 0x44 && bytes[i + 1] === 0x89 && bytes[i + 2] === 0x88) {
      new DataView(bytes.buffer, bytes.byteOffset + i + 3, 8).setFloat64(
        0,
        7_200_000
      );
    }
  }
  return bytes;
}

// Minimal EBML writer (sizes < 127) for a hand-built file with a zlib-compressed track.
const ebml = (id: number[], ...body: (number[] | Uint8Array)[]) => {
  const bytes = body.flatMap((b) => [...b]);
  return [...id, 0x80 | bytes.length, ...bytes];
};
const ascii = (s: string) => [...new TextEncoder().encode(s)];

/** A Segment with one zlib-compressed Spanish track holding `frames`, one SimpleBlock each. */
function zlibTrackFile(frames: Uint8Array[]): RangeReader {
  const tracks = ebml(
    [0x16, 0x54, 0xae, 0x6b],
    ebml(
      [0xae],
      ebml([0xd7], [1]),
      ebml([0x83], [0x11]),
      ebml([0x86], ascii('S_TEXT/UTF8')),
      ebml([0x22, 0xb5, 0x9c], ascii('spa')),
      ebml(
        [0x6d, 0x80],
        ebml([0x62, 0x40], ebml([0x50, 0x34], ebml([0x42, 0x54], [0])))
      )
    )
  );
  const blocks = frames.map((f) => ebml([0xa3], [0x81, 0, 0, 0], f));
  const seekHead = (tracksAt: number, cuesAt: number) =>
    ebml(
      [0x11, 0x4d, 0x9b, 0x74],
      ebml(
        [0x4d, 0xbb],
        ebml([0x53, 0xab], [0x16, 0x54, 0xae, 0x6b]),
        ebml([0x53, 0xac], [tracksAt])
      ),
      ebml(
        [0x4d, 0xbb],
        ebml([0x53, 0xab], [0x1c, 0x53, 0xbb, 0x6b]),
        ebml([0x53, 0xac], [cuesAt])
      )
    );
  const cues = (blockOffsets: number[]) =>
    ebml(
      [0x1c, 0x53, 0xbb, 0x6b],
      ...blockOffsets.map((at, i) =>
        ebml(
          [0xbb],
          ebml([0xb3], [i]),
          // The reader skips 5 bytes after cluster + relative position
          ebml(
            [0xb7],
            ebml([0xf7], [1]),
            ebml([0xf1], [at - 5]),
            ebml([0xf0], [0])
          )
        )
      )
    );
  const tracksAt = seekHead(0, 0).length;
  const cuesAt = tracksAt + tracks.length;
  let at = cuesAt + cues(blocks.map(() => 0)).length;
  const offsets = blocks.map((b) => {
    const start = at;
    at += b.length;
    return start;
  });
  const bytes = new Uint8Array([
    // Segment with an 8-byte size
    ...[0x18, 0x53, 0x80, 0x67, 0x01, 0, 0, 0, 0, 0, 0x10, 0],
    ...seekHead(tracksAt, cuesAt),
    ...tracks,
    ...cues(offsets),
    ...blocks.flat(),
  ]);
  return {
    read: async (start, length) => bytes.slice(start, start + length),
  };
}
const deflated = (text: string) =>
  new Uint8Array(deflateSync(new TextEncoder().encode(text)));

describe('extractEmbeddedSubtitle', () => {
  it('rejectsOversizeIndexElement', async () => {
    const reader = memoryReader((_s, length, bytes) => {
      const isCues =
        length === 16 &&
        [0x1c, 0x53, 0xbb, 0x6b].every((b, i) => bytes[i] === b);
      if (!isCues) return bytes;
      // unknown-size marker: 8-byte vint with every value bit set
      return Uint8Array.from([
        0x1c, 0x53, 0xbb, 0x6b, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
      ]);
    });
    const out = await extractEmbeddedSubtitle(reader, 'spa');
    assert.equal(out.kind, 'incomplete-index');
    assert.ok(reader.calls.every((c) => c.length <= 8 * 1024 * 1024));
  });

  it('extractsSpanishTrack', async () => {
    const out = await extractEmbeddedSubtitle(memoryReader(), 'spa');
    assert.equal(out.kind, 'subtitles');
    if (out.kind !== 'subtitles') return;
    assert.equal(out.lines, 3);
    assert.match(out.srt, /00:00:01,000 --> 00:00:02,500\r?\nHola mundo/);
  });

  it('extractsAssTrackAsPlainText', async () => {
    const out = await extractEmbeddedSubtitle(memoryReader(), 'eng');
    assert.equal(out.kind, 'subtitles');
    if (out.kind !== 'subtitles') return;
    assert.match(out.srt, /Hello\r?\nworld/);
    assert.ok(!out.srt.includes('{\\i1}'));
  });

  it('oneRequestPerLine', async () => {
    const reader = memoryReader();
    const out = await extractEmbeddedSubtitle(reader, 'spa');
    assert.equal(out.kind, 'subtitles');
    if (out.kind !== 'subtitles') return;
    // head + (header, body) for Info, Tracks and Cues, then one read per line
    assert.equal(reader.calls.length, 7 + out.lines);
    assert.equal(reader.maxInFlight, 1);
  });

  it('noLanguage', async () => {
    assert.deepEqual(await extractEmbeddedSubtitle(memoryReader(), 'ger'), {
      kind: 'no-language',
    });
  });

  it('readFailurePropagates', async () => {
    const failing: RangeReader = {
      read: () => Promise.reject(new Error('network down')),
    };
    await assert.rejects(
      extractEmbeddedSubtitle(failing, 'spa'),
      /network down/
    );
  });

  it('incompleteIndex', async () => {
    const out = await extractEmbeddedSubtitle(
      memoryReader(withTwoHourDuration),
      'spa'
    );
    assert.deepEqual(out, { kind: 'incomplete-index', durationMs: 7_200_000 });
  });

  it('survivesBadBlock', async () => {
    let windows = 0;
    const reader = memoryReader((_s, length, bytes) => {
      if (length !== 4096 + 8) return bytes;
      return ++windows === 2 ? new Uint8Array(length).fill(0xff) : bytes;
    });
    const out = await extractEmbeddedSubtitle(reader, 'spa');
    assert.equal(out.kind, 'subtitles');
    if (out.kind !== 'subtitles') return;
    assert.equal(out.lines, 2);
    assert.match(out.srt, /Hola mundo/);
    assert.match(out.srt, /Tercera/);
  });

  it('survivesTruncatedWindow', async () => {
    const reader = memoryReader((_s, length, bytes) =>
      length === 4096 + 8 ? new Uint8Array(0) : bytes
    );
    const out = await extractEmbeddedSubtitle(reader, 'spa');
    assert.equal(out.kind, 'subtitles');
    if (out.kind === 'subtitles') assert.equal(out.lines, 0);
  });

  it('noTracksMeansNoLanguage', async () => {
    const out = await extractEmbeddedSubtitle(
      { read: async () => new Uint8Array(0) },
      'spa'
    );
    assert.deepEqual(out, { kind: 'no-language' });
  });

  it('reReadsABlockThatDoesNotFitTheWindow', async () => {
    // The first read of every block returns only its first 16 bytes
    const reader = memoryReader((_s, length, bytes) =>
      length === 4096 + 8 ? bytes.slice(0, 16) : bytes
    );
    const outcome = await extractEmbeddedSubtitle(reader, 'spa');
    assert.equal(outcome.kind, 'subtitles');
    if (outcome.kind !== 'subtitles') return;
    assert.equal(outcome.lines, 3);
    assert.match(outcome.srt, /Hola mundo/);
    assert.match(outcome.srt, /Segunda línea/);
  });

  it('skipsALineWhoseBlockIsStillCutAfterTheReRead', async () => {
    const reader = memoryReader((_s, length, bytes) =>
      length >= 4096 + 8 && length < 60000 ? bytes.slice(0, 16) : bytes
    );
    const outcome = await extractEmbeddedSubtitle(reader, 'spa');
    assert.deepEqual(outcome.kind === 'subtitles' && outcome.lines, 0);
  });

  it('extractsAZlibCompressedTrack', async () => {
    const outcome = await extractEmbeddedSubtitle(
      zlibTrackFile([deflated('Hola'), deflated('Adiós')]),
      'spa'
    );
    assert.equal(outcome.kind, 'subtitles');
    if (outcome.kind !== 'subtitles') return;
    assert.equal(outcome.lines, 2);
    assert.match(outcome.srt, /Hola/);
    assert.match(outcome.srt, /Adiós/);
  });

  it('aFrameThatCannotBeDecodedMakesTheTrackUnavailable', async () => {
    const outcome = await extractEmbeddedSubtitle(
      zlibTrackFile([deflated('Hola'), new Uint8Array([1, 2, 3])]),
      'spa'
    );
    assert.deepEqual(outcome, { kind: 'unsupported-encoding' });
  });
});
