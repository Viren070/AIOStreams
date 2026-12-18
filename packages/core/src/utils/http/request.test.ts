import { after, before, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { makeRequest } from './index.js';

describe('makeRequest with a caller signal', () => {
  // Answers /ok and leaves every other request hanging.
  let server: Server;
  let base: string;
  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    server = createServer((req, res) => {
      if (req.url === '/ok') res.end('ok');
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  test('still times out', { timeout: 2000 }, async () => {
    const controller = new AbortController();
    await assert.rejects(
      makeRequest(`${base}/hang`, { timeout: 50, signal: controller.signal }),
      { name: 'TimeoutError' }
    );
    assert.equal(controller.signal.aborted, false);
  });

  test('aborts when the caller aborts', { timeout: 2000 }, async () => {
    const controller = new AbortController();
    const pending = makeRequest(`${base}/hang`, {
      timeout: 10_000,
      signal: controller.signal,
    });
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
  });

  test('leaves the caller in charge with a timeout of 0', async () => {
    const controller = new AbortController();
    const response = await makeRequest(`${base}/ok`, {
      timeout: 0,
      signal: controller.signal,
    });
    assert.equal(await response.text(), 'ok');
  });
});
