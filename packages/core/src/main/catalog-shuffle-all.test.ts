import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; config and the services import each other.
import '../index.js';
import { walkAllPages, shuffleAllSeed } from './catalog.js';
import type { MetaPreview } from '../db/schemas.js';

const meta = (id: string, type = 'movie'): MetaPreview =>
  ({ id, type, name: id }) as MetaPreview;

/** A well-behaved paginated upstream: `pageSize` items per `skip`. */
const paginated = (pageSize: number, total: number) => {
  const all = Array.from({ length: total }, (_, i) => meta(`tt${i}`));
  return async (skip: number) => all.slice(skip, skip + pageSize);
};

describe('walkAllPages', () => {
  it('walks every page of a well-behaved upstream', async () => {
    const result = await walkAllPages(paginated(10, 30), Infinity);
    assert.equal(result.items.length, 30);
    assert.equal(result.pageSize, 10);
    assert.equal(result.truncated, false);
    assert.equal(result.error, undefined);
    assert.deepEqual(
      result.items.map((i) => i.id),
      Array.from({ length: 30 }, (_, i) => `tt${i}`)
    );
  });

  it('stops on a short last page', async () => {
    const result = await walkAllPages(paginated(10, 25), Infinity);
    assert.equal(result.items.length, 25);
    assert.equal(result.truncated, false);
  });

  it('dedupes and stops when skip stops advancing', async () => {
    // An addon that ignores `skip` and always answers with its first page.
    const firstPage = Array.from({ length: 10 }, (_, i) => meta(`tt${i}`));
    const result = await walkAllPages(async () => firstPage, Infinity);
    assert.equal(result.items.length, 10);
    assert.equal(result.truncated, false);
  });

  it('returns an error when the first page fails', async () => {
    const result = await walkAllPages(async () => {
      throw new Error('upstream down');
    }, Infinity);
    assert.deepEqual(result.items, []);
    assert.equal(result.pageSize, 0);
    assert.match(result.error?.description ?? '', /upstream down/);
  });

  it('keeps what was collected when a later page fails', async () => {
    const fetchPage = async (skip: number) => {
      if (skip > 0) throw new Error('page 2 down');
      return Array.from({ length: 10 }, (_, i) => meta(`tt${i}`));
    };
    const result = await walkAllPages(fetchPage, Infinity);
    assert.equal(result.items.length, 10);
    assert.equal(result.truncated, true);
    assert.equal(result.failed, true);
    assert.equal(result.error, undefined);
  });

  it('stops at the cap and reports truncation', async () => {
    // The cap bounds what is retained: the walk stops after the page
    // that crosses it and trims the aggregate to the cap.
    const result = await walkAllPages(paginated(10, 100), 15);
    assert.equal(result.items.length, 15);
    assert.equal(result.truncated, true);
  });

  it('trims a first page larger than the cap', async () => {
    const result = await walkAllPages(paginated(10, 100), 5);
    assert.equal(result.items.length, 5);
    assert.equal(result.truncated, true);
  });

  it('handles an empty catalog', async () => {
    const result = await walkAllPages(async () => [], Infinity);
    assert.deepEqual(result.items, []);
    assert.equal(result.pageSize, 0);
    assert.equal(result.truncated, false);
  });
});

describe('shuffleAll seed', () => {
  it('is deterministic for the same inputs', () => {
    const a = shuffleAllSeed(
      'movie',
      'addon.test',
      'genre=Action',
      'user1',
      24
    );
    const b = shuffleAllSeed(
      'movie',
      'addon.test',
      'genre=Action',
      'user1',
      24
    );
    assert.equal(a, b);
  });

  it('changes with the persist duration', () => {
    const short = shuffleAllSeed('movie', 'addon.test', '', 'user1', 1);
    const long = shuffleAllSeed('movie', 'addon.test', '', 'user1', 24);
    assert.notEqual(short, long);
  });

  it('floors a zero or unset persist duration at one hour', () => {
    const oneHour = shuffleAllSeed('movie', 'addon.test', '', 'user1', 1);
    assert.equal(
      shuffleAllSeed('movie', 'addon.test', '', 'user1', 0),
      oneHour
    );
    assert.equal(
      shuffleAllSeed('movie', 'addon.test', '', 'user1', undefined),
      oneHour
    );
  });
});
