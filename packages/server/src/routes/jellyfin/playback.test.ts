import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.hoisted(() => {
  process.env.SECRET_KEY ??= '0'.repeat(64);
  process.env.BASE_URL = 'http://localhost:3000';
  process.env.LOG_LEVEL ??= 'error';
});

/* Which release the pick is made for shows only in what it is handed. */
const chooseReleaseFile = vi.hoisted(() => vi.fn(async () => 0));
/* Passes through, so that one test can hold a request between read and write. */
const allSourcesOf = vi.hoisted(() =>
  vi.fn<typeof import('@aiostreams/core').allSourcesOf>()
);

vi.mock('@aiostreams/core', async (importOriginal) => {
  const core = await importOriginal<typeof import('@aiostreams/core')>();
  allSourcesOf.mockImplementation(core.allSourcesOf);
  return { ...core, chooseReleaseFile, allSourcesOf };
});

import {
  closeDb,
  config,
  encodeItemId,
  getDb,
  initDb,
  initialiseConfig,
  sessionKeyFor,
  sql,
  WatchSessionRepository,
  type DeviceCapabilitiesMode,
  type ParsedStream,
} from '@aiostreams/core';
import router from './playback.js';
import playstate from './playstate.js';
import { sessionFromRow } from './users.js';
import { resolvePlayback } from './resolve.js';
import type { JellyfinRequestContext } from './context.js';

const MP4_ONLY = {
  DirectPlayProfiles: [
    { Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac' },
  ],
};

const MKV_ONLY = {
  DirectPlayProfiles: [
    { Type: 'Video', Container: 'mkv', VideoCodec: 'h264', AudioCodec: 'aac' },
  ],
};

function stream(name: string, container: 'avi' | 'mkv' | 'mp4'): ParsedStream {
  return {
    id: name,
    type: 'http',
    url: `https://cdn.example/${name}.${container}`,
    filename: `${name}.${container}`,
    addon: { name: 'Test', instanceId: 'test' },
    parsedFile: {
      encode: 'AVC',
      audioTags: ['AAC'],
      audioChannels: [],
      visualTags: [],
      languages: [],
    },
  } as unknown as ParsedStream;
}

interface Setup {
  mode?: DeviceCapabilitiesMode;
  streams: ParsedStream[];
  errors?: { title: string; description: string }[];
}

let nextTitle = 0;
const contexts = new Map<string, JellyfinRequestContext>();
let server: Server;
let origin: string;

/** One title, one configuration limited to a single version. */
function setUp({ mode, streams, errors = [] }: Setup) {
  const n = ++nextTitle;
  const descriptor = {
    k: 'movie' as const,
    t: 'movie',
    i: `tt${1000000 + n}`,
  };
  const engine = {
    getMeta: async () => ({ data: null, errors: [] }),
    getStreams: vi.fn(async () => ({ data: { streams }, errors })),
    getStreamContext: () => null,
    getCatalogs: () => [],
    getSubtitles: async () => ({ data: [], errors: [] }),
  };
  const device = (token: string) => {
    const ctx = {
      uuid: `uuid-${n}`,
      encryptedPassword: 'password',
      userData: {
        deviceCapabilities: mode,
        jellyfin: { maxVersions: 1, segments: false },
      },
      profile: { id: '' },
      apiKey: null,
      baseUrl: 'http://localhost/jellyfin',
      token,
      client: { name: 'Test', device: 'Test', deviceId: token, version: '1' },
      engine: async () => engine,
      watch: { uuid: `uuid-${n}`, profile: '' },
      scope: () => 'scope',
      metas: new Map(),
      build: { serverId: 'server', userId: 'user', uuid: `uuid-${n}` },
    } as unknown as JellyfinRequestContext;
    contexts.set(`${token}-${n}`, ctx);
    return `${token}-${n}`;
  };
  const itemId = encodeItemId(descriptor);
  return {
    itemId,
    descriptor,
    engine,
    browser: device('browser'),
    tv: device('tv'),
  };
}

async function playbackInfo(
  device: string,
  itemId: string,
  body: Record<string, unknown> = {}
) {
  const res = await fetch(`${origin}/Items/${itemId}/PlaybackInfo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-device': device },
    body: JSON.stringify({ SkipSubtitles: true, ...body }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    MediaSources: { Id: string; ETag: string; Path: string; Type: string }[];
    PlaySessionId: string;
    ErrorCode?: string;
  };
}

/** Where the stream route sends the player. */
async function streamed(
  device: string,
  itemId: string,
  query: Record<string, string> = {}
) {
  const res = await fetch(
    `${origin}/Videos/${itemId}/stream?${new URLSearchParams(query)}`,
    { headers: { 'x-device': device }, redirect: 'manual' }
  );
  return res.headers.get('location');
}

const url = (name: string) => `https://cdn.example/${name}`;

/* `all` locks apart from the first run, whose result a plain one is handed. */
function rerun(
  device: string,
  descriptor: ReturnType<typeof setUp>['descriptor']
) {
  return resolvePlayback(contexts.get(device)!, descriptor, {
    force: true,
    all: true,
  });
}

const dbDir = mkdtempSync(join(tmpdir(), 'playback-test-'));

beforeAll(async () => {
  await initDb(`sqlite://${join(dbDir, 'db.sqlite')}`);
  await initialiseConfig();
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.jf = contexts.get(req.get('x-device')!);
    next();
  });
  app.use(router);
  app.use(playstate);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await closeDb();
  rmSync(dbDir, { recursive: true, force: true });
});

const mixed = () => [
  stream('a', 'mkv'),
  stream('b', 'mkv'),
  stream('c', 'mp4'),
];

describe('PlaybackInfo with a device profile', () => {
  it.each(['exclude', 'deprioritise'] as const)(
    '%s looks past the version limit',
    async (mode) => {
      const { itemId, browser } = setUp({ mode, streams: mixed() });
      const info = await playbackInfo(browser, itemId, {
        DeviceProfile: MP4_ONLY,
      });

      expect(info.ErrorCode).toBeUndefined();
      expect(info.MediaSources.map((s) => s.Path)).toEqual([url('c.mp4')]);
      expect(
        await streamed(browser, itemId, {
          MediaSourceId: info.MediaSources[0].ETag,
        })
      ).toBe(url('c.mp4'));
    }
  );

  describe('with fewer app versions than there are streams', () => {
    let maxAppVersions: number;
    beforeAll(() => {
      maxAppVersions = config.jellyfin.maxAppVersions;
    });
    afterEach(() => {
      config.jellyfin.maxAppVersions = maxAppVersions;
    });

    it('matches the profile against every stream', async () => {
      config.jellyfin.maxAppVersions = 1;
      const { itemId, browser } = setUp({ mode: 'exclude', streams: mixed() });
      const info = await playbackInfo(browser, itemId, {
        DeviceProfile: MP4_ONLY,
      });

      expect(info.MediaSources.map((s) => s.Path)).toEqual([url('c.mp4')]);
    });

    it.each([
      ['a profile', MP4_ONLY, ['c.mp4', 'a.mkv']],
      ['no profile', undefined, ['a.mkv', 'b.mkv']],
    ])(
      'limits all versions after matching, with %s',
      async (_name, profile, names) => {
        config.jellyfin.maxAppVersions = 2;
        const { itemId, browser } = setUp({
          mode: 'deprioritise',
          streams: mixed(),
        });
        const info = await playbackInfo(browser, itemId, {
          DeviceProfile: profile,
          AllVersions: true,
        });

        expect(info.MediaSources.map((s) => s.Path)).toEqual(names.map(url));
      }
    );
  });

  it.each([
    ['its play session', true],
    ['its token alone', false],
  ])(
    'plays no other version once the one offered is gone, asked with %s',
    async (_name, session) => {
      const { itemId, descriptor, browser, engine } = setUp({
        mode: 'exclude',
        streams: mixed(),
      });
      const info = await playbackInfo(browser, itemId, {
        DeviceProfile: MP4_ONLY,
      });
      engine.getStreams.mockResolvedValue({
        data: { streams: [stream('a', 'mkv')] },
        errors: [],
      });
      await rerun(browser, descriptor);

      expect(engine.getStreams).toHaveBeenCalledTimes(2);
      expect(
        await streamed(browser, itemId, {
          MediaSourceId: itemId,
          ...(session && { PlaySessionId: info.PlaySessionId }),
        })
      ).toBeNull();
    }
  );

  it('keeps what another request added while this one was choosing', async () => {
    const { itemId, browser, tv } = setUp({
      mode: 'exclude',
      streams: [stream('a', 'avi'), stream('b', 'mkv'), stream('c', 'mp4')],
    });
    await playbackInfo(tv, itemId);
    const read = allSourcesOf.getMockImplementation()!;
    let reached!: () => void;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (reached = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    allSourcesOf.mockImplementationOnce(async (memo) => {
      const every = await read(memo);
      reached();
      await gate;
      return every;
    });

    const first = playbackInfo(browser, itemId, { DeviceProfile: MP4_ONLY });
    await held;
    const second = await playbackInfo(tv, itemId, { DeviceProfile: MKV_ONLY });
    release();
    const info = await first;

    expect(
      await streamed(tv, itemId, { PlaySessionId: second.PlaySessionId })
    ).toBe(url('b.mkv'));
    expect(
      await streamed(browser, itemId, { PlaySessionId: info.PlaySessionId })
    ).toBe(url('c.mp4'));
  });

  it('keeps a version id the same as in the whole list', async () => {
    const { itemId, browser, tv } = setUp({
      mode: 'exclude',
      streams: mixed(),
    });
    const filtered = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
    });
    const whole = await playbackInfo(tv, itemId, { AllVersions: true });

    expect(whole.MediaSources).toHaveLength(3);
    expect(filtered.MediaSources[0].ETag).toBe(whole.MediaSources[2].ETag);
  });

  it.each([
    ['its play session and the item id', true, true],
    ['its play session alone', true, false],
    ['its token alone', false, false],
  ])(
    'streams the version offered first to a request with %s',
    async (_name, session, byItemId) => {
      const { itemId, browser, tv } = setUp({
        mode: 'exclude',
        streams: mixed(),
      });
      const info = await playbackInfo(browser, itemId, {
        DeviceProfile: MP4_ONLY,
      });
      // Another device on the same memo keeps its own first version.
      const other = await playbackInfo(tv, itemId);
      const query = (psid: string) => ({
        ...(session && { PlaySessionId: psid }),
        ...(byItemId && { MediaSourceId: itemId }),
      });

      expect(await streamed(browser, itemId, query(info.PlaySessionId))).toBe(
        url('c.mp4')
      );
      expect(await streamed(tv, itemId, query(other.PlaySessionId))).toBe(
        url('a.mkv')
      );
    }
  );

  it('keeps the version offered through a newer run', async () => {
    const { itemId, descriptor, browser, engine } = setUp({
      mode: 'exclude',
      streams: mixed(),
    });
    const info = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
    });
    await rerun(browser, descriptor);

    expect(engine.getStreams).toHaveBeenCalledTimes(2);
    expect(
      await streamed(browser, itemId, { PlaySessionId: info.PlaySessionId })
    ).toBe(url('c.mp4'));
  });

  it('answers NoCompatibleStream when only notices are left', async () => {
    const { itemId, browser } = setUp({
      mode: 'exclude',
      streams: [stream('a', 'mkv')],
      errors: [{ title: 'Addon', description: 'failed' }],
    });
    const info = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
    });

    expect(info.ErrorCode).toBe('NoCompatibleStream');
    expect(info.MediaSources.map((s) => s.Type)).toEqual(['Placeholder']);
    expect(info.MediaSources[0].Path).not.toContain('cdn.example');
  });

  it('still lists notices when the run found no version at all', async () => {
    const { itemId, browser } = setUp({
      mode: 'exclude',
      streams: [],
      errors: [{ title: 'Addon', description: 'failed' }],
    });
    const info = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
    });

    expect(info.ErrorCode).toBeUndefined();
    expect(info.MediaSources).toHaveLength(1);
  });

  it('serves a version named by id though the device cannot play it', async () => {
    const { itemId, browser, tv } = setUp({
      mode: 'exclude',
      streams: mixed(),
    });
    const whole = await playbackInfo(tv, itemId, { AllVersions: true });
    const named = whole.MediaSources[1].ETag;
    const info = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
      MediaSourceId: named,
    });

    expect(info.MediaSources.map((s) => s.Path)).toEqual([url('b.mkv')]);
    expect(await streamed(browser, itemId, { MediaSourceId: named })).toBe(
      url('b.mkv')
    );
  });

  it.each([
    ['its play session', true],
    ['its token alone', false],
  ])(
    'chooses the file for the version offered first from %s',
    async (_name, session) => {
      const { itemId, browser } = setUp({ mode: 'exclude', streams: mixed() });
      const info = await playbackInfo(browser, itemId, {
        DeviceProfile: MP4_ONLY,
      });
      const query = session ? `?PlaySessionId=${info.PlaySessionId}` : '';
      const res = await fetch(`${origin}/Items/${itemId}/ChooseFile${query}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-device': browser },
        body: JSON.stringify({
          MediaSourceId: itemId,
          Files: [{ Name: 'movie.mkv', Size: 1000 }],
        }),
      });

      expect(res.status).toBe(200);
      expect(chooseReleaseFile).toHaveBeenLastCalledWith(
        'c.mp4',
        [{ name: 'movie.mkv', size: 1000 }],
        undefined
      );
    }
  );

  it('leaves the limit and the play session alone when off', async () => {
    const { itemId, browser, tv, engine } = setUp({ streams: mixed() });
    const info = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
    });
    const other = await playbackInfo(tv, itemId);

    expect(info.MediaSources.map((s) => s.Path)).toEqual([url('a.mkv')]);
    expect(info.PlaySessionId).toBe(other.PlaySessionId);
    expect(engine.getStreams).toHaveBeenCalledTimes(1);
  });
});

describe('playback reports with a device profile', () => {
  const MINUTE = 60_000;
  const timed = (
    name: string,
    container: 'mkv' | 'mp4',
    minutes: number,
    type: 'http' | 'live' = 'http'
  ) => ({
    ...stream(name, container),
    type,
    duration: minutes * MINUTE,
  });

  async function report(
    device: string,
    path: string,
    body: Record<string, unknown>
  ) {
    const res = await fetch(`${origin}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-device': device },
      body: JSON.stringify({ PositionTicks: 0, ...body }),
    });
    expect([res.status, await res.text()]).toEqual([204, '']);
  }

  /** Watch history belongs to a saved configuration. */
  async function signUp(device: string) {
    const { uuid } = contexts.get(device)!;
    await getDb().exec(
      sql`INSERT INTO users (uuid, password_hash, config, config_salt)
          VALUES (${uuid}, '', '', '')`
    );
  }

  function sessionRow(device: string) {
    const ctx = contexts.get(device)!;
    return WatchSessionRepository.get(ctx.watch, sessionKeyFor(ctx.client));
  }

  it.each([
    ['its play session and the item id', true, true],
    ['its play session alone', true, false],
    ['the item id alone', false, true],
    ['neither', false, false],
  ])(
    'takes the duration of the version offered first from a report with %s',
    async (_name, session, byItemId) => {
      const { itemId, browser } = setUp({
        mode: 'exclude',
        streams: [timed('a', 'mkv', 10), timed('c', 'mp4', 20)],
      });
      await signUp(browser);
      const info = await playbackInfo(browser, itemId, {
        DeviceProfile: MP4_ONLY,
      });
      const body = {
        ItemId: itemId,
        ...(session && { PlaySessionId: info.PlaySessionId }),
        ...(byItemId && { MediaSourceId: itemId }),
      };
      await report(browser, '/Sessions/Playing', body);

      expect((await sessionRow(browser))?.durationMs).toBe(20 * MINUTE);
    }
  );

  it.each([
    ['live', 'live', 'http', true],
    ['not live', 'http', 'live', false],
  ] as const)(
    'treats reports as %s when the version offered first is',
    async (_name, offeredType, otherType, live) => {
      const { itemId, browser } = setUp({
        mode: 'exclude',
        streams: [
          timed('a', 'mkv', 10, otherType),
          timed('c', 'mp4', 20, offeredType),
        ],
      });
      await signUp(browser);
      const info = await playbackInfo(browser, itemId, {
        DeviceProfile: MP4_ONLY,
      });
      const body = {
        ItemId: itemId,
        MediaSourceId: itemId,
        PlaySessionId: info.PlaySessionId,
      };
      // A progress report opens a missing session only for what isn't live.
      await report(browser, '/Sessions/Playing/Progress', body);
      expect(!!(await sessionRow(browser))).toBe(!live);

      await report(browser, '/Sessions/Playing', body);
      expect((await sessionRow(browser))?.live).toBe(live);
    }
  );

  it('lists the tracks of the version offered first', async () => {
    const speaking = (
      name: string,
      container: 'mkv' | 'mp4',
      language: string
    ) => {
      const s = stream(name, container);
      return {
        ...s,
        parsedFile: { ...s.parsedFile!, languages: [language] },
      };
    };
    const { itemId, browser, engine } = setUp({
      mode: 'exclude',
      streams: [speaking('a', 'mkv', 'French'), speaking('c', 'mp4', 'German')],
    });
    // The session's item is only listed when its meta is found.
    engine.getMeta = async () => ({
      data: { id: 'tt1', type: 'movie', name: 'Title' },
      errors: [],
    });
    await signUp(browser);
    const info = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
    });
    await report(browser, '/Sessions/Playing', {
      ItemId: itemId,
      MediaSourceId: itemId,
      PlaySessionId: info.PlaySessionId,
    });
    const ctx = contexts.get(browser)!;
    const session = await sessionFromRow(
      ctx,
      (await sessionRow(browser))!,
      ctx.profile,
      null,
      { streams: true }
    );

    expect(JSON.stringify(session)).toContain('German');
    expect(JSON.stringify(session)).not.toContain('French');
  });
});
