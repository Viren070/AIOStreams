import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; config.ts and the services import each other.
import '../index.js';
import { validateOption, type Option } from './config.js';
import { encryptString } from './crypto.js';

const encrypted = (value: string) => encryptString(value).data!;
const url = 'http://altmount:8080';

const option = (
  type: 'string' | 'password' | 'url' | 'select-with-custom',
  extra = {}
): Option => ({ id: 'url', name: 'URL', type, required: true, ...extra }) as Option;

describe('validateOption', () => {
  for (const type of ['string', 'password', 'url'] as const) {
    it(`never decrypts a ${type} value`, () => {
      const value = encrypted(url);
      assert.equal(validateOption(option(type), value), value);
    });

    it(`puts a forced value in place of a ${type} one`, () => {
      const forced = encrypted(url);
      assert.equal(
        validateOption(option(type, { forced }), 'http://other'),
        forced
      );
    });
  }

  it('trims a url value, but not a password', () => {
    const pasted = ` ${url}\n`;
    assert.equal(validateOption(option('url'), pasted), url);
    assert.equal(validateOption(option('password'), pasted), pasted);
  });

  it('trims a select-with-custom url override, but not unrelated options', () => {
    const pasted = ` ${url}\n`;
    assert.equal(validateOption(option('select-with-custom'), pasted), url);
    assert.equal(
      validateOption(option('select-with-custom', { id: 'other' }), pasted),
      pasted
    );
  });

  it('leaves plain values alone', () => {
    assert.equal(validateOption(option('string'), url), url);
  });
});
