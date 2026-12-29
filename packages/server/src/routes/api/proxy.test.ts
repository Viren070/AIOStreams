import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Synthetic values only. The environment is set before @aiostreams/core
// loads its config (it is imported inside beforeAll).
const USER = 'proxyuser';
const PASS = 'synthetic-pass-6f1c';
const SAB_USER = 'sabuser';
const SAB_PASS = 'synthetic-sab-pass-2b7d';
const INDEXER_KEY = 'synthetic0indexer0key0123456789ab';
const NZB_DOC =
  '<?xml version="1.0"?><nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><file subject="synthetic"/></nzb>';

type Core = typeof import('@aiostreams/core');
type Reply = {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
};

let core: Core;
// Express's listen() types come from a second @types/node; stay structural.
let appServer: {
  address(): string | AddressInfo | null;
  close(): unknown;
};
let indexer: http.Server;
let other: http.Server;
let tmp: string;
const indexerHits: string[] = [];
const otherHits: string[] = [];

const listen = (server: http.Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve((server.address() as AddressInfo).port)
    )
  );

/** node:http rather than fetch, so the private-address guard (installed on
 * undici's global dispatcher) does not apply to the test client itself. */
function send(
  method: string,
  pathAndQuery: string,
  opts: { headers?: http.OutgoingHttpHeaders; body?: string } = {}
): Promise<Reply> {
  const { port } = appServer.address() as AddressInfo;
  return new Promise((resolve, reject) => {
    // Node frames no body on DELETE unless the length is stated.
    const headers = {
      ...opts.headers,
      ...(opts.body === undefined
        ? {}
        : { 'content-length': Buffer.byteLength(opts.body) }),
    };
    const req = http.request(
      { host: '127.0.0.1', port, method, path: pathAndQuery, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          })
        );
      }
    );
    req.on('error', reject);
    req.end(opts.body);
  });
}

const get = (token: string, suffix = '/release.nzb') =>
  send('GET', `/api/v1/proxy/${token}${suffix}`);

const tokenOf = (url: string) =>
  new URL(url).pathname.split('/proxy/')[1].split('/')[0];

/** A link as proxyNzbs hands it to a debrid service. */
async function mint(dest: string, type: 'nzb' | 'stream' = 'nzb') {
  const proxy = new core.BuiltinProxy({
    id: core.constants.BUILTIN_SERVICE,
    enabled: true,
    url: 'http://localhost:3000',
    credentials: `${USER}:${PASS}`,
  } as never);
  const urls = await proxy.generateUrls(
    [{ url: dest, filename: 'release.nzb', type }],
    false
  );
  return tokenOf((urls as string[])[0]);
}

/** The full sealed link, not just its token, as a service receives it. */
async function mintUrl(dest: string, type: 'nzb' | 'stream' = 'nzb') {
  const proxy = new core.BuiltinProxy({
    id: core.constants.BUILTIN_SERVICE,
    enabled: true,
    url: 'http://localhost:3000',
    credentials: `${USER}:${PASS}`,
  } as never);
  const urls = await proxy.generateUrls(
    [{ url: dest, filename: 'release.nzb', type }],
    false
  );
  return (urls as string[])[0];
}

/** A token sealed by the server for credentials that mint() would refuse. */
const sealFor = (username: string, password: string, dest: string) =>
  core.sealProxyToken(
    JSON.stringify({ username, password }),
    JSON.stringify({ url: dest, type: 'nzb' })
  );

const legacyU = (dest: string, prefix = 'u', extra = '') =>
  `${prefix}.${core.toUrlSafeBase64(JSON.stringify({ username: USER, password: PASS }))}.${core.toUrlSafeBase64(JSON.stringify({ url: dest, type: 'stream' }))}${extra}`;

let indexerUrl: (p: string) => string;
let otherUrl: (p: string) => string;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-proxy-test-'));
  indexer = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    indexerHits.push(`${req.method} ${req.url}`);
    if (req.url?.startsWith('/redir-same')) {
      res.writeHead(302, { location: '/getnzb/after-redirect.nzb' });
      return void res.end();
    }
    if (req.url?.startsWith('/redir-other')) {
      res.writeHead(302, { location: otherUrl('/secret') });
      return void res.end();
    }
    if (req.url?.startsWith('/err500')) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      return void res.end('indexer failure');
    }
    if (req.url?.startsWith('/drop')) {
      // A dead upstream: the connection resets before any response is sent.
      return void req.socket.destroy();
    }
    res.writeHead(200, { 'content-type': 'application/x-nzb' });
    res.end(req.method === 'HEAD' ? undefined : NZB_DOC);
  });
  other = http.createServer((req, res) => {
    otherHits.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('OTHER-SERVICE-SECRET');
  });
  const indexerPort = await listen(indexer);
  const otherPort = await listen(other);
  indexerUrl = (p) => `http://127.0.0.1:${indexerPort}${p}`;
  otherUrl = (p) => `http://127.0.0.1:${otherPort}${p}`;

  Object.assign(process.env, {
    NODE_ENV: 'test',
    LOG_LEVEL: 'fatal',
    SECRET_KEY: 'ab'.repeat(32),
    BASE_URL: 'http://localhost:3000',
    AIOSTREAMS_AUTH: `${USER}:${PASS},${SAB_USER}:${SAB_PASS}`,
    AIOSTREAMS_AUTH_PERMISSIONS: `${USER}=proxy,${SAB_USER}=sabnzbd`,
    DATABASE_URI: `sqlite://${path.join(tmp, 'test.sqlite')}`,
    DISK_CACHE_DIR: path.join(tmp, 'cache'),
    // The grab-cache assertion needs a cache, whatever the environment or a
    // local .env sets.
    PROXY_NZB_CACHE_BYTES: String(1024 * 1024),
    PROXY_NZB_DISK_CACHE_BYTES: '0',
    // Private addresses refused, except what the operator configured: the
    // "indexer" stands in for a configured/public one, "other" for a service
    // that must stay unreachable.
    ALLOW_PRIVATE_URLS: 'false',
    INTERNAL_URL: indexerUrl(''),
  });
  core = await import('@aiostreams/core');
  await core.initDb(process.env.DATABASE_URI!);
  await core.initialiseConfig();
  core.installPrivateAddressGuard();

  const express = (await import('express')).default;
  const { default: router } = await import('./proxy.js');
  const { errorMiddleware } = await import('../../middlewares/errors.js');
  const app = express();
  app.use('/api/v1/proxy', router);
  app.use(errorMiddleware);
  appServer = await new Promise<typeof appServer>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
});

afterAll(async () => {
  for (const s of [appServer, indexer, other]) s?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('a sealed NZB link, fetched like an external service would', () => {
  it('serves the NZB with a no-store policy', async () => {
    const token = await mint(indexerUrl(`/getnzb/a.nzb&r=${INDEXER_KEY}`));
    const res = await get(token);
    expect(res.status).toBe(200);
    expect(res.text).toBe(NZB_DOC);
    expect(res.headers['content-type']).toBe('application/x-nzb');
    expect(res.headers['content-length']).toBe(String(NZB_DOC.length));
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['content-disposition']).toContain('release.nzb');
  });

  it('keeps no-store even when the token carries its own Cache-Control', async () => {
    const token = core.sealProxyToken(
      JSON.stringify({ username: USER, password: PASS }),
      JSON.stringify({
        url: indexerUrl('/getnzb/cached.nzb'),
        type: 'nzb',
        responseHeaders: { 'cache-control': 'public, max-age=3600' },
      })
    );
    const res = await get(token);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('answers HEAD with the same headers and no body', async () => {
    const token = await mint(indexerUrl(`/getnzb/head.nzb&r=${INDEXER_KEY}`));
    const res = await send('HEAD', `/api/v1/proxy/${token}/release.nzb`);
    expect(res.status).toBe(200);
    expect(res.text).toBe('');
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('needs no cookie, credential or special header from the fetcher', async () => {
    const token = await mint(indexerUrl('/getnzb/plain.nzb'));
    const res = await send('GET', `/api/v1/proxy/${token}/release.nzb`, {
      headers: { 'user-agent': 'external-fetcher/1.0', accept: '*/*' },
    });
    expect(res.status).toBe(200);
    expect(res.text).toBe(NZB_DOC);
  });

  it('fetches only the minted URL, whatever suffix or query is appended', async () => {
    const dest = '/getnzb/bound.nzb&i=1&r=' + INDEXER_KEY;
    const token = await mint(indexerUrl(dest));
    const before = indexerHits.length;
    for (const suffix of [
      '/other-name.nzb',
      '',
      '/x?url=http://example.invalid/&r=evil',
    ]) {
      expect((await get(token, suffix)).status).toBe(200);
    }
    // Grab cache: one upstream request, for exactly the minted URL.
    expect(indexerHits.slice(before)).toEqual([`GET ${dest}`]);
  });

  it('refuses every method but GET and HEAD without contacting the destination', async () => {
    const token = await mint(indexerUrl('/getnzb/methods.nzb'));
    const before = indexerHits.length;
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      const res = await send(method, `/api/v1/proxy/${token}/release.nzb`, {
        body: method === 'OPTIONS' ? undefined : 'x',
      });
      expect(res.status, method).toBe(405);
      expect(res.headers.allow, method).toBe('GET, HEAD');
      expect(res.text).not.toContain('<nzb');
    }
    expect(indexerHits.length).toBe(before);
  });

  it('follows a redirect from the indexer to the same origin', async () => {
    const token = await mint(indexerUrl('/redir-same'));
    const res = await get(token);
    expect(res.status).toBe(200);
    expect(res.text).toBe(NZB_DOC);
  });
});

describe('rejected tokens', () => {
  const dest = () => indexerUrl(`/getnzb/x.nzb&r=${INDEXER_KEY}`);

  async function cases(): Promise<Record<string, string>> {
    const sealed = await mint(dest());
    const body = sealed.slice(2);
    const enc = (value: string) => core.encryptString(value).data;
    const auth = enc(JSON.stringify({ username: USER, password: PASS }));
    const data = enc(JSON.stringify({ url: dest() }));
    const flip = `s.${body.slice(0, 20)}${body[20] === 'A' ? 'B' : 'A'}${body.slice(21)}`;
    return {
      'one character changed': flip,
      truncated: sealed.slice(0, -6),
      'non-canonical spelling': `${sealed}=`,
      'sealed with another key': `s.${core.sealString(JSON.stringify({ a: '{}', d: '{}' }), Buffer.alloc(32, 9))}`,
      'legacy u with valid credentials': legacyU(dest()),
      'u forged to another service': legacyU(otherUrl('/secret')),
      'u with a made-up signature': legacyU(otherUrl('/secret'), 'u', '.AAAA'),
      'unknown mode treated as base64': legacyU(otherUrl('/secret'), 'x'),
      'e with its parts swapped': `e.${data}.${auth}`,
      'e holding no JSON': `e.${enc('x')}.${enc('x')}`,
      'sealed without auth or data': core.sealProxyToken('{}', '{}'),
      'empty sealed body': 's.',
      garbage: 'not-a-token',
    };
  }

  it('are refused with 401, reveal nothing and reach no destination', async () => {
    const before = [indexerHits.length, otherHits.length];
    for (const [name, token] of Object.entries(await cases())) {
      const res = await get(token);
      expect(res.status, name).toBe(401);
      for (const secret of [
        PASS,
        INDEXER_KEY,
        '127.0.0.1',
        USER,
        'OTHER-SERVICE',
      ]) {
        expect(res.text, name).not.toContain(secret);
      }
    }
    expect([indexerHits.length, otherHits.length]).toEqual(before);
  });

  it('are refused on every method, not only GET', async () => {
    const forged = legacyU(otherUrl('/secret'));
    for (const method of ['GET', 'POST', 'PUT', 'DELETE', 'HEAD']) {
      const res = await send(method, `/api/v1/proxy/${forged}/x`, {
        body: method === 'GET' || method === 'HEAD' ? undefined : 'x',
      });
      expect(res.status, method).toBe(401);
    }
    expect(otherHits).toEqual([]);
  });
});

describe('a library entry saved with an unsigned link as its source', () => {
  /** Exporting fetches the source again, as a requeue does. */
  async function exportSavedFrom(nzbHash: string, dest: string) {
    await core.UsenetLibraryRepository.create({
      nzbHash,
      source: 'manual',
      nzbUrl: `http://localhost:3000/api/v1/proxy/${legacyU(dest)}/release.nzb`,
    });
    return core.exportUsenetLibraryNzb(nzbHash);
  }

  it('is still fetched, from the URL behind the link', async () => {
    const before = indexerHits.length;
    const dest = '/getnzb/saved.nzb';
    const exported = await exportSavedFrom('a'.repeat(40), indexerUrl(dest));
    expect(exported?.xml.toString()).toBe(NZB_DOC);
    expect(indexerHits.slice(before)).toEqual([`GET ${dest}`]);
  });

  it('gets no further than that URL would directly', async () => {
    await expect(
      exportSavedFrom('b'.repeat(40), otherUrl('/secret'))
    ).rejects.toThrow('failed to fetch nzb');
    expect(otherHits).toEqual([]);
  });
});

describe('authorization of a valid sealed token', () => {
  it('requires the sealed password to still be the configured one', async () => {
    const res = await get(
      sealFor(USER, 'rotated-password', indexerUrl('/getnzb/rot.nzb'))
    );
    expect(res.status).toBe(401);
  });

  it('refuses an unknown user', async () => {
    const res = await get(
      sealFor('ghost', 'x', indexerUrl('/getnzb/ghost.nzb'))
    );
    expect(res.status).toBe(401);
  });

  it('refuses a user without the proxy permission', async () => {
    const before = indexerHits.length;
    const res = await get(
      sealFor(SAB_USER, SAB_PASS, indexerUrl('/getnzb/noperm.nzb'))
    );
    expect(res.status).toBe(403);
    expect(indexerHits.length).toBe(before);
  });
});

describe('destination policy still applies to a validly sealed token', () => {
  it('refuses a redirect from the indexer to a private address', async () => {
    const token = await mint(indexerUrl('/redir-other'));
    const res = await get(token);
    expect(res.status).toBe(502);
    expect(res.text).not.toContain('OTHER-SERVICE-SECRET');
    expect(otherHits).toEqual([]);
  });

  it('refuses a sealed destination that is a private address', async () => {
    const res = await get(await mint(otherUrl('/secret')));
    expect(res.status).toBe(502);
    expect(otherHits).toEqual([]);
  });
});

describe('sealed NZB link identity', () => {
  it('gives the same NZB the same URL, and different NZBs different URLs', async () => {
    const dest = indexerUrl(`/getnzb/same.nzb&r=${INDEXER_KEY}`);
    const [a, b] = [await mintUrl(dest), await mintUrl(dest)];
    expect(a).toBe(b);
    expect(await mintUrl(dest)).not.toBe(await mintUrl(`${dest}x`));
  });

  it('never leaks the upstream URL, indexer key or password in a 200', async () => {
    const dest = indexerUrl(`/getnzb/secret.nzb&r=${INDEXER_KEY}`);
    const url = await mintUrl(dest);
    const res = await get(tokenOf(url));
    expect(res.status).toBe(200);
    for (const secret of [dest, INDEXER_KEY, PASS, USER, '127.0.0.1']) {
      expect(res.text).not.toContain(secret);
      for (const value of Object.values(res.headers)) {
        expect(String(value)).not.toContain(secret);
      }
    }
  });
});

describe('upstream failures on a sealed NZB link', () => {
  it('maps an upstream 500 to 502 without hanging or leaking', async () => {
    const token = await mint(indexerUrl('/err500'));
    const res = await get(token);
    expect(res.status).toBe(502);
    expect(res.text).not.toContain(INDEXER_KEY);
    expect(res.text).not.toContain('indexer failure');
  });

  it('maps a dropped upstream connection to 502 without hanging', async () => {
    const token = await mint(indexerUrl('/drop'));
    const res = await get(token);
    expect(res.status).toBe(502);
    expect(res.text).not.toContain(INDEXER_KEY);
  });
});
