import { describe, it, before, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the presets' dependency graph.
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { NewznabPreset } from './newznab.js';
import { NZBHydraPreset } from './nzbhydra.js';

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
});

describe('Usenet presets', () => {
  for (const preset of [NewznabPreset, NZBHydraPreset]) {
    it(`${preset.name} lists Premiumize as a service`, () => {
      assert.ok(preset.METADATA.SUPPORTED_SERVICES.includes('premiumize'));
    });
  }
});
