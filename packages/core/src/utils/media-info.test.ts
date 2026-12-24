import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeParsedMediaInfos,
  parseMediaInfo,
  normaliseParsedMediaInfo,
} from './media-info.js';

describe('parseMediaInfo', () => {
  it('confirms an empty language list rather than dropping it, when an audio track has no language tag', () => {
    const result = parseMediaInfo({ audio: [{ codec: 'eac3', ch: 6 }] });
    assert.deepEqual(result?.languages, []);
    assert.equal(result?.mediaInfoQuality, 'probe');
  });

  it('confirms an empty audio list rather than dropping it, when the probe reports no audio tracks at all', () => {
    const result = parseMediaInfo({ audio: [] });
    assert.deepEqual(result?.languages, []);
    assert.deepEqual(result?.audioTracks, []);
  });

  it('confirms an empty subtitle list rather than dropping it, when the probe reports no subtitle tracks at all', () => {
    const result = parseMediaInfo({ subtitle: [] });
    assert.deepEqual(result?.subtitles, []);
    assert.deepEqual(result?.subtitleTracks, []);
  });

  it('leaves visual tags unset when the probe has no video section at all', () => {
    const result = parseMediaInfo({ audio: [{ codec: 'aac', lang: 'eng' }] });
    assert.equal(result?.visualTags, undefined);
  });

  it('leaves visual tags unset when the video section reports neither hdr nor bit depth', () => {
    const result = parseMediaInfo({
      video: { codec: 'hevc', w: 1920, h: 1080 },
    });
    assert.equal(result?.visualTags, undefined);
  });

  it('confirms the 10bit tag from bit depth alone, even without hdr info', () => {
    const result = parseMediaInfo({ video: { codec: 'hevc', bit_depth: 10 } });
    assert.deepEqual(result?.visualTags, ['10bit']);
  });

  it('keeps the bitrate and sample rate a probe measured for each audio track', () => {
    const result = parseMediaInfo({
      audio: [
        { codec: 'truehd', ch: 8, br: 4_500_000, sample_rate: 48_000 },
        { codec: 'aac', ch: 2, br: 0 },
      ],
    });
    assert.equal(result?.audioTracks?.[0].bitrate, 4_500_000);
    assert.equal(result?.audioTracks?.[0].sampleRate, 48_000);
    assert.equal(result?.audioTracks?.[1].bitrate, undefined);
    assert.equal(result?.audioTracks?.[1].sampleRate, undefined);
  });

  it('keeps encoded video dimensions from a probe', () => {
    const result = parseMediaInfo({ video: { w: 1920, h: 800 } });
    assert.equal(result?.videoWidth, 1920);
    assert.equal(result?.videoHeight, 800);
  });

  it('leaves encoded video dimensions unset without a video track', () => {
    const result = parseMediaInfo({ audio: [] });
    assert.equal(result?.videoWidth, undefined);
    assert.equal(result?.videoHeight, undefined);
  });
});

describe('normaliseParsedMediaInfo', () => {
  it('keeps an explicitly empty field as confirmed, not dropped', () => {
    const result = normaliseParsedMediaInfo({
      mediaInfoQuality: 'indexer',
      languages: [],
    });
    assert.deepEqual(result?.languages, []);
    assert.equal(result?.mediaInfoQuality, 'indexer');
  });

  it('drops a field the caller never set at all', () => {
    const result = normaliseParsedMediaInfo({ encode: 'HEVC' });
    assert.equal(result?.languages, undefined);
  });

  it('keeps an explicitly empty track list as confirmed, not dropped', () => {
    const result = normaliseParsedMediaInfo({ audioTracks: [] });
    assert.deepEqual(result?.audioTracks, []);
  });

  it('returns undefined when nothing at all was given', () => {
    assert.equal(normaliseParsedMediaInfo({}), undefined);
  });

  it('normalises only positive integer encoded dimensions', () => {
    assert.deepEqual(
      normaliseParsedMediaInfo({ videoWidth: 1920.5, videoHeight: 800 }),
      { videoHeight: 800 }
    );
  });

  it('never pairs a width from one source with a height from another', () => {
    assert.deepEqual(
      mergeParsedMediaInfos(
        { videoWidth: 1280, videoHeight: 720 },
        { videoWidth: 1920 }
      ),
      { videoWidth: 1280, videoHeight: 720 }
    );
  });

  it('keeps the preferred source encoded dimensions when merging', () => {
    assert.deepEqual(
      mergeParsedMediaInfos(
        { videoWidth: 1280, videoHeight: 720 },
        { videoWidth: 1920, videoHeight: 800 }
      ),
      { videoWidth: 1920, videoHeight: 800 }
    );
  });
});
