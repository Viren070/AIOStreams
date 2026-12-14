import express from 'express';
import { expect, it, vi } from 'vitest';
import { AIOStreams, type UserData } from '@aiostreams/core';
import stream from '../src/routes/stremio/stream.js';

vi.mock('@aiostreams/core', () => ({
  AIOStreams: vi.fn(),
  config: { api: { provideStreamData: false } },
  constants: { RESOURCES: [] },
  StremioTransformer: class {
    transformStreams = () => ({ streams: [] });
  },
  track: vi.fn(),
  anonymizeIp: vi.fn(),
  createLogger: () => ({}),
}));

it('serves streams from the validated engine', async () => {
  const engine = {
    shouldStopAutoPlay: () => false,
    getStreams: vi.fn(() => ({ data: { streams: [] } })),
    getStreamContext: () => ({ toFormatterContext: () => ({}) }),
  };
  const app = express();
  app.use((req, _res, next) => {
    req.userData = {} as UserData;
    req.validatedEngine = {
      config: req.userData,
      engine: engine as unknown as AIOStreams,
      options: {},
    };
    next();
  });
  app.use('/stream', stream);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const response = await fetch(
    `http://127.0.0.1:${port}/stream/movie/tt1234567.json`
  );
  server.close();
  expect(response.status).toBe(200);
  expect(AIOStreams).not.toHaveBeenCalled();
  expect(engine.getStreams).toHaveBeenCalledOnce();
});
