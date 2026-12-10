/* eslint-disable lingui/no-unlocalized-strings */
import { describe, expect, it } from 'vitest';
import { mediaDurationMs } from './media-duration';

describe('mediaDurationMs', () => {
  it('treats live and unavailable durations as unknown', () => {
    expect(mediaDurationMs(Infinity)).toBe(0);
    expect(mediaDurationMs(NaN)).toBe(0);
    expect(mediaDurationMs(-1)).toBe(0);
  });

  it('retains a finite media duration in milliseconds', () => {
    expect(mediaDurationMs(120.5)).toBe(120_500);
  });
});
