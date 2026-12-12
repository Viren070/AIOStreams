import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
// The barrel first, as the server loads it.
import '../index.js';
import { mergeConfigs } from './config.js';
import type { UserData } from '../db/schemas.js';

const config = (extra: Partial<UserData>) =>
  ({ presets: [], formatter: { id: 'gdrive' }, ...extra }) as UserData;

describe('mergeConfigs', () => {
  test("never hands a child its parent's IntroDB key", () => {
    const parent = config({ introdbApiKey: 'idb_parent', pmdbApiKey: 'pm' });
    const merged = mergeConfigs(parent, config({}));
    assert.equal(merged.introdbApiKey, undefined);
    // Other metadata keys still inherit by default.
    assert.equal(merged.pmdbApiKey, 'pm');
  });

  test('keeps the child its own IntroDB key, even set to inherit', () => {
    const parent = config({ introdbApiKey: 'idb_parent' });
    const child = config({
      introdbApiKey: 'idb_child',
      parentConfig: {
        mergeStrategies: { fieldOverrides: { introdbApiKey: 'inherit' } },
      },
    } as Partial<UserData>);
    assert.equal(mergeConfigs(parent, child).introdbApiKey, 'idb_child');
  });
});
