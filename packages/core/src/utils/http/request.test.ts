import { test, describe, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from 'undici';
import { config as appConfig, settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { INTERNAL_SECRET_HEADER } from '../index.js';
import {
  InsecureCredentialsError,
  makeRequest,
  makeUrlLogSafe,
} from './index.js';

function useAgent(t: { after: (fn: () => void) => void }) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const previous = getGlobalDispatcher();
  setGlobalDispatcher(agent);
  t.after(() => setGlobalDispatcher(previous));
  return agent;
}

describe('makeRequest with secureCredentials', () => {
  let mappings: typeof appConfig.http.requestUrlMappings;
  let proxies: typeof appConfig.http.addonProxy;

  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    mappings = appConfig.http.requestUrlMappings;
    appConfig.http.requestUrlMappings = {};
    proxies = appConfig.http.addonProxy;
    appConfig.http.addonProxy = [];
  });

  after(() => {
    appConfig.http.requestUrlMappings = mappings;
    appConfig.http.addonProxy = proxies;
  });

  test('refuses plain-http URLs that can carry credentials', async (t) => {
    const agent = useAgent(t);
    let hits = 0;
    for (const host of [
      'http://indexer.test',
      'http://other.test',
      'http://localhost:3000',
    ]) {
      agent
        .get(host)
        .intercept({ path: () => true })
        .reply(() => {
          hits++;
          return { statusCode: 200, data: '' };
        })
        .persist();
    }

    for (const url of [
      'http://indexer.test/getnzb?id=1&apikey=secret',
      'http://user:secret@indexer.test/x.nzb',
      'http://other.test/api/v1/proxy/u.YQ.Yg/x.nzb',
      'http://other.test/api/v1/PROXY/u.YQ.Yg/x.nzb',
      'http://localhost:3000/api/v1/proxy/u.YQ.Yg/x.nzb',
    ]) {
      await assert.rejects(
        makeRequest(url, { timeout: 1000, secureCredentials: true }),
        InsecureCredentialsError
      );
    }
    assert.equal(hits, 0);
  });

  test('names only the origin when it refuses', async () => {
    await assert.rejects(
      makeRequest('http://other.test/api/v1/proxy/u.c2VjcmV0.Yg/x.nzb?k=v', {
        timeout: 1000,
        secureCredentials: true,
      }),
      (err: Error) =>
        err instanceof InsecureCredentialsError &&
        err.message ===
          'Refusing to send credentials over http to http://other.test'
    );
  });

  test('refuses a plain-http hop to the internal origin, which gets the internal secret', async (t) => {
    const internal = new URL(appConfig.bootstrap.internalUrl);
    if (internal.protocol !== 'http:') {
      t.skip('internal URL is not plain http');
      return;
    }
    const agent = useAgent(t);
    let hits = 0;
    agent
      .get(internal.origin)
      .intercept({ path: () => true })
      .reply(() => {
        hits++;
        return { statusCode: 200, data: '' };
      });
    await assert.rejects(
      makeRequest(`${internal.origin}/x.nzb`, {
        timeout: 1000,
        secureCredentials: true,
      }),
      InsecureCredentialsError
    );
    assert.equal(hits, 0);
  });

  test('refuses a redirect onto plain http', async (t) => {
    const agent = useAgent(t);
    let hits = 0;
    agent
      .get('https://indexer.test')
      .intercept({ path: '/getnzb?id=1&apikey=secret' })
      .reply(302, '', {
        headers: { location: 'http://cdn.test/x.nzb?token=secret' },
      });
    agent
      .get('http://cdn.test')
      .intercept({ path: () => true })
      .reply(() => {
        hits++;
        return { statusCode: 200, data: '' };
      });

    await assert.rejects(
      makeRequest('https://indexer.test/getnzb?id=1&apikey=secret', {
        timeout: 1000,
        secureCredentials: true,
      }),
      InsecureCredentialsError
    );
    assert.equal(hits, 0);
  });

  test('still fetches plain-http URLs without credentials', async (t) => {
    const agent = useAgent(t);
    agent
      .get('http://indexer.test')
      .intercept({ path: '/x.nzb' })
      .reply(200, '<nzb></nzb>');
    agent
      .get('http://indexer.test')
      .intercept({ path: '/getnzb?id=1&apikey=key' })
      .reply(200, '<nzb></nzb>');

    const plain = await makeRequest('http://indexer.test/x.nzb', {
      timeout: 1000,
      secureCredentials: true,
    });
    assert.equal(plain.status, 200);
    const unflagged = await makeRequest(
      'http://indexer.test/getnzb?id=1&apikey=key',
      { timeout: 1000 }
    );
    assert.equal(unflagged.status, 200);
  });

  test('does not count a refused request toward the recursion limit', async (t) => {
    const agent = useAgent(t);
    const url = 'http://indexer.test/getnzb?id=counted&apikey=key';
    for (let i = 0; i <= appConfig.recursion.thresholdLimit + 1; i++) {
      await assert.rejects(
        makeRequest(url, { timeout: 1000, secureCredentials: true }),
        InsecureCredentialsError
      );
    }
    agent
      .get('http://indexer.test')
      .intercept({ path: '/getnzb?id=counted&apikey=key' })
      .reply(200, '<nzb></nzb>');
    const response = await makeRequest(url, { timeout: 1000 });
    assert.equal(response.status, 200);
  });

  test('keeps the internal secret off a proxy URL on the internal origin', async (t) => {
    const internalUrl = appConfig.bootstrap.internalUrl;
    appConfig.bootstrap.internalUrl = 'https://internal.test';
    t.after(() => {
      appConfig.bootstrap.internalUrl = internalUrl;
    });
    const agent = useAgent(t);
    const secrets: (string | undefined)[] = [];
    agent
      .get('https://internal.test')
      .intercept({ path: () => true })
      .reply((opts) => {
        const headers = opts.headers as Record<string, string>;
        secrets.push(headers[INTERNAL_SECRET_HEADER]);
        return { statusCode: 200, data: '' };
      })
      .persist();

    await makeRequest('https://internal.test/api/v1/proxy/u.YQ.Yg/x.nzb', {
      timeout: 1000,
      secureCredentials: true,
    });
    await makeRequest('https://internal.test/builtins/x.nzb', {
      timeout: 1000,
      secureCredentials: true,
    });
    assert.deepEqual(secrets, [undefined, appConfig.bootstrap.internalSecret]);
  });

  test('masks the proxy token when it logs a proxy URL', (t) => {
    const sensitive = appConfig.logging.logSensitiveInfo;
    appConfig.logging.logSensitiveInfo = false;
    t.after(() => {
      appConfig.logging.logSensitiveInfo = sensitive;
    });
    const logged = makeUrlLogSafe(
      'https://other.test/api/v1/proxy/u.c2VjcmV0.Yg/x.nzb'
    );
    assert.ok(!logged.includes('u.c2VjcmV0.Yg'));
    assert.ok(logged.startsWith('https://other.test/api/v1/proxy/'));
    assert.ok(logged.endsWith('/x.nzb'));
  });
});
