import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// The full index first, as the server loads it.
import '../index.js';
import { metaHintFromMeta } from './hint.js';

const hint = (released: unknown, show?: string | null) =>
  metaHintFromMeta({ released: show }, { released } as {
    released?: string | null;
  })?.released;

describe('metaHintFromMeta', () => {
  it('gives the same instant for every ISO form of a date', () => {
    for (const released of [
      '2023-07-24',
      '2023-07-24T00:00:00Z',
      '2023-07-24T00:00:00.000Z',
      '2023-07-24T02:00:00+02:00',
    ]) {
      assert.equal(hint(released), '2023-07-24T00:00:00.000Z');
    }
  });

  it('ignores a missing date or one that is not ISO 8601', () => {
    for (const released of [
      undefined,
      null,
      '',
      '1',
      '2023',
      'not-a-date',
      '2023-02-30',
      'July 24, 2023',
      // no offset, so it would depend on the server's timezone
      '2023-07-24T00:00:00',
    ]) {
      assert.equal(hint(released), undefined, String(released));
    }
    assert.equal(metaHintFromMeta(null, undefined), undefined);
  });

  it("ignores a placeholder from before the show's own date", () => {
    assert.equal(
      hint('2001-01-31T00:00:00.000Z', '2005-03-24T00:00:00.000Z'),
      undefined
    );
  });

  it("keeps a premiere up to a day before the show's date", () => {
    assert.equal(
      hint('2005-03-23T12:00:00.000Z', '2005-03-24T00:00:00.000Z'),
      '2005-03-23T12:00:00.000Z'
    );
  });

  it('keeps the date when the show has none that is usable', () => {
    for (const show of [undefined, null, 'unknown']) {
      assert.equal(hint('2023-07-24', show), '2023-07-24T00:00:00.000Z');
    }
  });

  it('keeps a future date', () => {
    const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    assert.equal(hint(future.toISOString()), future.toISOString());
  });
});
