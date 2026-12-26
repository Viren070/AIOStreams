import { describe, expect, it, vi } from 'vitest';
import { rangeBounds, verifiedRange } from './plex-range.js';
import { clearPlexTree, createPlexTree, hasPlexTree } from './plex-virtual.js';

vi.mock('@aiostreams/core', () => ({
  registerShareProvider: () => {},
  SHARE_EPOCH: new Date(0),
}));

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

describe('virtual Plex tree publication', () => {
  it('does not let a build started before a clear publish its tree', () => {
    const stale = createPlexTree('owner');
    clearPlexTree('owner');
    expect(stale.publish(false)).toBe(false);
    expect(createPlexTree('owner').publish(false)).toBe(true);
    expect(createPlexTree('owner').publish(true)).toBe(false);
  });

  it('reports a tree only once a build is published, and not after a clear', () => {
    clearPlexTree('mount');
    expect(hasPlexTree('mount')).toBe(false);
    expect(createPlexTree('mount').publish(true)).toBe(false);
    expect(hasPlexTree('mount')).toBe(false);
    expect(createPlexTree('mount').publish(false)).toBe(true);
    expect(hasPlexTree('mount')).toBe(true);
    clearPlexTree('mount');
    expect(hasPlexTree('mount')).toBe(false);
  });
});
