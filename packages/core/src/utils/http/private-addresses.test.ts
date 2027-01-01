import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import http from 'node:http';
import net from 'node:net';
import {
  Agent,
  EnvHttpProxyAgent,
  getGlobalDispatcher,
  setGlobalDispatcher,
  type Dispatcher,
} from 'undici';
import { config as appConfig, settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import {
  createGuardedDispatcher,
  installPrivateAddressGuard,
  PrivateAddressError,
  shouldUseEnvProxy,
} from './private-addresses.js';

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

describe('private-addresses env proxy preservation and SSRF guard', () => {
  let previousDispatcher: Dispatcher;
  let savedEnv: Record<string, string | undefined>;
  let savedAllowPrivateUrls: boolean;
  let savedInternalUrl: string;

  beforeEach(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();

    previousDispatcher = getGlobalDispatcher();
    savedAllowPrivateUrls = appConfig.http.allowPrivateUrls;
    savedInternalUrl = appConfig.bootstrap.internalUrl;
    savedEnv = {
      HTTP_PROXY: process.env.HTTP_PROXY,
      HTTPS_PROXY: process.env.HTTPS_PROXY,
      http_proxy: process.env.http_proxy,
      https_proxy: process.env.https_proxy,
      NO_PROXY: process.env.NO_PROXY,
      no_proxy: process.env.no_proxy,
      NODE_OPTIONS: process.env.NODE_OPTIONS,
      NODE_USE_ENV_PROXY: process.env.NODE_USE_ENV_PROXY,
    };
  });

  afterEach(async () => {
    const installed = getGlobalDispatcher();
    setGlobalDispatcher(previousDispatcher);
    if (installed !== previousDispatcher) {
      await installed.close().catch(() => {});
    }
    (appConfig.http as MutableHttpConfig).allowPrivateUrls =
      savedAllowPrivateUrls;
    (appConfig.bootstrap as { internalUrl: string }).internalUrl =
      savedInternalUrl;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    mock.restoreAll();
  });

  it('detects env proxy mode only when both proxy vars and Node env-proxy opt-in are active', () => {
    const plainAgent = new Agent();
    assert.equal(
      shouldUseEnvProxy(
        plainAgent,
        { HTTP_PROXY: 'http://127.0.0.1:8080' },
        []
      ),
      false
    );
    assert.equal(
      shouldUseEnvProxy(
        plainAgent,
        { HTTP_PROXY: 'http://127.0.0.1:8080', NODE_USE_ENV_PROXY: '1' },
        []
      ),
      true
    );
    assert.equal(
      shouldUseEnvProxy(
        plainAgent,
        {
          HTTPS_PROXY: 'http://127.0.0.1:8080',
          NODE_OPTIONS: '--max-old-space-size=512 --use-env-proxy',
        },
        []
      ),
      true
    );
    const envAgent = new EnvHttpProxyAgent({
      httpProxy: 'http://127.0.0.1:8080',
    });
    assert.equal(
      shouldUseEnvProxy(envAgent, { HTTP_PROXY: 'http://127.0.0.1:8080' }, []),
      true
    );
    void plainAgent.close();
    void envAgent.close();
  });

  it('routes external hosts via HTTP_PROXY, keeps INTERNAL_URL direct without NO_PROXY, and blocks SSRF hostnames & IPs', async (t) => {
    const target = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(`proxied:${req.url}`);
    });
    const targetPort = await listen(target);
    t.after(() => closeServer(target));

    const internalSrv = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(`internal:${req.url}`);
    });
    const internalPort = await listen(internalSrv);
    t.after(() => closeServer(internalSrv));

    const connectedHosts: string[] = [];
    const proxy = http.createServer();
    proxy.on('connect', (req, clientSocket, head) => {
      connectedHosts.push(req.url ?? '');
      const upstream = net.connect(targetPort, '127.0.0.1', () => {
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
      });
    });
    const proxyPort = await listen(proxy);
    t.after(() => closeServer(proxy));

    // Clear all inherited proxy vars (including lowercase http_proxy) before setting test proxy.
    delete process.env.http_proxy;
    delete process.env.https_proxy;
    delete process.env.HTTPS_PROXY;
    delete process.env.NO_PROXY;
    delete process.env.no_proxy;
    process.env.HTTP_PROXY = `http://127.0.0.1:${proxyPort}`;
    process.env.NODE_USE_ENV_PROXY = '1';

    (appConfig.bootstrap as { internalUrl: string }).internalUrl =
      `http://127.0.0.1:${internalPort}`;
    // Refresh settingsStore so exemptDestinations picks up the test internalUrl.
    await settingsStore.initialise();
    (appConfig.http as MutableHttpConfig).allowPrivateUrls = false;

    const origLookup = dns.lookup;
    mock.method(
      dns,
      'lookup',
      (
        hostname: string,
        options: unknown,
        cb?: (...args: unknown[]) => void
      ) => {
        const callback =
          typeof options === 'function'
            ? (options as (...args: unknown[]) => void)
            : cb!;
        if (hostname === 'rebind-private.example') {
          callback(null, [{ address: '10.0.0.42', family: 4 }]);
          return;
        }
        return (origLookup as (...args: unknown[]) => unknown)(
          hostname,
          options,
          cb
        );
      }
    );

    installPrivateAddressGuard();

    // 1. External request is tunneled through HTTP_PROXY.
    const okRes = await globalThis.fetch(
      'http://public-images.example/img.jpg'
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), 'proxied:/img.jpg');
    assert.deepEqual(connectedHosts, ['public-images.example:80']);

    // 2. Exempt INTERNAL_URL bypasses HTTP_PROXY directly even when NO_PROXY is unset.
    const internalRes = await globalThis.fetch(
      `http://127.0.0.1:${internalPort}/builtins/prowlarr`
    );
    assert.equal(internalRes.status, 200);
    assert.equal(await internalRes.text(), 'internal:/builtins/prowlarr');
    assert.deepEqual(connectedHosts, ['public-images.example:80']);

    // 3. Literal private IPs, localhost, and DNS names resolving to private IPs are blocked.
    await assert.rejects(
      globalThis.fetch('http://169.254.169.254/latest/meta-data/'),
      (err: unknown) =>
        err instanceof Error && err.cause instanceof PrivateAddressError
    );
    await assert.rejects(
      globalThis.fetch('http://localhost:9999/internal'),
      (err: unknown) =>
        err instanceof Error && err.cause instanceof PrivateAddressError
    );
    await assert.rejects(
      globalThis.fetch('http://rebind-private.example/secret'),
      (err: unknown) =>
        err instanceof Error && err.cause instanceof PrivateAddressError
    );
    assert.deepEqual(connectedHosts, ['public-images.example:80']);
  });

  it('bypasses HTTP_PROXY for IPv4-mapped IPv6 loopback and forwards close errors to callbacks', async (t) => {
    const dualStack = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(`loopback:${req.url}`);
    });
    const dualPort = await new Promise<number>((resolve, reject) => {
      dualStack.once('error', reject);
      dualStack.listen(0, '::', () => {
        const addr = dualStack.address();
        resolve(typeof addr === 'object' && addr ? addr.port : 0);
      });
    });
    t.after(() => closeServer(dualStack));

    const connectedHosts: string[] = [];
    const proxy = http.createServer();
    proxy.on('connect', (req, clientSocket) => {
      connectedHosts.push(req.url ?? '');
      clientSocket.destroy();
    });
    const proxyPort = await listen(proxy);
    t.after(() => closeServer(proxy));

    delete process.env.http_proxy;
    delete process.env.https_proxy;
    delete process.env.HTTPS_PROXY;
    delete process.env.NO_PROXY;
    delete process.env.no_proxy;
    process.env.HTTP_PROXY = `http://127.0.0.1:${proxyPort}`;
    process.env.NODE_USE_ENV_PROXY = '1';
    (appConfig.http as MutableHttpConfig).allowPrivateUrls = true;

    const dispatcher = createGuardedDispatcher(true);
    setGlobalDispatcher(dispatcher);

    const res = await globalThis.fetch(
      `http://[::ffff:127.0.0.1]:${dualPort}/ping`
    );
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'loopback:/ping');
    assert.deepEqual(connectedHosts, []);

    await dispatcher.destroy();
    const closeErr = await new Promise<unknown>((resolve) => {
      (dispatcher.close as (cb: (err?: Error | null) => void) => void)((err) =>
        resolve(err)
      );
    });
    assert.ok(closeErr instanceof Error);
  });
});
