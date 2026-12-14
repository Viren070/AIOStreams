import { expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import {
  AIOStreams,
  validateConfigAndInitialise,
  type AIOStreamsOptions,
  type UserData,
} from '@aiostreams/core';
import {
  getRequestEngine,
  userDataMiddleware,
} from '../src/middlewares/userData.js';

const release = vi.hoisted(() => vi.fn());

vi.mock('../src/utils/syncUserData.js', () => ({
  syncUserDataUrls: async (data: UserData) => data,
}));
vi.mock('@aiostreams/core', () => ({
  AIOStreams: class {
    constructor(
      public data: UserData,
      public options?: AIOStreamsOptions
    ) {}
    async initialise() {
      return this;
    }
  },
  UserRepository: {
    getUserForRequest: async () => ({ status: 'ok', userData: {} }),
  },
  constants: { RESOURCES: ['stream'] },
  createLogger: () => ({}),
  withSyncRequest: (run: (release: () => void) => unknown) => run(release),
  validateConfigAndInitialise: vi.fn(),
  isConfigUuid: () => true,
  activateVariants: async (userData: UserData) => ({ userData, applied: [] }),
  recordClientAgent: vi.fn(),
  resolveVariantSelector: () => ({ ids: [] }),
  VARIANT_PATH_PARAM: 'variant',
  VARIANT_QUERY_PARAM: 'v',
}));

const config = {} as UserData;
const saved = new AIOStreams(config);

it('reuses the validated engine when options match and releases lists on close', async () => {
  vi.mocked(validateConfigAndInitialise).mockResolvedValue({
    config,
    engine: saved,
    options: { skipFailedAddons: true },
  });
  const req = {
    params: { uuid: 'user', encryptedPassword: 'password' },
    headers: {},
    query: {},
    path: '/stream/movie/tt1234567.json',
  } as Request;
  const res = new EventEmitter() as unknown as Response;
  const next = vi.fn();
  await userDataMiddleware(req, res, next);
  expect(next).toHaveBeenCalledWith();
  expect(await getRequestEngine(req)).toBe(saved);
  expect(await getRequestEngine(req, { skipFailedAddons: true })).toBe(saved);
  const options = { bypassManifestCache: true };
  const engine = await getRequestEngine(req, options);
  expect(engine).not.toBe(saved);
  expect(engine).toMatchObject({ data: config, options });
  expect(release).not.toHaveBeenCalled();
  res.emit('close');
  expect(release).toHaveBeenCalledOnce();
});
