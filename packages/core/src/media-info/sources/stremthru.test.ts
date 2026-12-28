import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the debrid services import each other.
import '../../index.js';
import { fromWireMediaInfo } from './stremthru.js';

describe('fromWireMediaInfo', () => {
  it('keeps the container indexes and track details of media_info v2', () => {
    const record = fromWireMediaInfo({
      v: 2,
      video: { codec: 'hevc', w: 3840, h: 2160, bit_depth: 10, index: 0 },
      audio: [
        {
          codec: 'dts',
          profile: 'DTS-HD MA',
          lang: 'eng',
          ch: 8,
          br: 3456000,
          sample_rate: 48000,
          index: 2,
        },
      ],
      subtitle: [{ codec: 'subrip', lang: 'eng', index: 1 }],
      format: { n: 'matroska,webm', dur: 60e9 },
    });
    assert.ok(record);
    assert.deepEqual(
      record.tracks.map((t) => [t.type, t.index]),
      [
        ['video', 0],
        ['subtitle', 1],
        ['audio', 2],
      ]
    );
    const video = record.tracks.find((t) => t.type === 'video');
    const audio = record.tracks.find((t) => t.type === 'audio');
    assert.equal(video?.type === 'video' && video.bitDepth, 10);
    assert.equal(audio?.bitrate, 3456000);
    assert.equal(audio?.type === 'audio' && audio.sampleRate, 48000);
  });

  it('numbers tracks in order when a report has no indexes', () => {
    const record = fromWireMediaInfo({
      v: 1,
      video: { codec: 'h264' },
      audio: [{ codec: 'aac', index: 1 }, { codec: 'ac3' }],
    });
    assert.deepEqual(
      record?.tracks.map((t) => t.index),
      [0, 1, 2]
    );
  });

  it('numbers tracks in order when an index is out of range', () => {
    const record = fromWireMediaInfo({
      video: { codec: 'h264', index: 0 },
      audio: [{ codec: 'aac', index: 2 ** 53 }],
    });
    assert.deepEqual(
      record?.tracks.map((t) => t.index),
      [0, 1]
    );
  });

  it('numbers tracks in order when indexes repeat', () => {
    const record = fromWireMediaInfo({
      video: { codec: 'h264', index: 0 },
      audio: [
        { codec: 'aac', index: 1 },
        { codec: 'ac3', index: 1 },
      ],
    });
    assert.deepEqual(
      record?.tracks.map((t) => t.index),
      [0, 1, 2]
    );
  });
});
