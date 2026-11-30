import { before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the dependency graph.
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { CauldronPreset } from './cauldron.js';
import type { UserData } from '../db/index.js';

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
});

function userData(services: { id: string; apiKey: string }[]): UserData {
  return {
    services: services.map(({ id, apiKey }) => ({
      id,
      enabled: true,
      credentials: { apiKey },
    })),
  } as unknown as UserData;
}

function decodeConfig(manifestUrl: string) {
  const segment = new URL(manifestUrl).pathname.split('/').at(-2)!;
  return JSON.parse(Buffer.from(segment, 'base64url').toString());
}

const url = 'https://cauldron.example.com/';

describe('CauldronPreset', () => {
  it('puts every usable service in one inline config', async () => {
    const addons = await CauldronPreset.generateAddons(
      userData([
        { id: 'torbox', apiKey: 'tb-key' },
        { id: 'realdebrid', apiKey: 'rd-key' },
      ]),
      { name: 'Cauldron', url }
    );

    assert.equal(addons.length, 1);
    assert.match(
      addons[0].manifestUrl,
      /^https:\/\/cauldron\.example\.com\/[A-Za-z0-9_-]+\/manifest\.json$/
    );
    assert.equal(addons[0].identifier, 'multi');
    assert.deepEqual(decodeConfig(addons[0].manifestUrl), {
      providers: [
        { provider: 'torbox', api_key: 'tb-key' },
        { provider: 'realdebrid', api_key: 'rd-key' },
      ],
      stream_mode: 'best',
    });
  });

  it('makes one addon per service, plus P2P, when asked', async () => {
    const addons = await CauldronPreset.generateAddons(
      userData([
        { id: 'torbox', apiKey: 'tb-key' },
        { id: 'premiumize', apiKey: 'pm-key' },
      ]),
      { url, useMultipleInstances: true, includeP2P: true, streamMode: 'all' }
    );

    assert.deepEqual(
      addons.map((addon) => addon.identifier),
      ['TB', 'PM', 'p2p']
    );
    assert.deepEqual(
      addons.map((addon) => decodeConfig(addon.manifestUrl)),
      [
        {
          providers: [{ provider: 'torbox', api_key: 'tb-key' }],
          stream_mode: 'all',
        },
        {
          providers: [{ provider: 'premiumize', api_key: 'pm-key' }],
          stream_mode: 'all',
        },
        { providers: [], stream_mode: 'all' },
      ]
    );
  });

  it('falls back to P2P without a supported service', async () => {
    const addons = await CauldronPreset.generateAddons(
      userData([{ id: 'easydebrid', apiKey: 'ed-key' }]),
      { url }
    );

    assert.equal(addons.length, 1);
    assert.equal(addons[0].identifier, 'p2p');
    assert.deepEqual(decodeConfig(addons[0].manifestUrl).providers, []);
  });

  it('uses a full manifest URL as-is', async () => {
    const manifestUrl = 'https://cauldron.example.com/0123abcd/manifest.json';
    const addons = await CauldronPreset.generateAddons(
      userData([{ id: 'torbox', apiKey: 'tb-key' }]),
      { url: manifestUrl }
    );

    assert.equal(addons.length, 1);
    assert.equal(addons[0].manifestUrl, manifestUrl);
    assert.equal(addons[0].identifier, undefined);
  });

  it('uses the default instance without a URL', async () => {
    const addons = await CauldronPreset.generateAddons(userData([]), {});

    assert.equal(addons.length, 1);
    assert.match(
      addons[0].manifestUrl,
      /^https:\/\/cauldron\.forthewizards\.uk\/[A-Za-z0-9_-]+\/manifest\.json$/
    );
  });
});
