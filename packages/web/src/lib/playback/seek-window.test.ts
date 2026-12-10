/* eslint-disable lingui/no-unlocalized-strings */
import { describe, expect, it } from 'vitest';
import { clampSeek, seekWindow } from './seek-window';
import { createPlayhead } from './playhead';

describe('seek windows', () => {
  const ranges = [
    { startMs: 10_000, endMs: 20_000 },
    { startMs: 30_000, endMs: 40_000 },
  ];

  it('uses the rolling window rather than an unavailable file duration', () => {
    expect(seekWindow(0, ranges)).toEqual({ startMs: 10_000, endMs: 40_000 });
    expect(seekWindow(120_000, null)).toEqual({ startMs: 0, endMs: 120_000 });
    expect(seekWindow(0, [])).toBeNull();
    expect(seekWindow(Infinity, null)).toBeNull();
  });

  it('limits requests to available ranges, including gaps and an empty window', () => {
    expect(clampSeek(5_000, ranges)).toBe(10_000);
    expect(clampSeek(15_000, ranges)).toBe(15_000);
    expect(clampSeek(28_000, ranges)).toBe(30_000);
    expect(clampSeek(50_000, ranges)).toBe(40_000);
    expect(clampSeek(10_000, [])).toBeNull();
    expect(clampSeek(10_000, null)).toBe(10_000);
    expect(clampSeek(Infinity, ranges)).toBeNull();
  });

  it('updates and clears the available range without redundant notifications', () => {
    const playhead = createPlayhead(0);
    let changes = 0;
    playhead.subscribe(() => changes++);
    playhead.set({ seekable: ranges });
    playhead.set({ seekable: [...ranges] });
    expect(changes).toBe(1);
    expect(playhead.seekable).toEqual(ranges);
    playhead.set({ seekable: [{ startMs: 20_000, endMs: 50_000 }] });
    expect(seekWindow(0, playhead.seekable)).toEqual({
      startMs: 20_000,
      endMs: 50_000,
    });
    playhead.set({ seekable: null });
    expect(playhead.seekable).toBeNull();
    expect(changes).toBe(3);
  });
});
