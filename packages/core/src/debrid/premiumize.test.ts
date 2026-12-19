import { describe, it, before, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  FormData,
  getGlobalDispatcher,
  MockAgent,
  setGlobalDispatcher,
} from 'undici';
// Load the core entry point first; the debrid services import each other.
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import {
  appConfig,
  Cache,
  DistributedLock,
  downloadManager,
  getSimpleTextHash,
  Permission,
  toUrlSafeBase64,
} from '../utils/index.js';
import {
  DebridError,
  DebridFailureCache,
  UsenetDebridService,
} from './base.js';
import { processNZBs } from '../builtins/utils/debrid.js';
import { getDebridService } from './index.js';
import { PremiumizeService } from './premiumize.js';
import { StremThruService } from './stremthru.js';
import { hashNzbUrl } from './utils.js';
import { createHmac } from 'node:crypto';
import {
  supportedCapabilities,
  usesCapability,
} from '../utils/service-capabilities.js';

const API_KEY = 'pm-test-key';
const ACCOUNTS: Record<string, string> = {
  [API_KEY]: '1001',
  'pm-rotated-key': '1001',
  'pm-other-key': '2002',
};
const ACCOUNT_KEY = getSimpleTextHash('account:1001');
const origin = 'https://www.premiumize.me';

let agent: MockAgent;
let previous: ReturnType<typeof getGlobalDispatcher>;

function service() {
  return new PremiumizeService(
    { token: API_KEY },
    { pollInterval: 1, maxWaitTime: 1000 }
  );
}

function playback(nzb: string) {
  return {
    type: 'usenet' as const,
    nzb,
    hash: nzb,
    metadata: { titles: ['Some Movie'], year: 2001 },
  };
}

function onPath(path: string) {
  return (p: string) => p.split('?')[0] === path;
}

function transfers(list: object[]) {
  agent
    .get(origin)
    .intercept({ path: onPath('/api/transfer/list'), method: 'GET' })
    .reply(200, { status: 'success', transfers: list });
}

function created(id: string, onCreate?: (body: FormData) => void) {
  agent
    .get(origin)
    .intercept({ path: '/api/transfer/create', method: 'POST' })
    .reply(200, (opts) => {
      onCreate?.(opts.body as unknown as FormData);
      return { status: 'success', id, name: 'Some.Movie.2001.1080p' };
    });
}

const grabbed: string[] = [];
const grabOptions: { secureCredentials?: boolean }[] = [];
const lockTypes = new Map<string, string | undefined>();

function marker(nzb: string) {
  const fingerprint = hashNzbUrl(nzb, false).slice(0, 12);
  const signature = createHmac('sha256', appConfig.bootstrap.secretKey)
    .update(`${ACCOUNT_KEY}:${fingerprint}`)
    .digest('hex')
    .slice(0, 8);
  return `[${fingerprint}-${signature}]`;
}

function stableIndex(id: string) {
  return parseInt(getSimpleTextHash(id).slice(0, 13), 16);
}

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
  mock.method(DebridFailureCache, 'check', async () => {});
  mock.method(DebridFailureCache, 'mark', async () => {});
  const transferCache = Cache.getInstance(
    'pm:transfer:test',
    undefined,
    'memory'
  );
  mock.method(PremiumizeService as any, 'transferCache', () => transferCache);
  (PremiumizeService as any).playbackLinkCache = Cache.getInstance(
    'pm:link:test',
    undefined,
    'memory'
  );
  const nzbMembers = Cache.getInstance('pm:nzb:test', undefined, 'memory');
  mock.method(PremiumizeService as any, 'nzbMembers', () => nzbMembers);
  const failedTransfers = Cache.getInstance(
    'pm:failed:test',
    undefined,
    'memory'
  );
  mock.method(
    PremiumizeService as any,
    'failedTransfers',
    () => failedTransfers
  );
  mock.method(
    downloadManager,
    'grabNzb',
    async (url: string, opts: { secureCredentials?: boolean } = {}) => {
      grabbed.push(url);
      grabOptions.push(opts);
      return Buffer.from('<nzb></nzb>');
    }
  );
  const running = new Map<string, Promise<unknown>>();
  mock.method(
    DistributedLock.getInstance(),
    'withLock',
    async (
      key: string,
      fn: () => Promise<unknown>,
      opts: { type?: string } = {}
    ) => {
      lockTypes.set(key, opts.type);
      const shared = running.get(key);
      if (shared) {
        return { result: await shared, cached: true };
      }
      const work = fn();
      running.set(key, work);
      try {
        return { result: await work, cached: false };
      } finally {
        running.delete(key);
      }
    }
  );
});

beforeEach(() => {
  agent = new MockAgent();
  agent.disableNetConnect();
  agent
    .get(origin)
    .intercept({ path: onPath('/api/account/info'), method: 'GET' })
    .reply(200, (opts) => ({
      status: 'success',
      customer_id:
        ACCOUNTS[
          new URLSearchParams(String(opts.path).split('?')[1]).get('apikey') ??
            ''
        ],
    }))
    .persist();
  previous = getGlobalDispatcher();
  setGlobalDispatcher(agent);
});

afterEach(() => {
  setGlobalDispatcher(previous);
});

describe('getDebridService', () => {
  it('gives Premiumize a usenet-capable service', () => {
    const debrid = getDebridService('premiumize', API_KEY);
    assert.ok(debrid instanceof PremiumizeService);
    assert.deepEqual(debrid.capabilities, { torrents: true, usenet: true });
  });
});

describe('Premiumize torrents', () => {
  it('hands StremThru the same options as a plain StremThru store', () => {
    for (const options of [
      { pollInterval: 0, maxWaitTime: 5000 },
      { pollInterval: 2500, maxWaitTime: 60_000 },
    ]) {
      const config = { token: API_KEY, clientIp: '203.0.113.7' };
      const plain = new StremThruService({
        serviceName: 'premiumize',
        clientIp: config.clientIp,
        stremthru: {
          baseUrl: appConfig.builtins.stremthru.url,
          store: 'premiumize',
          token: config.token,
        },
        capabilities: { torrents: true, usenet: false },
        cacheAndPlayOptions: {
          pollingInterval: options.pollInterval,
          maxWaitTime: options.maxWaitTime,
        },
      });
      assert.deepEqual(
        (new PremiumizeService(config, options) as any).stremthru,
        plain
      );
    }
  });
});

describe('usesCapability', () => {
  it('uses Premiumize for usenet unless the user turns it off', () => {
    assert.ok(supportedCapabilities('premiumize').includes('usenet'));
    assert.equal(usesCapability({ id: 'premiumize' }, 'usenet'), true);
    assert.equal(
      usesCapability(
        { id: 'premiumize', capabilities: { usenet: false } },
        'usenet'
      ),
      false
    );
    assert.equal(usesCapability({ id: 'premiumize' }, 'torrents'), true);
  });
});

describe('PremiumizeService usenet', () => {
  it('reports every NZB as uncached', async () => {
    const usenet: UsenetDebridService = service();
    assert.deepEqual(
      await usenet.checkNzbs([
        { name: 'Some.Movie.2001.1080p', hash: 'abc123' },
      ]),
      []
    );
  });

  it('leaves out only the NZB links that would send an API key over plain http', async () => {
    const links = [
      'http://indexer.test/releases/one.nzb?apikey=k',
      'http://indexer.test/releases/one.nzb',
      'https://indexer.test/releases/one.nzb?apikey=k',
    ];
    const { results } = await processNZBs(
      links.map((nzb) => ({
        type: 'usenet',
        nzb,
        hash: hashNzbUrl(nzb),
        title: 'Some.Movie.2001.1080p',
        size: 1,
      })),
      [{ id: 'premiumize', credential: API_KEY }],
      'tt0000001'
    );
    assert.deepEqual(
      results.map((result) => result.nzb),
      links.slice(1)
    );
  });

  it('starts no resolve when its play is aborted while the account loads', async (t) => {
    const premiumize = service();
    const controller = new AbortController();
    t.mock.method(premiumize as any, 'loadAccount', async () => {
      controller.abort();
      throw new Error('account lookup failed');
    });
    const resolve = t.mock.method(premiumize as any, '_resolve');
    await assert.rejects(
      premiumize.resolve(
        playback('https://indexer.test/getnzb?id=account-abort'),
        'Some.Movie.2001.1080p',
        true,
        false,
        controller.signal
      ),
      (err: DebridError) => err.statusCode === 499
    );
    assert.equal(resolve.mock.callCount(), 0);
  });

  it('creates a transfer, polls it, and plays the largest video in its folder tree', async () => {
    const nzb = 'https://indexer.test/getnzb?id=create';
    let createBody: FormData | undefined;
    transfers([]);
    created('t1', (body) => (createBody = body));
    transfers([{ id: 't1', status: 'running', progress: 0.5 }]);
    transfers([{ id: 't1', status: 'finished', folder_id: 'f1' }]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/folder/list') && p.includes('id=f1'),
      })
      .reply(200, {
        status: 'success',
        content: [
          {
            id: 'i1',
            name: 'Some.Movie.2001.1080p-sample.mkv',
            type: 'file',
            size: 50_000_000,
            link: 'https://cdn.test/sample.mkv',
          },
          { id: 'f2', name: 'Movie', type: 'folder' },
        ],
      });
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/folder/list') && p.includes('id=f2'),
      })
      .reply(200, {
        status: 'success',
        content: [
          {
            id: 'i2',
            name: 'Some.Movie.2001.1080p.mkv',
            type: 'file',
            size: 4_000_000_000,
            link: 'https://cdn.test/movie.mkv',
          },
          {
            id: 'i3',
            name: 'Some.Movie.2001.1080p.nfo',
            type: 'file',
            size: 1_000,
            link: 'https://cdn.test/movie.nfo',
          },
        ],
      });

    const link = await service().resolve(
      playback(nzb),
      'Some.Movie.2001.1080p',
      true
    );
    assert.equal(link, 'https://cdn.test/movie.mkv');
    assert.ok(createBody instanceof FormData);
    assert.equal(createBody.get('apikey'), API_KEY);
    assert.equal(grabbed.at(-1), nzb);
  });

  it('uploads the NZB itself so no credential-bearing URL reaches Premiumize', async () => {
    const nzb =
      'https://user:secret-pass@indexer.test/getnzb?id=upload&apikey=secret-key';
    let createBody: FormData | undefined;
    transfers([]);
    created('t9', (body) => (createBody = body));
    const link = await service().resolve(
      playback(nzb),
      'Some.Movie.2001.1080p',
      false
    );
    assert.equal(link, undefined);
    assert.equal(grabbed.at(-1), nzb);
    assert.equal(grabOptions.at(-1)?.secureCredentials, true);
    assert.ok(createBody instanceof FormData);
    const file = createBody.get('src');
    assert.ok(file instanceof File);
    assert.equal(file.name, `Some.Movie.2001.1080p ${marker(nzb)}.nzb`);
    assert.equal(await file.text(), '<nzb></nzb>');
    for (const [, value] of createBody) {
      const text = typeof value === 'string' ? value : await value.text();
      assert.ok(!text.includes('secret'));
    }
  });

  it('adopts a transfer whose create reply was lost, but not one for another NZB with the same name', async () => {
    const lost = 'https://indexer.test/getnzb?id=lost';
    const other = 'https://indexer.test/getnzb?id=lost-elsewhere';
    const listed = [
      {
        id: 't12',
        name: `Lost.Movie.2002.1080p ${marker(lost)}`,
        status: 'finished',
        file_id: 'i12',
      },
    ];
    const lostMovie = (nzb: string) => ({
      type: 'usenet' as const,
      nzb,
      hash: nzb,
      metadata: { titles: ['Lost Movie'], year: 2002 },
    });
    let creates = 0;
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/create', method: 'POST' })
      .reply(200, () => {
        creates++;
        return { status: 'success', id: 't16' };
      });
    transfers(listed);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i12'),
      })
      .reply(200, {
        id: 'i12',
        name: 'Lost.Movie.2002.1080p.mkv',
        type: 'file',
        size: 4_000_000_000,
        link: 'https://cdn.test/lost.mkv',
      });

    const link = await service().resolve(
      lostMovie(lost),
      'Lost.Movie.2002.1080p',
      true
    );
    assert.equal(link, 'https://cdn.test/lost.mkv');
    assert.equal(creates, 0);

    transfers(listed);
    const pending = await service().resolve(
      lostMovie(other),
      'Lost.Movie.2002.1080p',
      false
    );
    assert.equal(pending, undefined);
    assert.equal(creates, 1);
  });

  it('lists the NZB transfers it created for the library and plays them by ID', async () => {
    const debrid = service();
    transfers([]);
    created('t13');
    await debrid.resolve(
      playback('https://indexer.test/getnzb?id=library'),
      'Some.Movie.2001.1080p',
      false
    );

    transfers([
      { id: 'torrent', name: 'Other.Torrent', status: 'finished' },
      {
        id: 't13',
        name: `Some.Movie.2001.1080p ${marker('https://indexer.test/getnzb?id=library')}`,
        status: 'finished',
        folder_id: 'f13',
      },
      {
        id: 'restored',
        name: `Older.Movie.1999.1080p ${marker('https://indexer.test/getnzb?id=older')}.nzb`,
        status: 'finished',
      },
      {
        id: 'forged',
        name: 'Forged.Movie.1999.1080p [0123456789ab-01234567].nzb',
        status: 'finished',
      },
    ]);
    const listed = await debrid.listNzbs();
    assert.deepEqual(
      listed.map((item) => [item.id, item.name, item.status]),
      [
        ['t13', 'Some.Movie.2001.1080p', 'downloaded'],
        ['restored', 'Older.Movie.1999.1080p', 'downloaded'],
      ]
    );
    assert.ok(Date.now() - Date.parse(listed[0].addedAt!) < 60_000);
    assert.equal(listed[1].addedAt, undefined);

    transfers([
      {
        id: 't13',
        name: 'Some.Movie.2001.1080p',
        status: 'finished',
        folder_id: 'f13',
      },
    ]);
    agent
      .get(origin)
      .intercept({ path: (p) => p.startsWith('/api/folder/list') })
      .reply(200, {
        status: 'success',
        content: [
          {
            id: 'i13',
            name: 'Some.Movie.2001.1080p.nfo',
            type: 'file',
            size: 1_000,
            link: 'https://cdn.test/t13.nfo',
          },
          {
            id: 'i14',
            name: 'Some.Movie.2001.1080p.mkv',
            type: 'file',
            size: 4_000_000_000,
            link: 'https://cdn.test/t13.mkv',
          },
        ],
      });
    const link = await debrid.resolve(
      {
        type: 'usenet',
        nzb: '',
        hash: 'Some.Movie.2001.1080p',
        serviceItemId: 't13',
        fileIndex: stableIndex('i14'),
      },
      'Some.Movie.2001.1080p.mkv',
      false
    );
    assert.equal(link, 'https://cdn.test/t13.mkv');

    transfers([
      {
        id: 't13',
        name: 'Some.Movie.2001.1080p',
        status: 'finished',
        folder_id: 'f13',
      },
    ]);
    agent
      .get(origin)
      .intercept({ path: (p) => p.startsWith('/api/folder/list') })
      .reply(200, {
        status: 'success',
        content: [
          { id: 'd1', name: 'Disc 1', type: 'folder' },
          { id: 'd2', name: 'Disc 2', type: 'folder' },
        ],
      });
    for (const disc of ['d1', 'd2']) {
      agent
        .get(origin)
        .intercept({
          path: (p) =>
            p.startsWith('/api/folder/list') && p.includes(`id=${disc}`),
        })
        .reply(200, {
          status: 'success',
          content: [
            {
              id: `${disc}-movie`,
              name: 'Some.Movie.2001.1080p.mkv',
              type: 'file',
              size: 4_000_000_000,
              link: `https://cdn.test/${disc}.mkv`,
            },
          ],
        });
    }
    assert.equal(
      await debrid.resolve(
        {
          type: 'usenet',
          nzb: '',
          hash: 'Some.Movie.2001.1080p',
          serviceItemId: 't13',
          fileIndex: stableIndex('d2-movie'),
        },
        'Some.Movie.2001.1080p.mkv',
        false
      ),
      'https://cdn.test/d2.mkv'
    );

    const torrentOnly = [
      { id: 'torrent', name: 'Other.Torrent', status: 'finished' },
    ];
    transfers(torrentOnly);
    await assert.rejects(
      debrid.getNzb('torrent'),
      (err: DebridError) => err.code === 'NOT_FOUND'
    );
    transfers(torrentOnly);
    await assert.rejects(
      debrid.resolve(
        {
          type: 'usenet',
          nzb: '',
          hash: 'Other.Torrent',
          serviceItemId: 'torrent',
        },
        'Other.Torrent',
        false,
        true
      ),
      (err: DebridError) => err.code === 'NOT_FOUND'
    );
  });

  it('does not reuse the link of a library file that was removed', async () => {
    const debrid = service();
    const listed = [
      {
        id: 't30',
        name: `Some.Movie.2001.1080p ${marker('https://indexer.test/getnzb?id=removed')}`,
        status: 'finished',
        folder_id: 'f30',
      },
    ];
    const folder = (content: object[]) =>
      agent
        .get(origin)
        .intercept({ path: (p) => p.startsWith('/api/folder/list') })
        .reply(200, { status: 'success', content });
    const movie = {
      id: 'i30',
      name: 'Some.Movie.2001.1080p.mkv',
      type: 'file',
      size: 4_000_000_000,
      link: 'https://cdn.test/t30.mkv',
    };
    const play = () =>
      debrid.resolve(
        {
          type: 'usenet',
          nzb: '',
          hash: 'Some.Movie.2001.1080p',
          serviceItemId: 't30',
          fileIndex: stableIndex('i30'),
        },
        'Some.Movie.2001.1080p.mkv',
        false
      );

    transfers(listed);
    folder([movie]);
    assert.equal(await play(), 'https://cdn.test/t30.mkv');

    transfers(listed);
    folder([{ ...movie, id: 'i31', link: 'https://cdn.test/t31.mkv' }]);
    await assert.rejects(
      play(),
      (err: DebridError) => err.code === 'NO_MATCHING_FILE'
    );
  });

  it('keeps the playback lock in process so a stopped owner cannot strand a waiter', async () => {
    transfers([]);
    created('t31');
    await service().resolve(
      playback('https://indexer.test/getnzb?id=in-process'),
      'Some.Movie.2001.1080p',
      false
    );
    const types = [...lockTypes].filter(([key]) => key.startsWith('pm:lock'));
    assert.ok(types.length > 0);
    assert.ok(types.every(([, type]) => type === 'memory'));
  });

  it('does not grab or upload when its only play is aborted during the lookup', async () => {
    let creates = 0;
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/create', method: 'POST' })
      .reply(200, () => {
        creates++;
        return { status: 'success', id: 't17' };
      });
    let listStarted = () => {};
    const listing = new Promise<void>((resolve) => (listStarted = resolve));
    agent
      .get(origin)
      .intercept({ path: onPath('/api/transfer/list'), method: 'GET' })
      .reply(200, () => {
        listStarted();
        return { status: 'success', transfers: [] };
      })
      .delay(50);

    const before = grabbed.length;
    const controller = new AbortController();
    const play = service().resolve(
      playback('https://indexer.test/getnzb?id=abandoned'),
      'Some.Movie.2001.1080p',
      true,
      false,
      controller.signal
    );
    const settled = play.then(
      () => 'settled',
      () => 'settled'
    );
    const started = await Promise.race([
      listing.then(() => 'started'),
      settled,
      new Promise((resolve) => setTimeout(() => resolve('timeout'), 2000)),
    ]);
    assert.equal(started, 'started');
    controller.abort();
    await assert.rejects(play, /resolve aborted/);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(grabbed.length, before);
    assert.equal(creates, 0);
  });

  it('does not play a sample, even when it is the only video', async () => {
    transfers([]);
    created('t18');
    transfers([{ id: 't18', status: 'finished', file_id: 'i18' }]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i18'),
      })
      .reply(200, {
        id: 'i18',
        name: 'Some.Movie.2001.1080p-sample.mkv',
        type: 'file',
        size: 50_000_000,
        link: 'https://cdn.test/sample.mkv',
      });

    await assert.rejects(
      service().resolve(
        playback('https://indexer.test/getnzb?id=sample'),
        'Some.Movie.2001.1080p',
        true
      ),
      (err: DebridError) => err.code === 'NO_MATCHING_FILE'
    );
  });

  it('does not upload when its only play is aborted while the NZB is fetched', async () => {
    let creates = 0;
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/create', method: 'POST' })
      .reply(200, () => {
        creates++;
        return { status: 'success', id: 't20' };
      });
    transfers([]);
    let grabStarted = () => {};
    const grabbing = new Promise<void>((resolve) => (grabStarted = resolve));
    let releaseGrab = () => {};
    const released = new Promise<void>((resolve) => (releaseGrab = resolve));
    let grabDone = () => {};
    const grabFinished = new Promise<void>((resolve) => (grabDone = resolve));
    (
      downloadManager.grabNzb as unknown as ReturnType<typeof mock.fn>
    ).mock.mockImplementationOnce(async () => {
      grabStarted();
      await released;
      setImmediate(grabDone);
      return Buffer.from('<nzb></nzb>');
    });

    const controller = new AbortController();
    const play = service().resolve(
      playback('https://indexer.test/getnzb?id=abandoned-fetch'),
      'Some.Movie.2001.1080p',
      true,
      false,
      controller.signal
    );
    const settled = play.then(
      () => 'settled',
      () => 'settled'
    );
    try {
      const started = await Promise.race([
        grabbing.then(() => 'started'),
        settled,
        new Promise((resolve) => setTimeout(() => resolve('timeout'), 2000)),
      ]);
      assert.equal(started, 'started');
      controller.abort();
      await assert.rejects(play, /resolve aborted/);
    } finally {
      releaseGrab();
      await Promise.race([
        grabFinished,
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
      await settled;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(creates, 0);
  });

  it('does not start a grab once the transfer request window has run out', async () => {
    transfers([]);
    const before = grabbed.length;
    const now = performance.now.bind(performance);
    let skew: ReturnType<typeof mock.method> | undefined;
    (
      DebridFailureCache.check as unknown as ReturnType<typeof mock.fn>
    ).mock.mockImplementationOnce(async () => {
      skew = mock.method(performance, 'now', () => now() + 61_000);
    });
    try {
      await assert.rejects(
        service().resolve(
          playback('https://indexer.test/getnzb?id=late'),
          'Some.Movie.2001.1080p',
          true
        ),
        (err: DebridError) => err.code === 'TIMEOUT'
      );
    } finally {
      skew?.mock.restore();
    }
    assert.equal(grabbed.length, before);
  });

  it('retries when a resolve shared from another instance was abandoned', async () => {
    (
      DistributedLock.getInstance().withLock as unknown as ReturnType<
        typeof mock.fn
      >
    ).mock.mockImplementationOnce(async () => {
      throw new DebridError('resolve aborted (failover lost)', {
        statusCode: 499,
        statusText: 'Client Closed Request',
        code: 'UNKNOWN',
        headers: {},
        body: null,
        type: 'api_error',
      });
    });
    transfers([]);
    let creates = 0;
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/create', method: 'POST' })
      .reply(200, () => {
        creates++;
        return { status: 'success', id: 't21' };
      });

    const link = await service().resolve(
      playback('https://indexer.test/getnzb?id=remote-abandoned'),
      'Some.Movie.2001.1080p',
      false,
      false,
      new AbortController().signal
    );
    assert.equal(link, undefined);
    assert.equal(creates, 1);
  });

  it('checks the transfer again when a lock replays an earlier pending result', async () => {
    const nzb = 'https://indexer.test/getnzb?id=replayed';
    const lockMock = (
      DistributedLock.getInstance().withLock as unknown as ReturnType<
        typeof mock.fn
      >
    ).mock;
    lockMock.mockImplementationOnce(async () => ({
      result: undefined,
      cached: true,
    }));
    transfers([
      {
        id: 't26',
        name: `Some.Movie.2001.1080p ${marker(nzb)}.nzb`,
        status: 'finished',
        file_id: 'i26',
      },
    ]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i26'),
      })
      .reply(200, {
        id: 'i26',
        name: 'Some.Movie.2001.1080p.mkv',
        type: 'file',
        size: 4_000_000_000,
        link: 'https://cdn.test/replayed.mkv',
      });

    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      'https://cdn.test/replayed.mkv'
    );
  });

  it('takes over the transfer lock when waiting for a stopped owner times out', async () => {
    const lockMock = (
      DistributedLock.getInstance().withLock as unknown as ReturnType<
        typeof mock.fn
      >
    ).mock;
    let timedOut = false;
    lockMock.mockImplementationOnce(async () => {
      timedOut = true;
      throw new Error('Timed out waiting for SQL lock on key: pm:transfer:x');
    }, lockMock.callCount() + 1);
    const creates: boolean[] = [];
    transfers([]);
    created('t25', () => creates.push(timedOut));

    const link = await service().resolve(
      playback('https://indexer.test/getnzb?id=stopped-owner'),
      'Some.Movie.2001.1080p',
      false
    );
    assert.equal(link, undefined);
    assert.equal(timedOut, true);
    assert.deepEqual(creates, [true]);
  });

  it('lets a competing resolver adopt the transfer while its mapping is still being written', async () => {
    const nzb = 'https://indexer.test/getnzb?id=slow-write';
    const lock = DistributedLock.getInstance();
    const expired = mock.method(
      lock,
      'withLock',
      async (_key: string, fn: () => Promise<unknown>) => ({
        result: await fn(),
        cached: false,
      })
    );
    const recent = (PremiumizeService as any).recentTransfers as Cache<
      string,
      string
    >;
    const unseen = mock.method(recent, 'get', async () => undefined);
    const shared = (PremiumizeService as any).transferCache() as Cache<
      string,
      string
    >;
    const write = shared.set.bind(shared);
    let finishWrite = () => {};
    const writeReleased = new Promise<void>(
      (resolve) => (finishWrite = resolve)
    );
    let startWrite = () => {};
    const writeStarted = new Promise<void>((resolve) => (startWrite = resolve));
    let writes = 0;
    const slow = mock.method(
      shared,
      'set',
      async (...args: Parameters<typeof write>) => {
        if (writes++ === 0) {
          startWrite();
          await writeReleased;
        }
        return write(...args);
      }
    );
    let creates = 0;
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/create', method: 'POST' })
      .reply(200, () => {
        creates++;
        return { status: 'success', id: 't22' };
      })
      .persist();
    transfers([]);
    transfers([
      {
        id: 't22',
        name: `Some.Movie.2001.1080p ${marker(nzb)}.nzb`,
        status: 'queued',
      },
    ]);

    const first = service().resolve(
      playback(nzb),
      'Some.Movie.2001.1080p',
      false
    );
    const settled = first.then(
      () => 'settled',
      () => 'settled'
    );
    try {
      const started = await Promise.race([
        writeStarted.then(() => 'started'),
        settled,
        new Promise((resolve) => setTimeout(() => resolve('timeout'), 2000)),
      ]);
      assert.equal(started, 'started');
      const second = await service().resolve(
        playback(nzb),
        'Some.Movie.2001.1080p',
        false
      );
      assert.equal(second, undefined);
      assert.equal(creates, 1);
    } finally {
      finishWrite();
      await settled;
      slow.mock.restore();
      unseen.mock.restore();
      expired.mock.restore();
    }
    assert.equal(await first, undefined);
  });

  it('refuses an NZB proxy URL whose credentials do not grant the proxy', async () => {
    const before = grabbed.length;
    const auth = toUrlSafeBase64(
      JSON.stringify({ username: 'nobody', password: 'wrong' })
    );
    const data = toUrlSafeBase64(
      JSON.stringify({ url: 'https://indexer.test/getnzb?id=proxied' })
    );
    await assert.rejects(
      service().resolve(
        playback(
          new URL(
            `/api/v1/proxy/u.${auth}.${data}/x.nzb`,
            appConfig.bootstrap.baseUrl
          ).toString()
        ),
        'Some.Movie.2001.1080p',
        true
      ),
      (err: DebridError) => err.code === 'FORBIDDEN'
    );
    assert.equal(grabbed.length, before);
  });

  it('checks the Proxy permission before it returns a cached link', async () => {
    const auth = toUrlSafeBase64(
      JSON.stringify({ username: 'nobody', password: 'wrong' })
    );
    const data = toUrlSafeBase64(
      JSON.stringify({ url: 'https://indexer.test/getnzb?id=proxied-cached' })
    );
    const nzb = new URL(
      `/api/v1/proxy/u.${auth}.${data}/x.nzb`,
      appConfig.bootstrap.baseUrl
    ).toString();
    const debrid = service() as any;
    await (PremiumizeService as any).playbackLinkCache.set(
      debrid.resolveKey('pm:cache', playback(nzb), 'Some.Movie.2001.1080p'),
      { link: 'https://cdn.test/cached.mkv', transferId: 't81' },
      3600
    );
    await assert.rejects(
      debrid.resolve(playback(nzb), 'Some.Movie.2001.1080p', true),
      (err: DebridError) => err.code === 'FORBIDDEN'
    );
  });

  it('keeps the stored membership when it adopts a marked transfer again', async () => {
    const nzb = 'https://indexer.test/getnzb?id=readopted';
    const members = (PremiumizeService as any).nzbMembers() as Cache<
      string,
      { addedAt: number }
    >;
    const key = `${ACCOUNT_KEY}:t80`;
    await members.set(key, { addedAt: 1000 }, 3600, true);
    transfers([
      {
        id: 't80',
        name: `Some.Movie.2001.1080p ${marker(nzb)}`,
        status: 'queued',
      },
    ]);
    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      undefined
    );
    assert.deepEqual(await members.get(key), { addedAt: 1000 });
  });

  it('refuses a valid identity without the Proxy permission, cached link or not', async (t) => {
    const auth = appConfig.bootstrap.auth;
    const permissions = appConfig.bootstrap.authPermissions;
    appConfig.bootstrap.auth = new Map([['viewer', 'right']]);
    appConfig.bootstrap.authPermissions = new Map([
      ['viewer', new Set([Permission.Service])],
    ]);
    t.after(() => {
      appConfig.bootstrap.auth = auth;
      appConfig.bootstrap.authPermissions = permissions;
    });
    const nzb = new URL(
      `/api/v1/proxy/u.${toUrlSafeBase64(
        JSON.stringify({ username: 'viewer', password: 'right' })
      )}.${toUrlSafeBase64(
        JSON.stringify({ url: 'https://indexer.test/getnzb?id=viewer' })
      )}/x.nzb`,
      appConfig.bootstrap.baseUrl
    ).toString();
    const debrid = service() as any;
    await assert.rejects(
      debrid.resolve(playback(nzb), 'Some.Movie.2001.1080p', true),
      (err: DebridError) => err.code === 'FORBIDDEN'
    );
    await (PremiumizeService as any).playbackLinkCache.set(
      debrid.resolveKey('pm:cache', playback(nzb), 'Some.Movie.2001.1080p'),
      { link: 'https://cdn.test/viewer.mkv', transferId: 't82' },
      3600
    );
    await assert.rejects(
      debrid.resolve(playback(nzb), 'Some.Movie.2001.1080p', true),
      (err: DebridError) => err.code === 'FORBIDDEN'
    );
  });

  it('keeps its transfers when the account is used with a new API key', async () => {
    const nzb = 'https://indexer.test/getnzb?id=rotated';
    transfers([]);
    created('t85');
    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      undefined
    );

    const rotated = new PremiumizeService(
      { token: 'pm-rotated-key' },
      { pollInterval: 1, maxWaitTime: 1000 }
    );
    transfers([
      {
        id: 't85',
        name: `Some.Movie.2001.1080p ${marker(nzb)}.nzb`,
        status: 'queued',
      },
    ]);
    assert.deepEqual(
      (await rotated.listNzbs()).map((item) => item.id),
      ['t85']
    );
    let creates = 0;
    transfers([{ id: 't85', status: 'queued' }]);
    created('t86', () => creates++);
    assert.equal(
      await rotated.resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      undefined
    );
    assert.equal(creates, 0);
    const original = service() as any;
    await original.loadAccount();
    assert.equal(
      (rotated as any).transferCacheKey(nzb),
      original.transferCacheKey(nzb)
    );
  });

  it('keys a transfer on the NZB behind our own proxy URL', async () => {
    const direct = 'https://indexer.test/getnzb?id=wrapped';
    const wrapped = new URL(
      `/api/v1/proxy/u.${toUrlSafeBase64(
        JSON.stringify({ username: 'a', password: 'b' })
      )}.${toUrlSafeBase64(JSON.stringify({ url: direct }))}/x.nzb`,
      appConfig.bootstrap.baseUrl
    ).toString();
    const debrid = service() as any;
    await debrid.loadAccount();
    assert.equal(
      debrid.transferCacheKey(wrapped),
      debrid.transferCacheKey(direct)
    );
    assert.equal(debrid.nzbMarker(wrapped), debrid.nzbMarker(direct));
    const foreign = wrapped.replace(
      new URL(wrapped).origin,
      `https://foreign.${new URL(wrapped).hostname}`
    );
    assert.notEqual(
      debrid.transferCacheKey(foreign),
      debrid.transferCacheKey(direct)
    );
  });

  it('looks the transfer up again when a shared queued result is gone', async () => {
    const nzb = 'https://indexer.test/getnzb?id=gone-queued';
    const lockMock = (
      DistributedLock.getInstance().withLock as unknown as ReturnType<
        typeof mock.fn
      >
    ).mock;
    lockMock.mockImplementationOnce(
      async () => ({
        result: { id: 't83', status: 'queued' },
        cached: true,
      }),
      lockMock.callCount() + 1
    );
    let creates = 0;
    transfers([]);
    transfers([]);
    created('t84', () => creates++);
    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      undefined
    );
    assert.equal(creates, 1);
  });

  it('refuses NZB sources that are not http(s) URLs', async () => {
    const before = grabbed.length;
    await assert.rejects(
      service().resolve(
        playback('local-nzb://0123456789abcdef'),
        'Some.Movie.2001.1080p',
        true
      ),
      (err: DebridError) => err.code === 'BAD_REQUEST'
    );
    assert.equal(grabbed.length, before);
  });

  it('keeps resolving for a second play when the first play is aborted', async () => {
    const nzb = 'https://indexer.test/getnzb?id=shared';
    transfers([]);
    created('t14');
    agent
      .get(origin)
      .intercept({ path: onPath('/api/transfer/list'), method: 'GET' })
      .reply(200, {
        status: 'success',
        transfers: [{ id: 't14', status: 'running', progress: 0.5 }],
      })
      .delay(50);
    transfers([{ id: 't14', status: 'finished', file_id: 'i15' }]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i15'),
      })
      .reply(200, {
        id: 'i15',
        name: 'Some.Movie.2001.1080p.mkv',
        type: 'file',
        size: 4_000_000_000,
        link: 'https://cdn.test/shared.mkv',
      })
      .times(2);
    transfers([{ id: 't14', status: 'finished', file_id: 'i15' }]);

    const debrid = service();
    const controller = new AbortController();
    const first = debrid.resolve(
      playback(nzb),
      'Some.Movie.2001.1080p',
      true,
      false,
      controller.signal
    );
    const second = debrid.resolve(
      playback(nzb),
      'Some.Movie.2001.1080p',
      true,
      false,
      new AbortController().signal
    );
    setTimeout(() => controller.abort(), 10);

    await assert.rejects(first, /resolve aborted/);
    assert.equal(await second, 'https://cdn.test/shared.mkv');
  });

  it('checks a shared playback result again before returning it', async () => {
    const nzb = 'https://indexer.test/getnzb?id=shared-stale';
    const debrid = service() as any;
    await (PremiumizeService as any).playbackLinkCache.set(
      debrid.resolveKey('pm:cache', playback(nzb), 'Some.Movie.2001.1080p'),
      { link: 'https://cdn.test/stale.mkv', transferId: 't95' },
      3600
    );
    const lockMock = (
      DistributedLock.getInstance().withLock as unknown as ReturnType<
        typeof mock.fn
      >
    ).mock;
    lockMock.mockImplementationOnce(async () => ({
      result: { link: 'https://cdn.test/stale.mkv' },
      cached: true,
    }));
    let creates = 0;
    transfers([]);
    transfers([]);
    created('t96', () => creates++);
    assert.equal(
      await debrid.resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      undefined
    );
    assert.equal(creates, 1);
  });

  it('rechecks a queued transfer right away when a no-wait play repeats', async () => {
    const nzb = 'https://indexer.test/getnzb?id=repeat';
    const lock = DistributedLock.getInstance();
    const mocked = lock.withLock;
    const shared: boolean[] = [];
    const initialise = mock.method(lock as any, 'initialise', async () => {});
    const schedule = globalThis.setTimeout;
    const retained: (() => void)[] = [];
    const timers = mock.method(
      globalThis,
      'setTimeout',
      (fn: () => void, ms?: number, ...rest: unknown[]) => {
        if (ms === 2000) {
          retained.push(fn);
          return schedule(() => {}, 0);
        }
        return schedule(fn, ms, ...rest);
      }
    );
    const real = mock.method(
      lock,
      'withLock',
      async (...args: Parameters<typeof mocked>) => {
        if (args[2]?.type !== 'memory') {
          return mocked.apply(lock, args);
        }
        const outcome = await DistributedLock.prototype.withLock.apply(
          lock,
          args
        );
        shared.push(outcome.cached);
        return outcome;
      }
    );
    try {
      const debrid = service();
      transfers([]);
      created('t97');
      assert.equal(
        await debrid.resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
        undefined
      );
      transfers([{ id: 't97', status: 'finished', file_id: 'i97' }]);
      agent
        .get(origin)
        .intercept({
          path: (p) =>
            p.startsWith('/api/item/details') && p.includes('id=i97'),
        })
        .reply(200, {
          id: 'i97',
          name: 'Some.Movie.2001.1080p.mkv',
          type: 'file',
          size: 4_000_000_000,
          link: 'https://cdn.test/t97.mkv',
        });
      assert.equal(
        await debrid.resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
        'https://cdn.test/t97.mkv'
      );
      assert.deepEqual(shared, [false, true]);
    } finally {
      timers.mock.restore();
      retained.forEach((release) => release());
      real.mock.restore();
      initialise.mock.restore();
    }
  });

  it('stops polling once the last play of a shared resolve has left', async () => {
    const nzb = 'https://indexer.test/getnzb?id=left';
    transfers([]);
    created('t98');
    let polls = 0;
    let onPoll = () => {};
    const polled = new Promise<void>((resolve) => (onPoll = resolve));
    agent
      .get(origin)
      .intercept({ path: onPath('/api/transfer/list'), method: 'GET' })
      .reply(200, () => {
        polls++;
        onPoll();
        return {
          status: 'success',
          transfers: [{ id: 't98', status: 'running', progress: 0.1 }],
        };
      })
      .persist();
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    let play: Promise<unknown> | undefined;
    try {
      play = new PremiumizeService(
        { token: API_KEY },
        { pollInterval: 10, maxWaitTime: 5000 }
      ).resolve(
        playback(nzb),
        'Some.Movie.2001.1080p',
        true,
        false,
        controller.signal
      );
      await Promise.race([
        polled,
        play.then(() => {
          throw new Error('playback settled before its first poll');
        }),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('playback never polled')),
            2000
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
    await assert.rejects(play!, /resolve aborted/);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(polls, 1);
  });

  it('tries the transfer lock once more when its wait runs past the deadline', async () => {
    const lockMock = (
      DistributedLock.getInstance().withLock as unknown as ReturnType<
        typeof mock.fn
      >
    ).mock;
    const now = performance.now.bind(performance);
    let skipped = 0;
    const clock = mock.method(performance, 'now', () => now() + skipped);
    const timeouts: number[] = [];
    lockMock.mockImplementationOnce(
      async (_key: string, _fn: unknown, opts: { timeout: number }) => {
        timeouts.push(opts.timeout);
        skipped += 10 * 60_000;
        throw new Error('Timed out waiting for SQL lock on key: pm:transfer:x');
      },
      lockMock.callCount() + 1
    );
    let creates = 0;
    transfers([]);
    created('t99', () => creates++);
    try {
      assert.equal(
        await service().resolve(
          playback('https://indexer.test/getnzb?id=final-attempt'),
          'Some.Movie.2001.1080p',
          false
        ),
        undefined
      );
    } finally {
      clock.mock.restore();
    }
    assert.deepEqual(timeouts, [10000]);
    assert.equal(creates, 1);
    assert.ok(
      lockMock.calls.some(
        (call) =>
          String(call.arguments[0]).startsWith('pm:transfer:') &&
          call.arguments[2]?.timeout === 1
      )
    );
  });

  it('rejects a file from the wrong season', async () => {
    transfers([]);
    created('t15');
    transfers([{ id: 't15', status: 'finished', file_id: 'i16' }]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i16'),
      })
      .reply(200, {
        id: 'i16',
        name: 'Some.Show.S02E01.1080p.mkv',
        type: 'file',
        size: 2_000_000_000,
        link: 'https://cdn.test/s02e01.mkv',
      });

    await assert.rejects(
      service().resolve(
        {
          type: 'usenet',
          nzb: 'https://indexer.test/getnzb?id=wrong-season',
          hash: 'wrong-season',
          metadata: { titles: ['Some Show'], season: 1, episode: 1 },
        },
        'Some.Show.S01E01.1080p',
        true
      ),
      (err: DebridError) => err.code === 'NO_MATCHING_FILE'
    );
  });

  const SCRAMBLED =
    '6e52d76cfc23764c3730807d6bcd10911525ec6a + 54377v51p20i34N94X1B77N0T5K80234.mkv';

  function playFiles(
    id: string,
    release: string,
    names: string[],
    metadata: object = {}
  ) {
    transfers([]);
    created(id);
    transfers([{ id, status: 'finished', folder_id: id }]);
    agent
      .get(origin)
      .intercept({ path: (p) => p.startsWith('/api/folder/list') })
      .reply(200, {
        status: 'success',
        content: names.map((name, i) => ({
          id: `${id}-${i}`,
          name,
          type: 'file',
          size: 3_000_000_000 - i,
          link: `https://cdn.test/${id}-${i}.mkv`,
        })),
      });
    return service().resolve(
      {
        type: 'usenet',
        nzb: `https://indexer.test/getnzb?id=${id}`,
        hash: id,
        metadata: {
          titles: ['Some Show'],
          season: 9,
          episode: 13,
          ...metadata,
        },
      },
      release,
      true
    );
  }

  it('plays the only video when its scrambled name parses as another season', async () => {
    assert.equal(
      await playFiles('scrambled', 'Some.Show.S09E13.1080p', [SCRAMBLED]),
      'https://cdn.test/scrambled-0.mkv'
    );
  });

  it('plays the only video when its scrambled name has no season', async () => {
    assert.equal(
      await playFiles('no-season', 'Some.Show.S09E13.1080p', [
        '6e52d76cfc23764c3730807d6bcd10911525ec6a.mkv',
      ]),
      'https://cdn.test/no-season-0.mkv'
    );
  });

  it('ignores a sample and an nfo beside a scrambled video', async () => {
    assert.equal(
      await playFiles('extras', 'Some.Show.S09E13.1080p', [
        'sample.mkv',
        'Some.Show.S09E13.1080p.nfo',
        SCRAMBLED,
      ]),
      'https://cdn.test/extras-2.mkv'
    );
  });

  it('follows the TVDB and absolute numbering of the release name for a scrambled video', async () => {
    assert.equal(
      await playFiles('tvdb', 'Some.Show.S10E02.1080p', [SCRAMBLED], {
        tvdbSeason: 10,
        tvdbEpisode: 2,
      }),
      'https://cdn.test/tvdb-0.mkv'
    );
    assert.equal(
      await playFiles('absolute', 'Some.Show.S01E113.1080p', [SCRAMBLED], {
        absoluteEpisode: 113,
      }),
      'https://cdn.test/absolute-0.mkv'
    );
  });

  it('rejects a scrambled video when the release name is not the requested episode', async () => {
    for (const [id, release] of [
      ['other-season', 'Some.Show.S08E13.1080p'],
      ['other-episode', 'Some.Show.S09E12.1080p'],
      ['no-episode', 'Some.Show.S09.1080p'],
      ['seasons', 'Some.Show.S01-S09.1080p'],
      ['no-numbers', 'Some.Show.1080p'],
    ]) {
      await assert.rejects(
        playFiles(id, release, [SCRAMBLED]),
        (err: DebridError) => err.code === 'NO_MATCHING_FILE',
        release
      );
    }
  });

  it('rejects a wrong season when the video is not the only one or its name is readable', async () => {
    for (const [id, release, names] of [
      ['named', 'Some.Show.S09E13', ['Some.Show.S02E13.mkv']],
      ['untitled', 'Some.Show.S09E13', ['S02E13.mkv']],
      ['alias', 'Some.Show.S09E13', ['Some Show AKA Other - 12.mkv']],
      ['release-title', 'Renamed.S09E13', ['Renamed - 12.mkv']],
      ['other-title', 'Some.Show.S09E13', ['Other.Programme.S09E12.mkv']],
      ['other-marker', 'Some.Show.S09E13', ['Other Programme 2x13.mkv']],
      [
        'several',
        'Some.Show.S09E13',
        [SCRAMBLED, SCRAMBLED.replace('94X1', '95X2')],
      ],
    ] as [string, string, string[]][]) {
      await assert.rejects(
        playFiles(id, release, names),
        (err: DebridError) => err.code === 'NO_MATCHING_FILE',
        id
      );
    }
  });

  it('returns no link without waiting when cache and play is off', async () => {
    transfers([]);
    created('t2');
    const link = await service().resolve(
      playback('https://indexer.test/getnzb?id=nowait'),
      'Some.Movie.2001.1080p',
      false
    );
    assert.equal(link, undefined);
  });

  it('reuses the transfer it created for the same NZB instead of creating another', async () => {
    const nzb = 'https://indexer.test/getnzb?id=dedupe';
    let creates = 0;
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/create', method: 'POST' })
      .reply(200, () => {
        creates++;
        return { status: 'success', id: 't3' };
      })
      .persist();
    transfers([]);
    const first = await service().resolve(
      playback(nzb),
      'Some.Movie.2001.1080p',
      false
    );
    assert.equal(first, undefined);

    transfers([
      { id: 'other', status: 'finished', file_id: 'i0' },
      { id: 't3', status: 'finished', file_id: 'i4' },
    ]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i4'),
      })
      .reply(200, {
        id: 'i4',
        name: 'Some.Movie.2001.1080p.mkv',
        type: 'file',
        size: 4_000_000_000,
        link: 'https://cdn.test/existing.mkv',
      });

    const link = await service().resolve(
      playback(nzb),
      'Some.Movie.2001.1080p',
      false
    );
    assert.equal(link, 'https://cdn.test/existing.mkv');
    assert.equal(creates, 1);
  });

  it('does not play a transfer whose only file is not a video', async () => {
    transfers([]);
    created('t6');
    transfers([{ id: 't6', status: 'finished', file_id: 'i5' }]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i5'),
      })
      .reply(200, {
        id: 'i5',
        name: 'Some.Movie.2001.1080p.nfo',
        type: 'file',
        size: 1_000,
        link: 'https://cdn.test/movie.nfo',
      });

    await assert.rejects(
      service().resolve(
        playback('https://indexer.test/getnzb?id=nfo'),
        'Some.Movie.2001.1080p',
        true
      ),
      (err: DebridError) => err.code === 'NO_MATCHING_FILE'
    );
  });

  it('picks the requested episode from a season pack, however small', async () => {
    const episodes = [
      { id: 'e1', name: 'Some.Show.S01E01.1080p.mkv', size: 100_000_000 },
      { id: 'e2', name: 'Some.Show.S01E02.1080p.mkv', size: 2_000_000_000 },
    ];
    const pack = (nzb: string, episode: number) => ({
      type: 'usenet' as const,
      nzb,
      hash: nzb,
      metadata: { titles: ['Some Show'], season: 1, episode },
    });
    const folder = (content: object[]) =>
      agent
        .get(origin)
        .intercept({ path: (p) => p.startsWith('/api/folder/list') })
        .reply(200, {
          status: 'success',
          content: content.map((file) => ({
            ...file,
            type: 'file',
            link: `https://cdn.test/${(file as { id: string }).id}.mkv`,
          })),
        });

    transfers([]);
    created('t10');
    transfers([{ id: 't10', status: 'finished', folder_id: 'f10' }]);
    folder(episodes);
    const link = await service().resolve(
      pack('https://indexer.test/getnzb?id=pack', 1),
      'Some.Show.S01.1080p',
      true
    );
    assert.equal(link, 'https://cdn.test/e1.mkv');

    transfers([]);
    created('t11');
    transfers([{ id: 't11', status: 'finished', folder_id: 'f11' }]);
    folder([episodes[0], { id: 'n1', name: 'Some.Show.S01.nfo', size: 1_000 }]);
    await assert.rejects(
      service().resolve(
        pack('https://indexer.test/getnzb?id=wrong-episode', 2),
        'Some.Show.S01.1080p',
        true
      ),
      (err: DebridError) => err.code === 'NO_MATCHING_FILE'
    );
  });

  it('fails when Premiumize reports the transfer as errored', async () => {
    transfers([]);
    created('t4');
    transfers([{ id: 't4', status: 'error', message: 'Missing articles' }]);

    await assert.rejects(
      service().resolve(
        playback('https://indexer.test/getnzb?id=error'),
        'Some.Movie.2001.1080p',
        true
      ),
      (err: DebridError) => {
        assert.equal(err.code, 'DOWNLOAD_FAILED');
        assert.match(err.message, /Missing articles/);
        assert.ok(!err.message.includes(API_KEY));
        return true;
      }
    );
  });

  it('only caches a failure for the NZB when the transfer itself errored', async () => {
    const mark = DebridFailureCache.mark as unknown as ReturnType<
      typeof mock.fn
    >;
    mark.mock.resetCalls();
    for (const status of ['deleted', 'banned', 'timeout']) {
      transfers([]);
      created(`t7-${status}`);
      transfers([{ id: `t7-${status}`, status }]);
      await assert.rejects(
        service().resolve(
          playback(`https://indexer.test/getnzb?id=${status}`),
          'Some.Movie.2001.1080p',
          true
        ),
        (err: DebridError) => err.code === 'DOWNLOAD_FAILED'
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(mark.mock.callCount(), 0);

    transfers([]);
    created('t8');
    transfers([{ id: 't8', status: 'error' }]);
    await assert.rejects(
      service().resolve(
        playback('https://indexer.test/getnzb?id=errored'),
        'Some.Movie.2001.1080p',
        true
      )
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(mark.mock.callCount(), 1);
  });

  it('times out when the transfer does not finish within the max wait time', async () => {
    transfers([]);
    created('t5');
    const now = Date.now.bind(Date);
    let skipped = 0;
    let polls = 0;
    agent
      .get(origin)
      .intercept({ path: onPath('/api/transfer/list'), method: 'GET' })
      .reply(200, () => {
        polls++;
        skipped += 10 * 60_000;
        return {
          status: 'success',
          transfers: [{ id: 't5', status: 'running', progress: 0.1 }],
        };
      })
      .persist();
    const clock = mock.method(Date, 'now', () => now() + skipped);

    const debrid = new PremiumizeService(
      { token: API_KEY },
      { pollInterval: 5, maxWaitTime: 60_000 }
    );
    try {
      await assert.rejects(
        debrid.resolve(
          playback('https://indexer.test/getnzb?id=timeout'),
          'Some.Movie.2001.1080p',
          true
        ),
        (err: DebridError) => err.code === 'TIMEOUT'
      );
    } finally {
      clock.mock.restore();
    }
    assert.equal(polls, 1);
  });

  it('polls at least once a second when the poll interval is zero', () => {
    const debrid = new PremiumizeService(
      { token: API_KEY },
      { pollInterval: 0 }
    );
    assert.equal((debrid as any).pollInterval, 1000);
    assert.equal((service() as any).pollInterval, 1);
    assert.equal(
      (new PremiumizeService({ token: API_KEY }) as any).pollInterval,
      10000
    );
  });

  it('stops on a mapped transfer that failed, records it once, and keeps the failure to its account', async () => {
    const nzb = 'https://indexer.test/getnzb?id=errored-later';
    const failures = new Map<string, DebridError>();
    const mark = DebridFailureCache.mark as unknown as ReturnType<
      typeof mock.fn
    >;
    const check = DebridFailureCache.check as unknown as ReturnType<
      typeof mock.fn
    >;
    mark.mock.resetCalls();
    mark.mock.mockImplementation(
      async (service: string, type: string, key: string, err: DebridError) => {
        failures.set(`${service}:${type}:${key}`, err);
      }
    );
    check.mock.mockImplementation(
      async (service: string, type: string, key: string) => {
        const err = failures.get(`${service}:${type}:${key}`);
        if (err) {
          throw err;
        }
      }
    );
    try {
      transfers([]);
      created('t50');
      assert.equal(
        await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
        undefined
      );

      for (let i = 0; i < 2; i++) {
        transfers([
          { id: 't50', status: 'error', message: 'Missing articles' },
        ]);
        await assert.rejects(
          service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
          (err: DebridError) =>
            err.code === 'DOWNLOAD_FAILED' &&
            /Missing articles/.test(err.message)
        );
      }
      assert.equal(mark.mock.callCount(), 1);

      let creates = 0;
      transfers([]);
      created('t51', () => creates++);
      assert.equal(
        await new PremiumizeService(
          { token: 'pm-other-key' },
          { pollInterval: 1, maxWaitTime: 1000 }
        ).resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
        undefined
      );
      assert.equal(creates, 1);
    } finally {
      mark.mock.mockImplementation(async () => {});
      check.mock.mockImplementation(async () => {});
    }
  });

  it('does not record a failure again when a lookup sees the transfer polling saw fail', async () => {
    const nzb = 'https://indexer.test/getnzb?id=polled-error';
    const mark = DebridFailureCache.mark as unknown as ReturnType<
      typeof mock.fn
    >;
    mark.mock.resetCalls();
    transfers([]);
    created('t52');
    transfers([{ id: 't52', status: 'error' }]);
    await assert.rejects(
      service().resolve(playback(nzb), 'Some.Movie.2001.1080p', true),
      (err: DebridError) => err.code === 'DOWNLOAD_FAILED'
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(mark.mock.callCount(), 1);

    transfers([{ id: 't52', status: 'error' }]);
    created('t53');
    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      undefined
    );
    assert.equal(mark.mock.callCount(), 1);
  });

  it('does not reuse a cached link once its file is gone', async () => {
    const nzb = 'https://indexer.test/getnzb?id=file-gone';
    const folder = (content: object[]) =>
      agent
        .get(origin)
        .intercept({
          path: (p) => p.startsWith('/api/folder/list') && p.includes('id=f72'),
        })
        .reply(200, { status: 'success', content });
    const movie = {
      id: 'i72',
      name: 'Some.Movie.2001.1080p.mkv',
      type: 'file',
      size: 4_000_000_000,
      link: 'https://cdn.test/t72.mkv',
    };
    const nfo = {
      id: 'i73',
      name: 'Some.Movie.2001.1080p.nfo',
      type: 'file',
      size: 1_000,
      link: 'https://cdn.test/t72.nfo',
    };
    transfers([]);
    created('t72');
    transfers([{ id: 't72', status: 'finished', folder_id: 'f72' }]);
    folder([movie, nfo]);
    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', true),
      'https://cdn.test/t72.mkv'
    );

    transfers([{ id: 't72', status: 'finished', folder_id: 'f72' }]);
    folder([nfo]);
    transfers([{ id: 't72', status: 'finished', folder_id: 'f72' }]);
    folder([nfo]);
    await assert.rejects(
      service().resolve(playback(nzb), 'Some.Movie.2001.1080p', true),
      (err: DebridError) => err.code === 'NO_MATCHING_FILE'
    );
  });

  it('does not reuse a cached link once its transfer is gone', async () => {
    const nzb = 'https://indexer.test/getnzb?id=gone';
    transfers([]);
    created('t70');
    transfers([{ id: 't70', status: 'finished', file_id: 'i70' }]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i70'),
      })
      .reply(200, {
        id: 'i70',
        name: 'Some.Movie.2001.1080p.mkv',
        type: 'file',
        size: 4_000_000_000,
        link: 'https://cdn.test/t70.mkv',
      });
    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', true),
      'https://cdn.test/t70.mkv'
    );

    let creates = 0;
    transfers([]);
    transfers([]);
    created('t71', () => creates++);
    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      undefined
    );
    assert.equal(creates, 1);
  });

  it('keeps the transfer when Auto Remove Downloads is on', async () => {
    const nzb = 'https://indexer.test/getnzb?id=auto-remove';
    let removed = 0;
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/delete', method: 'POST' })
      .reply(200, () => {
        removed++;
        return { status: 'success' };
      });
    transfers([]);
    created('t90');
    transfers([{ id: 't90', status: 'finished', file_id: 'i90' }]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i90'),
      })
      .reply(200, {
        id: 'i90',
        name: 'Some.Movie.2001.1080p.mkv',
        type: 'file',
        size: 4_000_000_000,
        link: 'https://cdn.test/t90.mkv',
      });
    assert.equal(
      await service().resolve(
        playback(nzb),
        'Some.Movie.2001.1080p',
        true,
        true
      ),
      'https://cdn.test/t90.mkv'
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(removed, 0);
  });

  it('plays a live replacement transfer even when an older one for the NZB failed', async () => {
    const nzb = 'https://indexer.test/getnzb?id=replaced';
    const check = DebridFailureCache.check as unknown as ReturnType<
      typeof mock.fn
    >;
    check.mock.mockImplementationOnce(async () => {
      throw new DebridError('Usenet download failed', {
        statusCode: 400,
        statusText: 'Usenet download failed',
        code: 'DOWNLOAD_FAILED',
        headers: {},
        body: null,
        type: 'api_error',
      });
    });
    transfers([
      {
        id: 't24',
        name: `Some.Movie.2001.1080p ${marker(nzb)}.nzb`,
        status: 'finished',
        file_id: 'i25',
      },
    ]);
    agent
      .get(origin)
      .intercept({
        path: (p) => p.startsWith('/api/item/details') && p.includes('id=i25'),
      })
      .reply(200, {
        id: 'i25',
        name: 'Some.Movie.2001.1080p.mkv',
        type: 'file',
        size: 4_000_000_000,
        link: 'https://cdn.test/replacement.mkv',
      });

    assert.equal(
      await service().resolve(playback(nzb), 'Some.Movie.2001.1080p', false),
      'https://cdn.test/replacement.mkv'
    );

    check.mock.mockImplementationOnce(async () => {
      throw new DebridError('Usenet download failed', {
        statusCode: 400,
        statusText: 'Usenet download failed',
        code: 'DOWNLOAD_FAILED',
        headers: {},
        body: null,
        type: 'api_error',
      });
    });
    transfers([]);
    await assert.rejects(
      service().resolve(
        playback('https://indexer.test/getnzb?id=still-failed'),
        'Some.Movie.2001.1080p',
        false
      ),
      (err: DebridError) => err.code === 'DOWNLOAD_FAILED'
    );
  });

  it('turns a Premiumize error response into a DebridError without the API key', async () => {
    transfers([]);
    agent
      .get(origin)
      .intercept({ path: '/api/transfer/create', method: 'POST' })
      .reply(200, { status: 'error', message: 'Not logged in.' });

    await assert.rejects(
      service().resolve(
        playback('https://indexer.test/getnzb?id=auth'),
        'Some.Movie.2001.1080p',
        true
      ),
      (err: DebridError) => {
        assert.equal(err.code, 'UNAUTHORIZED');
        assert.ok(!err.message.includes(API_KEY));
        return true;
      }
    );
  });
});
