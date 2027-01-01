import {
  describe,
  it,
  mock,
  before,
  after,
  beforeEach,
  afterEach,
} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getGlobalDispatcher,
  MockAgent,
  setGlobalDispatcher,
  type Dispatcher,
} from 'undici';
import '../../index.js';
import { ProwlarrAddon } from './addon.js';
import ProwlarrApi from './api.js';
import { ProwlarrPreset } from '../../presets/prowlarr.js';
import { Cache } from '../../utils/cache.js';
import { validateConfig } from '../../utils/config.js';
import { config as appConfig, settingsStore } from '../../config/index.js';
import { initDb, closeDb } from '../../db/db.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import type { UserData } from '../../db/schemas.js';

type MutableHttpConfig = {
  -readonly [K in keyof typeof appConfig.http]: (typeof appConfig.http)[K];
};

function makeIndexer(
  id: number,
  name: string,
  overrides: Partial<{
    enable: boolean;
    protocol: 'torrent' | 'usenet';
    tags: number[];
  }> = {}
) {
  return {
    id,
    name,
    sortName: name.toLowerCase(),
    definitionName: name.toLowerCase(),
    enable: overrides.enable ?? true,
    protocol: overrides.protocol ?? 'torrent',
    tags: overrides.tags ?? [],
  };
}

describe('ProwlarrAddon preconfigured indexers', () => {
  let previousDispatcher: Dispatcher;
  let agent: MockAgent;
  let tmpDbDir: string;
  let savedAddonProxy: string[];

  before(async () => {
    tmpDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiostreams-prowlarr-'));
    await initDb(`sqlite://${path.join(tmpDbDir, 'test.sqlite')}`);
  });

  after(async () => {
    await closeDb();
    fs.rmSync(tmpDbDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();

    savedAddonProxy = [...appConfig.http.addonProxy];
    (appConfig.http as MutableHttpConfig).addonProxy = [];

    previousDispatcher = getGlobalDispatcher();
    agent = new MockAgent();
    agent.disableNetConnect();
    setGlobalDispatcher(agent);

    appConfig.builtins.prowlarr.url = null;
    appConfig.builtins.prowlarr.apiKey = null;
    appConfig.builtins.prowlarr.indexers = [];
    await ProwlarrAddon.refreshPreconfiguredIndexers();
    await Cache.getInstance('prowlarr-api:indexers:v2').clear();
    await Cache.getInstance('prowlarr-api:tags:v2').clear();
  });

  afterEach(async () => {
    setGlobalDispatcher(previousDispatcher);
    await agent.close();
    (appConfig.http as MutableHttpConfig).addonProxy = savedAddonProxy;
    appConfig.builtins.prowlarr.url = null;
    appConfig.builtins.prowlarr.apiKey = null;
    appConfig.builtins.prowlarr.indexers = [];
    await ProwlarrAddon.refreshPreconfiguredIndexers();
    mock.restoreAll();
  });

  it('refreshes preconfigured indexers when Prowlarr starts empty and indexers are added later', async (t) => {
    mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 1, 0, 0, 0) });
    t.after(() => mock.timers.reset());

    appConfig.builtins.prowlarr.url = 'http://prowlarr-1.test:9696';
    appConfig.builtins.prowlarr.apiKey = 'secret-key';

    let currentIndexers: ReturnType<typeof makeIndexer>[] = [];
    const pool = agent.get('http://prowlarr-1.test:9696');
    pool
      .intercept({ path: '/api/v1/indexer', method: 'GET' })
      .reply(() => ({
        statusCode: 200,
        data: JSON.stringify(currentIndexers),
        responseOptions: { headers: { 'content-type': 'application/json' } },
      }))
      .persist();
    pool
      .intercept({ path: '/api/v1/tag', method: 'GET' })
      .reply(200, '[]', {
        headers: { 'content-type': 'application/json' },
      })
      .persist();

    await ProwlarrAddon.fetchpreconfiguredIndexers();
    assert.deepEqual(ProwlarrAddon.preconfiguredIndexers, []);

    mock.timers.tick(7_000);
    currentIndexers = [
      makeIndexer(1, 'IndexerOne'),
      makeIndexer(2, 'DisabledOne', { enable: false }),
    ];

    const addon = new ProwlarrAddon({
      url: 'http://prowlarr-1.test:9696/',
      apiKey: 'secret-key',
      indexers: [],
      tags: [],
      services: [],
    });

    const chosen = await (
      addon as unknown as {
        getIndexersByProtocol: (
          p: 'torrent' | 'usenet'
        ) => Promise<ReturnType<typeof makeIndexer>[]>;
      }
    ).getIndexersByProtocol('torrent');

    assert.deepEqual(
      chosen.map((i) => i.name),
      ['IndexerOne']
    );
    assert.deepEqual(
      ProwlarrAddon.preconfiguredIndexers?.map((i) => i.name),
      ['IndexerOne']
    );
  });

  it('enforces BUILTIN_PROWLARR_INDEXERS allowlist after startup failure and re-filters live allowlist edits', async (t) => {
    mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 1, 1, 0, 0) });
    t.after(() => mock.timers.reset());

    appConfig.builtins.prowlarr.url = 'http://prowlarr-2.test:9696';
    appConfig.builtins.prowlarr.apiKey = 'secret-key';
    appConfig.builtins.prowlarr.indexers = ['AllowedOnly'];

    const pool = agent.get('http://prowlarr-2.test:9696');
    pool
      .intercept({ path: '/api/v1/indexer', method: 'GET' })
      .reply(503, 'Service Unavailable');

    await assert.rejects(ProwlarrAddon.fetchpreconfiguredIndexers());
    assert.equal(ProwlarrAddon.preconfiguredIndexers, undefined);

    mock.timers.tick(7_000);
    pool
      .intercept({ path: '/api/v1/indexer', method: 'GET' })
      .reply(
        200,
        JSON.stringify([
          makeIndexer(1, 'AllowedOnly'),
          makeIndexer(2, 'SecondAllowed'),
        ]),
        { headers: { 'content-type': 'application/json' } }
      );
    pool.intercept({ path: '/api/v1/tag', method: 'GET' }).reply(200, '[]', {
      headers: { 'content-type': 'application/json' },
    });

    const addon = new ProwlarrAddon({
      url: 'http://prowlarr-2.test:9696',
      apiKey: 'secret-key',
      indexers: [],
      tags: [],
      services: [],
    });

    const chosen = await (
      addon as unknown as {
        getIndexersByProtocol: (
          p: 'torrent' | 'usenet'
        ) => Promise<ReturnType<typeof makeIndexer>[]>;
      }
    ).getIndexersByProtocol('torrent');

    assert.deepEqual(
      chosen.map((i) => i.name),
      ['AllowedOnly']
    );

    // Live edit of BUILTIN_PROWLARR_INDEXERS re-filters synchronously on schedule.
    appConfig.builtins.prowlarr.indexers = ['SecondAllowed'];
    ProwlarrAddon.schedulePreconfiguredIndexersRefresh();
    assert.deepEqual(
      ProwlarrAddon.preconfiguredIndexers?.map((i) => i.name),
      ['SecondAllowed']
    );
  });

  it('partitions indexer cache by API key fingerprint and honors error backoff / empty throttle', async (t) => {
    mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 1, 2, 0, 0) });
    t.after(() => mock.timers.reset());

    appConfig.builtins.prowlarr.url = 'http://prowlarr-3.test:9696';
    appConfig.builtins.prowlarr.apiKey = 'key-a';

    let hitsKeyA = 0;
    let hitsKeyB = 0;
    const pool = agent.get('http://prowlarr-3.test:9696');
    pool
      .intercept({
        path: '/api/v1/indexer',
        method: 'GET',
        headers: { 'X-Api-Key': 'key-a' },
      })
      .reply(() => {
        hitsKeyA++;
        return {
          statusCode: 200,
          data: JSON.stringify([makeIndexer(1, 'FromKeyA')]),
          responseOptions: { headers: { 'content-type': 'application/json' } },
        };
      });
    pool
      .intercept({
        path: '/api/v1/indexer',
        method: 'GET',
        headers: { 'X-Api-Key': 'key-b' },
      })
      .reply(() => {
        hitsKeyB++;
        return {
          statusCode: 500,
          data: 'Unauthorized',
        };
      })
      .persist();

    await ProwlarrAddon.fetchpreconfiguredIndexers();
    assert.equal(hitsKeyA, 1);
    assert.deepEqual(
      ProwlarrAddon.preconfiguredIndexers?.map((i) => i.name),
      ['FromKeyA']
    );

    // Rotating API key on the same URL must NOT reuse key-a's 14-day cache entry.
    appConfig.builtins.prowlarr.apiKey = 'key-b';
    await ProwlarrAddon.refreshPreconfiguredIndexers();
    assert.equal(hitsKeyB, 1);
    assert.equal(ProwlarrAddon.preconfiguredIndexers, undefined);

    // Within 30s error backoff, refreshPreconfiguredIndexers skips network calls.
    mock.timers.tick(10_000);
    await ProwlarrAddon.refreshPreconfiguredIndexers();
    assert.equal(hitsKeyB, 1);

    // After 30s error backoff expires, it retries.
    mock.timers.tick(25_000);
    await ProwlarrAddon.refreshPreconfiguredIndexers();
    assert.equal(hitsKeyB, 2);

    appConfig.builtins.prowlarr.url = null;
    ProwlarrAddon.schedulePreconfiguredIndexersRefresh();
    assert.equal(ProwlarrAddon.preconfiguredIndexers, undefined);
  });

  it('normalizes string and array indexers across ProwlarrPreset runtime transitions', async () => {
    appConfig.builtins.prowlarr.url = 'http://prowlarr-4.test:9696';
    appConfig.builtins.prowlarr.apiKey = 'secret-key';

    agent
      .get('http://localhost:3000')
      .intercept({ path: /^\/builtins\/prowlarr\/.+\/manifest\.json$/ })
      .reply(
        200,
        JSON.stringify({
          id: 'com.aiostreams.prowlarr',
          name: 'Prowlarr',
          version: '1.0.0',
          resources: ['stream'],
          types: ['movie', 'series'],
          catalogs: [],
        }),
        { headers: { 'content-type': 'application/json' } }
      )
      .persist();

    // Saved while preconfiguredIndexers was undefined (string option mode).
    ProwlarrAddon.preconfiguredIndexers = undefined;
    const baseUser: UserData = {
      sortCriteria: { global: [] },
      formatter: { id: 'gdrive' },
      services: [
        {
          id: 'realdebrid',
          enabled: true,
          credentials: { apiKey: 'rd-token' },
        },
      ],
      presets: [
        {
          type: 'prowlarr',
          instanceId: 'p1',
          enabled: true,
          options: {
            name: 'Prowlarr',
            timeout: 10000,
            indexers: 'RuTor, NoNaMe Club',
            sources: ['torrent'],
          },
        },
      ],
    };

    // Runtime refresh populates preconfiguredIndexers -> option becomes multi-select.
    ProwlarrAddon.preconfiguredIndexers = [
      makeIndexer(1, 'RuTor'),
      makeIndexer(2, 'NoNaMe Club'),
    ];
    const validated = await validateConfig(structuredClone(baseUser), {
      skipErrors: false,
      decryptValues: false,
    });
    assert.deepEqual(validated.presets?.[0]?.options.indexers, [
      'RuTor',
      'NoNaMe Club',
    ]);

    const addons = await ProwlarrPreset.generateAddons(validated, {
      ...validated.presets![0].options,
    });
    assert.equal(addons.length, 1);

    // Reverse transition: preconfiguredIndexers cleared -> option becomes string again.
    ProwlarrAddon.preconfiguredIndexers = undefined;
    validated.presets![0].options.prowlarrUrl = 'http://custom-prowlarr:9696';
    validated.presets![0].options.prowlarrApiKey = 'custom-key';
    const revalidated = await validateConfig(structuredClone(validated), {
      skipErrors: false,
      decryptValues: false,
    });
    assert.equal(
      revalidated.presets?.[0]?.options.indexers,
      'RuTor,NoNaMe Club'
    );
  });

  it('starts a new refresh when preconfigured source changes mid-flight and returns undefined on stale fetch', async () => {
    appConfig.builtins.prowlarr.url = 'http://prowlarr-a.test:9696';
    appConfig.builtins.prowlarr.apiKey = 'key-a';

    let releaseA!: () => void;
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    let aCalls = 0;
    let bothAStarted!: () => void;
    const aStarted = new Promise<void>((resolve) => {
      bothAStarted = resolve;
    });

    mock.method(
      ProwlarrApi.prototype,
      'indexers',
      async function (this: { baseUrl?: string }) {
        if (String(this.baseUrl ?? '').includes('prowlarr-a.test')) {
          aCalls++;
          if (aCalls === 2) bothAStarted();
          await gateA;
          return [makeIndexer(1, 'IndexerA')];
        }
        return [makeIndexer(2, 'IndexerB')];
      }
    );

    const refreshA = ProwlarrAddon.refreshPreconfiguredIndexers();
    const staleFetchPromise = ProwlarrAddon.fetchpreconfiguredIndexers();
    await aStarted;

    appConfig.builtins.prowlarr.url = 'http://prowlarr-b.test:9696';
    appConfig.builtins.prowlarr.apiKey = 'key-b';

    const refreshB = ProwlarrAddon.refreshPreconfiguredIndexers();
    await refreshB;
    assert.deepEqual(
      ProwlarrAddon.preconfiguredIndexers?.map((i) => i.name),
      ['IndexerB']
    );

    releaseA();
    const staleResult = await staleFetchPromise;
    await refreshA;

    assert.equal(staleResult, undefined);
    assert.deepEqual(
      ProwlarrAddon.preconfiguredIndexers?.map((i) => i.name),
      ['IndexerB']
    );
  });
});
