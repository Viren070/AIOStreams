import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

import {
  closeDb,
  encodeItemId,
  initDb,
  initialiseConfig,
  type DeviceCapabilitiesMode,
  type ParsedStream,
} from '@aiostreams/core';
import router from './playback.js';
import { resolvePlayback } from './resolve.js';
import type { JellyfinRequestContext } from './context.js';

const MP4_ONLY = {
  DirectPlayProfiles: [
    { Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac' },
  ],
};

function stream(name: string, container: 'mkv' | 'mp4'): ParsedStream {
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
    const { itemId, descriptor, browser } = setUp({
      mode: 'exclude',
      streams: mixed(),
    });
    const info = await playbackInfo(browser, itemId, {
      DeviceProfile: MP4_ONLY,
    });
    await resolvePlayback(contexts.get(browser)!, descriptor, { force: true });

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
