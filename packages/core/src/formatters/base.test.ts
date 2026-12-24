import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CustomFormatter } from './custom.js';
import type { ParsedStream } from '../db/schemas.js';

const formatter = new CustomFormatter(
  '{stream.videoWidth}|{stream.videoHeight}|{stream.aspectRatio}',
  '',
  { userData: { formatter: { id: 'custom' } } as any }
);

describe('BaseFormatter video dimensions', () => {
  it('formats a cropped 1920x800 frame as 2.4', async () => {
    const result = await formatter.format({
      id: 'stream',
      type: 'http',
      parsedFile: { videoWidth: 1920, videoHeight: 800 },
    } as ParsedStream);
    assert.equal(result.name, '1920|800|2.4');
  });

  it('formats a 3840x2160 frame as 1.78', async () => {
    const result = await formatter.format({
      id: 'stream',
      type: 'http',
      parsedFile: { videoWidth: 3840, videoHeight: 2160 },
    } as ParsedStream);
    assert.equal(result.name, '3840|2160|1.78');
  });

  it('uses null values when the video track is missing', async () => {
    const result = await formatter.format({
      id: 'stream',
      type: 'http',
    } as ParsedStream);
    assert.equal(result.name, '||');
  });
});
