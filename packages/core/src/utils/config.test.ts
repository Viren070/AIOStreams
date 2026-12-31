import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Load the core entry point first; config.ts and the services import each other.
import '../index.js';
import { mergeConfigs, validateOption, type Option } from './config.js';
import type { UserData } from '../db/schemas.js';
import { encryptString } from './crypto.js';

const encrypted = (value: string) => encryptString(value).data!;
const url = 'http://altmount:8080';

const option = (type: 'string' | 'password' | 'url', extra = {}): Option =>
  ({ id: 'url', name: 'URL', type, required: true, ...extra }) as Option;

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

  it('leaves plain values alone', () => {
    assert.equal(validateOption(option('string'), url), url);
  });
});

describe('mergeConfigs', () => {
  for (const [filters, expected] of [
    ['inherit', 'exclude'],
    ['override', 'off'],
  ] as const) {
    it(`takes the device capabilities mode with filters set to ${filters}`, () => {
      const parent = { deviceCapabilities: 'exclude' } as UserData;
      const child = {
        deviceCapabilities: 'off',
        parentConfig: { mergeStrategies: { filters } },
      } as UserData;
      assert.equal(mergeConfigs(parent, child).deviceCapabilities, expected);
    });
  }
});
