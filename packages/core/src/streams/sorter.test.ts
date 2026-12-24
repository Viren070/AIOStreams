import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; the stream modules and utils import each other.
import '../index.js';
import StreamSorter from './sorter.js';
import type { StreamContext } from './context.js';
import type { ParsedStream, UserData } from '../db/schemas.js';

const stream = (
  id: string,
  size: number | undefined,
  extra: Record<string, unknown> = {}
) =>
  ({
    id,
    size,
    addon: { preset: { id: 'p' } },
    ...extra,
  }) as unknown as ParsedStream;

async function sortIds(userData: object, streams: ParsedStream[]) {
  const sorted = await new StreamSorter(userData as UserData).sort(streams, {
    type: 'movie',
  } as unknown as StreamContext);
  return sorted.map((s) => s.id);
}

const resolution = (value: string) => ({ parsedFile: { resolution: value } });
const cached = (value: boolean) => ({
  service: { id: 'realdebrid', cached: value },
});

describe('StreamSorter', () => {
  it('breaks ties in order, treating a missing size as 0', async () => {
    const streams = [
      stream('zero', 0, resolution('720p')),
      stream('none', undefined, resolution('2160p')),
      stream('five', 5, resolution('720p')),
      stream('five2', 5, resolution('720p')),
      stream('five4k', 5, resolution('2160p')),
    ];
    const userData = {
      preferredResolutions: ['2160p', '720p'],
      sortCriteria: {
        global: [
          { key: 'size', direction: 'desc' },
          { key: 'resolution', direction: 'desc' },
        ],
      },
    };
    assert.deepEqual(await sortIds(userData, streams), [
      'five4k',
      'five',
      'five2',
      'none',
      'zero',
    ]);
  });

  it('sorts cached and uncached streams by their own criteria, below pins', async () => {
    const pinned = (id: string, size: number, pinPosition: string) =>
      stream(id, size, { addon: { preset: { id: 'p' }, pinPosition } });
    const streams = [
      stream('u1', 1, cached(false)),
      pinned('bottom', 9, 'bottom'),
      stream('c1', 1, cached(true)),
      stream('u3', 3, cached(false)),
      pinned('top', 0, 'top'),
      stream('c3', 3, cached(true)),
      stream('n2', 2),
    ];
    const sortCriteria = (direction: string) => ({
      global: [{ key: 'cached', direction }],
      cached: [{ key: 'size', direction: 'desc' }],
      uncached: [{ key: 'size', direction: 'asc' }],
    });
    // a stream without a service counts as cached
    assert.deepEqual(
      await sortIds({ sortCriteria: sortCriteria('desc') }, streams),
      ['top', 'c3', 'n2', 'c1', 'u1', 'u3', 'bottom']
    );
    assert.deepEqual(
      await sortIds({ sortCriteria: sortCriteria('asc') }, streams),
      ['top', 'u1', 'u3', 'c3', 'n2', 'c1', 'bottom']
    );
  });
});
