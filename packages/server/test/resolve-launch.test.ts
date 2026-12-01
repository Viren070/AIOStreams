import {
  decodeItemId,
  flushPendingIds,
  identityFor,
  JellyfinRepository,
  WatchStateRepository,
  type ContentDescriptor,
  type JellyfinItem,
  type ParsedMeta,
  type WatchStateRow,
} from '@aiostreams/core';
import express from 'express';
import { once } from 'node:events';
import type { Server } from 'node:http';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  jellyfinContext,
  type JellyfinRequestContext,
} from '../src/routes/jellyfin/context.js';
import { itemFromDescriptor } from '../src/routes/jellyfin/items.js';
import { playTargetFor } from '../src/routes/jellyfin/resolve.js';
import webRouter from '../src/routes/jellyfin/web.js';

const endpoint = '/AIOStreams/ResolveLaunch';
const watch = { uuid: 'config', profile: 'profile' };
const getMeta =
  vi.fn<(type: string, id: string) => Promise<{ data: ParsedMeta | null }>>();

let ctx: JellyfinRequestContext;
let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    switch (req.get('X-Test-Credential')) {
      case 'session':
        req.jf = { ...ctx, metas: new Map() };
        next();
        return;
      case 'api-key':
        req.jf = {
          ...ctx,
          apiKey: { id: 'test-key' },
        } as JellyfinRequestContext;
        next();
        return;
      default:
        void jellyfinContext(req, res, next);
    }
  });
  app.use(webRouter);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('No test server address');
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  server.close();
  await once(server, 'close');
});

afterEach(async () => {
  await flushPendingIds();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(JellyfinRepository, 'rememberIds').mockResolvedValue(undefined);
  vi.spyOn(WatchStateRepository, 'getSpellings').mockResolvedValue([]);
  getMeta.mockResolvedValue({ data: null });
  ctx = {
    watch,
    build: {
      serverId: 'server',
      userId: 'user',
      uuid: watch.uuid,
      listVersions: false,
      markUnaired: false,
    },
    engine: async () => ({ getMeta }),
    metas: new Map(),
    scope: () => 'test',
    apiKey: null,
  } as unknown as JellyfinRequestContext;
});

function post(body: unknown, credential = 'session'): Promise<Response> {
  return fetch(`${base}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Test-Credential': credential,
    },
    body: JSON.stringify(body),
  });
}

function metadata(data: ParsedMeta) {
  getMeta.mockResolvedValue({ data });
}

describe('exact launch endpoint', () => {
  it('requires a signed-in profile', async () => {
    const body = { type: 'movie', metaId: 'tt1234567' };
    expect((await post(body, '')).status).toBe(401);
    expect((await post(body, 'api-key')).status).toBe(403);
    expect(getMeta).not.toHaveBeenCalled();
  });

  it.each([
    {
      selection: 'the title ID when the metadata has no default',
      videoId: undefined,
      defaultVideoId: undefined,
      videos: undefined,
    },
    {
      selection: 'a listed default with a different ID',
      videoId: undefined,
      defaultVideoId: 'tmdb:23456',
      videos: [{ id: 'tmdb:23456' }],
    },
    {
      selection: 'an unlisted default when the link repeats the title ID',
      videoId: 'tmdb:12345',
      defaultVideoId: 'tmdb:34567',
      videos: undefined,
    },
  ])(
    'uses ordinary movie playback for $selection',
    async ({ videoId, defaultVideoId, videos }) => {
      const metaId = 'tmdb:12345';
      const descriptor = { k: 'movie', t: 'movie', i: metaId } as const;
      metadata({
        type: 'movie',
        id: metaId,
        name: 'The movie',
        videos,
        behaviorHints: { defaultVideoId },
      });

      const response = await post({ type: 'movie', metaId, videoId });
      expect(response.status).toBe(200);
      const item = (await response.json()) as JellyfinItem;
      expect(item).toMatchObject({ Type: 'Movie', Name: 'The movie' });
      expect(item).not.toHaveProperty('_aio');
      expect(await decodeItemId(item.Id)).toEqual({
        kind: 'descriptor',
        descriptor,
      });
      expect(getMeta).toHaveBeenCalledExactlyOnceWith('movie', metaId);

      expect(await itemFromDescriptor(ctx, descriptor)).toMatchObject({
        Id: item.Id,
        Type: 'Movie',
      });
      expect(await playTargetFor(ctx, descriptor)).toMatchObject({
        type: 'movie',
        videoId: defaultVideoId ?? metaId,
      });
    }
  );

  it.each<[string, Partial<ParsedMeta>]>([
    ['explicit collection', { collection: {} }],
    [
      'multiple videos',
      { videos: [{ id: 'tmdb:23456' }, { id: 'tmdb:34567' }] },
    ],
    [
      'duplicate default video rows',
      {
        behaviorHints: { defaultVideoId: 'tmdb:23456' },
        videos: [{ id: 'tmdb:23456' }, { id: 'tmdb:23456' }],
      },
    ],
  ])(
    'rejects %s classified as a BoxSet in ordinary details',
    async (_case, fields) => {
      const metaId = 'tmdb:12345';
      metadata({ ...fields, type: 'movie', id: metaId });

      expect(
        await itemFromDescriptor(ctx, { k: 'movie', t: 'movie', i: metaId })
      ).toMatchObject({ Type: 'BoxSet' });
      expect((await post({ type: 'movie', metaId })).status).toBe(404);
      expect(JellyfinRepository.rememberIds).not.toHaveBeenCalled();
    }
  );

  it('preserves the mixed episode ID, the supplied parent, and the profile resume point', async () => {
    const type = 'series';
    const metaId = 'tt2345678';
    const videoId = 'kitsu:1234:7';
    const episode: ContentDescriptor = {
      k: 'episode',
      t: type,
      i: metaId,
      v: videoId,
      s: 4,
      e: 3,
    };
    const resumeMs = 60_000;
    const row: WatchStateRow = {
      ...identityFor({
        kind: 'episode',
        type,
        baseId: metaId,
        videoId,
        season: 4,
        episode: 3,
      }),
      ...watch,
      positionMs: resumeMs,
      durationMs: 120_000,
      played: false,
      playCount: 0,
      favorite: false,
      favoriteSinkId: null,
      favoriteAt: null,
      dropped: false,
      droppedSinkId: null,
      droppedAt: null,
      rating: null,
      ratingSinkId: null,
      ratingAt: null,
      likes: null,
      lastPlayedAt: null,
      updatedAt: 0,
      origin: 'local',
      sinkId: null,
      externalAt: null,
      snapshot: null,
      sortAt: 0,
    };
    vi.mocked(WatchStateRepository.getSpellings).mockResolvedValue([row]);
    metadata({
      type,
      id: metaId,
      name: 'The series',
      videos: [
        { id: `${metaId}:4:3`, season: 4, episode: 3, title: 'Other video' },
        { id: videoId, season: 4, episode: 3, title: 'Exact video' },
      ],
    });

    const response = await post({ type, metaId, videoId });
    expect(response.status).toBe(200);
    const item = (await response.json()) as JellyfinItem;
    expect(item).toMatchObject({
      Type: 'Episode',
      Name: 'Exact video',
      ParentIndexNumber: 4,
      IndexNumber: 3,
      UserData: { PlaybackPositionTicks: resumeMs * 10_000 },
    });
    expect(WatchStateRepository.getSpellings).toHaveBeenCalledWith(
      watch,
      expect.arrayContaining([row.itemKey])
    );
    expect(JellyfinRepository.rememberIds).toHaveBeenCalledWith([
      { id: item.Id, payload: episode },
    ]);
    expect(await decodeItemId(item.Id)).toEqual({
      kind: 'descriptor',
      descriptor: episode,
    });
    expect(getMeta).toHaveBeenCalledExactlyOnceWith(type, metaId);
    expect(await playTargetFor(ctx, episode)).toMatchObject({ type, videoId });
  });

  it('accepts an anime entry with an exact, unnumbered episode', async () => {
    const metaId = 'kitsu:123';
    const videoId = `${metaId}:2`;
    metadata({
      type: 'anime',
      id: metaId,
      videos: [{ id: videoId, title: 'Exact anime video' }],
    });
    const response = await post({ type: 'anime', metaId, videoId });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      Type: 'Episode',
      Name: 'Exact anime video',
    });
    expect(getMeta).toHaveBeenCalledExactlyOnceWith('anime', metaId);
  });

  it('preserves internal spaces in the parent and video IDs', async () => {
    const type = 'series';
    const metaId = 'local:my series';
    const videoId = 'local:my  episode';
    metadata({ type, id: metaId, videos: [{ id: videoId }] });

    const response = await post({ type, metaId, videoId });
    expect(response.status).toBe(200);
    const item = (await response.json()) as JellyfinItem;
    expect(await decodeItemId(item.Id)).toMatchObject({
      kind: 'descriptor',
      descriptor: { k: 'episode', t: type, i: metaId, v: videoId },
    });
    expect(getMeta).toHaveBeenCalledExactlyOnceWith(type, metaId);
  });

  it.each([
    { type: 'series', metaId: 'tt1234567' },
    { type: 'movie', metaId: 'tt1234567', videoId: 'tt2345678' },
    { type: 'tv', metaId: 'tt1234567' },
    { type: 'movie', metaId: '' },
    { type: 'movie', metaId: ' tt1234567' },
    { type: 'movie', metaId: 'tt1234567 ' },
    { type: 'movie', metaId: 'tt1234567|tt2345678' },
    { type: 'movie', metaId: 'local:my\ttitle' },
    { type: 'series', metaId: 'tt1234567', videoId: 'local:my\u0000episode' },
    { type: 'series', metaId: 'tt1234567', videoId: 'local:episode\u00a0' },
    { type: 'series', metaId: 'tt1234567', videoId: 'local:\ud800episode' },
  ])(
    'rejects an invalid target before fetching metadata (%j)',
    async (body) => {
      expect((await post(body)).status).toBe(400);
      expect(getMeta).not.toHaveBeenCalled();
    }
  );

  it('rejects unavailable movie metadata', async () => {
    expect((await post({ type: 'movie', metaId: 'tt1234567' })).status).toBe(
      404
    );
  });

  it.each<[string, ParsedMeta]>([
    [
      'another parent',
      { type: 'series', id: 'tt2345678', videos: [{ id: 'kitsu:123:4' }] },
    ],
    [
      'another type',
      { type: 'anime', id: 'tt1234567', videos: [{ id: 'kitsu:123:4' }] },
    ],
    [
      'a default hint without a listed video',
      {
        type: 'series',
        id: 'tt1234567',
        behaviorHints: { defaultVideoId: 'kitsu:123:4' },
      },
    ],
    [
      'another episode ID with the same number',
      {
        type: 'series',
        id: 'tt1234567',
        videos: [{ id: 'tt1234567:1:4', season: 1, episode: 4 }],
      },
    ],
  ])('rejects %s', async (_case, meta) => {
    metadata(meta);
    expect(
      (
        await post({
          type: 'series',
          metaId: 'tt1234567',
          videoId: 'kitsu:123:4',
        })
      ).status
    ).toBe(404);
    expect(getMeta).toHaveBeenCalledExactlyOnceWith('series', 'tt1234567');
  });

  it('rejects duplicate rows for the exact video', async () => {
    const metaId = 'tt1234567';
    const videoId = 'kitsu:123:4';
    metadata({
      type: 'series',
      id: metaId,
      videos: [{ id: videoId }, { id: videoId, season: 2 }],
    });
    expect((await post({ type: 'series', metaId, videoId })).status).toBe(409);
    expect(JellyfinRepository.rememberIds).not.toHaveBeenCalled();
  });
});
