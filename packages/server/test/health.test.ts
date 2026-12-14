import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import health from '../src/routes/api/health.js';
import { errorMiddleware } from '../src/middlewares/errors.js';

const { ping, getDb } = vi.hoisted(() => {
  const ping = vi.fn<() => Promise<void>>();
  return { ping, getDb: vi.fn(() => ({ ping })) };
});
vi.mock('@aiostreams/core', () => ({
  getDb,
  createLogger: () => ({ warn: vi.fn(), error: vi.fn() }),
  constants: { ErrorCode: { DATABASE_ERROR: 'DATABASE_ERROR' } },
  APIError: class extends Error {
    constructor(
      public code: string,
      public statusCode: number
    ) {
      super(code);
    }
  },
}));

const app = express();
app.use('/api/v1/health', health);
app.use(errorMiddleware);
const server = app.listen(0, '127.0.0.1');
let port: string;
const probe = () => fetch(`http://127.0.0.1:${port}/api/v1/health`);

beforeAll(async () => {
  if (!server.listening) await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP');
  port = String(address.port);
});
afterAll(() => {
  server.close();
  vi.restoreAllMocks();
});

it('lets the Docker probe check liveness without the database', async () => {
  const script = new URL('../../../scripts/healthcheck.js', import.meta.url);
  await promisify(execFile)(process.execPath, [fileURLToPath(script)], {
    env: { ...process.env, PORT: port },
  });
  expect(getDb).not.toHaveBeenCalled();
});

it('shares one ping and reports 503 when the database fails or stalls', async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const pending = Promise.withResolvers<void>();
  ping.mockReturnValueOnce(pending.promise);
  const requests = [probe(), probe()];
  await vi.waitFor(() => expect(ping).toHaveBeenCalledTimes(1));
  pending.resolve();
  expect((await Promise.all(requests)).map((r) => r.status)).toEqual([
    200, 200,
  ]);
  expect(ping).toHaveBeenCalledTimes(1);

  now += 3000;
  ping.mockRejectedValueOnce(new Error('database down'));
  const failed = await probe();
  expect(failed.status).toBe(503);
  expect((await failed.json()).error.code).toBe('DATABASE_ERROR');
  ping.mockReturnValueOnce(new Promise(() => {}));
  expect((await probe()).status).toBe(503);
  expect(ping).toHaveBeenCalledTimes(3);
}, 10_000);
