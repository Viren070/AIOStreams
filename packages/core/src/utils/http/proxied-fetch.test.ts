import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import http from 'node:http';
import net from 'node:net';
import {
  getGlobalDispatcher,
  MockAgent,
  setGlobalDispatcher,
  type Dispatcher,
} from 'undici';
import { config as appConfig, settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { PrivateAddressError } from './private-addresses.js';
import { fetchProxied } from './proxied-fetch.js';

type MutableHttpConfig = {
  -readonly [K in keyof typeof appConfig.http]: (typeof appConfig.http)[K];
};

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

describe('fetchProxied', () => {
  let previousDispatcher: Dispatcher;
  let savedAddonProxy: string[];
  let savedAddonProxyConfig: Record<string, boolean | number>;
  let savedAllowPrivateUrls: boolean;
  let savedUrlMappings: Record<string, string>;

  beforeEach(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();

    previousDispatcher = getGlobalDispatcher();
    savedAddonProxy = [...appConfig.http.addonProxy];
    savedAddonProxyConfig = { ...appConfig.http.addonProxyConfig };
    savedAllowPrivateUrls = appConfig.http.allowPrivateUrls;
    savedUrlMappings = { ...appConfig.http.requestUrlMappings };
  });

  afterEach(() => {
    setGlobalDispatcher(previousDispatcher);
    const httpCfg = appConfig.http as MutableHttpConfig;
    httpCfg.addonProxy = savedAddonProxy;
    httpCfg.addonProxyConfig = savedAddonProxyConfig;
    httpCfg.allowPrivateUrls = savedAllowPrivateUrls;
    httpCfg.requestUrlMappings = savedUrlMappings;
    mock.restoreAll();
  });

  it('routes external requests through ADDON_PROXY and strips sensitive headers across cross-origin redirects (including URL mappings)', async (t) => {
    const target = http.createServer((req, res) => {
      if (req.url === '/start') {
        res.writeHead(302, { location: '/poster.jpg' });
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      res.end(
        JSON.stringify({
          host: req.headers.host,
          path: req.url,
          inm: req.headers['if-none-match'] ?? null,
          auth: req.headers['authorization'] ?? null,
        })
      );
    });
    const targetPort = await listen(target);
    t.after(() => closeServer(target));

    const tunneled: string[] = [];
    const proxy = http.createServer();
    proxy.on('connect', (req, clientSocket, head) => {
      tunneled.push(req.url ?? '');
      const upstream = net.connect(targetPort, '127.0.0.1', () => {
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
      });
    });
    const proxyPort = await listen(proxy);
    t.after(() => closeServer(proxy));

    const httpCfg = appConfig.http as MutableHttpConfig;
    httpCfg.addonProxy = [`http://127.0.0.1:${proxyPort}`];
    httpCfg.addonProxyConfig = {};
    httpCfg.allowPrivateUrls = false;
    // Chained mapping: A -> B on initial request, B -> C on relative redirect from B.
    httpCfg.requestUrlMappings = {
      'http://origin-a.example': 'http://origin-b.example',
      'http://origin-b.example': 'http://origin-c.example',
    };

    const res = await fetchProxied('http://user:pass@origin-a.example/start', {
      headers: { 'if-none-match': '"v1"' },
    });
    assert.equal(res.status, 200);
    const payload = JSON.parse(await res.text());
    assert.equal(payload.path, '/poster.jpg');
    assert.equal(payload.inm, null);
    assert.equal(payload.auth, null);
    assert.deepEqual(tunneled, ['origin-b.example:80', 'origin-c.example:80']);
  });

  it('refuses SSRF redirects to private addresses even when ADDON_PROXY is enabled', async () => {
    const agent = new MockAgent();
    agent.disableNetConnect();
    setGlobalDispatcher(agent);
    agent
      .get('https://public.example')
      .intercept({ path: '/evil-poster.jpg', method: 'GET' })
      .reply(302, '', {
        headers: { location: 'http://127.0.0.1:9696/api/v1/indexer' },
      });

    const httpCfg = appConfig.http as MutableHttpConfig;
    httpCfg.addonProxy = ['http://127.0.0.1:1080'];
    httpCfg.addonProxyConfig = { 'public.example': false, '*': true };
    httpCfg.allowPrivateUrls = false;

    await assert.rejects(
      fetchProxied('https://public.example/evil-poster.jpg'),
      PrivateAddressError
    );
    await agent.close();
  });

  it('aborts promptly when signal cancels a stalled DNS SSRF preflight', async () => {
    const httpCfg = appConfig.http as MutableHttpConfig;
    httpCfg.allowPrivateUrls = false;

    mock.method(dns, 'lookup', () => {
      // Intentionally never invokes callback to simulate stalled resolver.
    });

    const controller = new AbortController();
    const pending = fetchProxied('https://stalled-dns.example/poster.jpg', {
      signal: controller.signal,
    });
    controller.abort();

    await assert.rejects(pending, (err: unknown) => {
      return err instanceof Error && err.name === 'AbortError';
    });
  });
});
