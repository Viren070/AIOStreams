import { describe, expect, it } from 'vitest';
import { rangeBounds, verifiedRange } from './plex-range.js';

describe('virtual Plex file ranges', () => {
  it('handles full reads, seeks, suffixes and EOF', () => {
    expect(rangeBounds(undefined, 100)).toEqual({ start: 0, end: 100 });
    expect(rangeBounds({ start: 50, endExclusive: 110 }, 100)).toEqual({
      start: 50,
      end: 100,
    });
    expect(rangeBounds({ suffixLength: 20 }, 100)).toEqual({
      start: 80,
      end: 100,
    });
    expect(() => rangeBounds({ start: 100 }, 100)).toThrow();
  });

  it('accepts a matching partial response and rejects ignored ranges or changed sizes', () => {
    const partial = new Response('x', {
      status: 206,
      headers: { 'Content-Range': 'bytes 0-0/500', 'Content-Length': '1' },
    });
    expect(verifiedRange(partial, 0, 1)).toBe(500);
    expect(() => verifiedRange(partial, 0, 1, 501)).toThrow();
    expect(() => verifiedRange(partial, 1, 2, 500)).toThrow();
    expect(() => verifiedRange(new Response('x'), 0, 1)).toThrow();
  });
});
