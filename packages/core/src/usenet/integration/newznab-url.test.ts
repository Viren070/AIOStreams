import { before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import '../../builtins/newznab/addon.js';
import { BaseNabApi } from '../../builtins/base/nab/api.js';
import { nabQueryStyle } from '../../builtins/base/nab/query-styles.js';
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';
import { hashNzbUrl } from '../../debrid/utils.js';
import type { PresetObject } from '../../db/schemas.js';
import { settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { redactUrlParams } from '../../logging/redact.js';
import { NEWZNAB_INDEXERS } from '../../presets/newznab.js';
import { mayResolveNewznabUrl, resolveNewznabUrl } from './newznab-url.js';

const id = 'a'.repeat(32);
const key = 'example-key';
const preset = (url: string, apiKey = key): PresetObject => ({
  type: 'newznab',
  instanceId: 'test',
  enabled: true,
  options: { api: { url, apiKey } },
});
const geek = preset('https://api.nzbgeek.info/api');

describe('manual Newznab URL resolution', () => {
  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    mock.restoreAll();
  });
  it('fills missing keys on the configured API path for every built-in preset', async () => {
    for (const indexer of NEWZNAB_INDEXERS) {
      const input = `${indexer.value}?t=get&id=${id}`;
      assert.equal(
        await resolveNewznabUrl(input, [preset(indexer.value)]),
        `${input}&apikey=${key}`,
        indexer.label
      );
    }
  });

  it('preserves NZBGeek CDN URLs and their existing query options', async () => {
    const input = `https://api.nzbgeek.info/cdn?t=get&id=${id}&foo=bar`;
    assert.equal(
      await resolveNewznabUrl(input, [geek]),
      `${input}&apikey=${key}`
    );
    assert.equal(
      await resolveNewznabUrl(`https://nzbgeek.info/geekseek.php?guid=${id}`, [
        geek,
      ]),
      `https://api.nzbgeek.info/api?t=get&id=${id}&apikey=${key}`
    );
  });

  it('supports provider-specific NZBFinder and DOGnzb download routes', async () => {
    const finder = `https://nzbfinder.ws/api/v1/getnzb?id=${id}`;
    assert.equal(
      await resolveNewznabUrl(finder, [preset('https://nzbfinder.ws/api')]),
      `${finder}&apikey=${key}`
    );
    const dog = `https://dognzb.cr/fetch/${id}`;
    const config = preset('https://api.dognzb.cr/api');
    assert.equal(await resolveNewznabUrl(dog, [config]), `${dog}/${key}`);
    assert.equal(
      await resolveNewznabUrl(`${dog}/provided`, [config]),
      undefined
    );
    assert.equal(redactUrlParams(`${dog}/${key}`).includes(key), false);
  });

  it('keeps distinct NZBGeek CDN release IDs distinct when imported', () => {
    const base = 'https://api.nzbgeek.info';
    assert.equal(
      hashNzbUrl(`${base}/cdn?t=get&id=${id}&apikey=${key}`),
      hashNzbUrl(`${base}/api?t=get&id=${id}`)
    );
    assert.notEqual(
      hashNzbUrl(`${base}/cdn?t=get&id=${id}`),
      hashNzbUrl(`${base}/cdn?t=get&id=other`)
    );
  });

  it('sends the release ID in an actual Newznab details request under client header presets', async (t) => {
    const agent = new MockAgent();
    agent.disableNetConnect();
    const previous = getGlobalDispatcher();
    setGlobalDispatcher(agent);
    t.after(async () => {
      setGlobalDispatcher(previous);
      await agent.close();
    });
    t.mock.getter(BaseNabApi.prototype, 'style', () =>
      nabQueryStyle('prowlarr')
    );
    const enclosure = `https://api.nzb.life/getnzb/${id}.nzb&i=123&r=${key}`;
    agent
      .get('https://api.nzb.life')
      .intercept({
        path: (path) => {
          const params = new URL(path, 'https://api.nzb.life').searchParams;
          return (
            params.get('t') === 'details' &&
            params.get('id') === id &&
            params.get('guid') === id &&
            params.get('apikey') === key
          );
        },
      })
      .reply(
        200,
        `<rss><channel><item><title>Test</title><enclosure type="application/x-nzb" url="${enclosure.replaceAll('&', '&amp;')}" /></item></channel></rss>`
      );
    assert.equal(
      await resolveNewznabUrl(`https://www.nzb.life/details/${id}`, [
        preset('https://api.nzb.life/api'),
      ]),
      enclosure
    );
    agent.assertNoPendingInterceptors();
  });

  it('uses the exact authenticated enclosure for legacy website URLs and aliases', async (t) => {
    for (const [host, apiHost] of [
      ['www.nzb.life', 'api.nzb.life'],
      ['nzbplanet.net', 'api.nzbplanet.net'],
      ['abnzb.com', 'abnzb.com'],
      ['www.usenet-crawler.com', 'www.usenet-crawler.com'],
    ]) {
      const url = `https://${apiHost}/getnzb/${id}.nzb&i=123&r=${key}`;
      const details = t.mock.method(
        BaseNabApi.prototype,
        'getDetails',
        async (release: string) => {
          assert.equal(release, id);
          return {
            results: [
              {
                title: 'Test',
                enclosure: [{ url, type: 'application/x-nzb' }],
                newznab: {},
              },
            ],
          };
        }
      );
      const config = preset(`https://${apiHost}/api`);
      assert.equal(
        await resolveNewznabUrl(`https://${host}/getnzb/${id}.nzb`, [config]),
        url
      );
      assert.equal(
        await resolveNewznabUrl(`https://${host}/details/${id}`, [config]),
        url
      );
      assert.equal(details.mock.callCount(), 2);
      details.mock.restore();
      assert.equal(redactUrlParams(url).includes(key), false);
    }
  });

  it('resolves NZB.life website download links with the release title after the ID', async (t) => {
    const config = preset('https://api.nzb.life/api');
    const original = `https://www.nzb.life/getnzb/${id}/Test%20Release%20%28Example%29`;
    const authenticated = `https://api.nzb.life/getnzb/${id}.nzb&i=123&r=${key}`;
    const details = t.mock.method(
      BaseNabApi.prototype,
      'getDetails',
      async (value) => {
        assert.equal(value, id);
        return {
          results: [
            { title: 'Test', newznab: {}, enclosure: [{ url: authenticated }] },
          ],
        };
      }
    );
    assert.equal(mayResolveNewznabUrl(original), true);
    assert.equal(await resolveNewznabUrl(original, [config]), authenticated);
    assert.equal(details.mock.callCount(), 1);
    assert.equal(
      await resolveNewznabUrl(`${original}?apikey=provided`, [config]),
      undefined
    );
    assert.equal(
      await resolveNewznabUrl(
        original.replace('www.nzb.life', 'nzb.life.evil.test'),
        [config]
      ),
      undefined
    );
  });

  it('supports 40-character legacy IDs and rss/nzb paths without inventing account IDs', async (t) => {
    const release = 'b'.repeat(40);
    const base = 'https://drunkenslug.com';
    const auth = `${base}/getnzb/${release}.nzb&i=789&r=${key}`;
    t.mock.method(BaseNabApi.prototype, 'getDetails', async (value) => {
      assert.equal(value, release);
      return {
        results: [{ title: 'Test', newznab: {}, enclosure: [{ url: auth }] }],
      };
    });
    assert.equal(
      await resolveNewznabUrl(`${base}/rss/nzb/${release}&i=123&r=&del=1`, [
        preset(`${base}/api`),
      ]),
      auth
    );
    assert.equal(
      await resolveNewznabUrl(`${base}/getnzb/${release}.nzb`, [
        preset(`${base}/api`, ''),
      ]),
      undefined
    );
    assert.equal(
      redactUrlParams(
        `https://indexer.example/api/v1/getnzb?r=${key}&id=${id}`
      ).includes(key),
      false
    );
  });

  it('falls back to the configured t=get endpoint if details are unavailable or unrelated', async (t) => {
    const base = 'https://www.tabula-rasa.pw/api/v1/api';
    const input = `https://www.tabula-rasa.pw/details/${id}`;
    const config = preset(base);
    const details = t.mock.method(
      BaseNabApi.prototype,
      'getDetails',
      async () => {
        throw new Error('details unsupported');
      }
    );
    assert.equal(
      await resolveNewznabUrl(input, [config]),
      `${base}?t=get&id=${id}&apikey=${key}`
    );
    details.mock.restore();
    t.mock.method(BaseNabApi.prototype, 'getDetails', async () => ({
      results: [
        {
          title: 'Wrong',
          newznab: {},
          enclosure: [
            { url: `https://example.com/getnzb/${id}.nzb?r=${key}` },
            { url: `https://www.tabula-rasa.pw/getnzb/other.nzb&r=${key}` },
          ],
        },
      ],
    }));
    assert.equal(
      await resolveNewznabUrl(input, [config]),
      `${base}?t=get&id=${id}&apikey=${key}`
    );
  });

  it('never sends a saved key to unrelated URLs or replaces existing credentials', async () => {
    for (const input of [
      `https://api.nzbgeek.info.evil.test/api?t=get&id=${id}`,
      `https://api.nzbgeek.info:8443/api?t=get&id=${id}`,
      `https://api.nzbgeek.info/other?t=get&id=${id}`,
      `http://api.nzbgeek.info/api?t=get&id=${id}`,
      `https://evil@api.nzbgeek.info/api?t=get&id=${id}`,
      `https://api.nzbgeek.info/api?t=get&id=${id}&apikey=provided`,
      `https://api.nzbgeek.info/getnzb/${id}.nzb&i=1&r=provided`,
      `https://api.nzbgeek.info/api?t=search&id=${id}`,
      'https://example.com/file.nzb',
      'not a URL',
    ]) {
      assert.equal(await resolveNewznabUrl(input, [geek]), undefined, input);
    }
    assert.equal(mayResolveNewznabUrl('https://example.com/file.nzb'), false);
  });

  it('uses only enabled, keyed Newznab presets and refuses ambiguous matches', async () => {
    const input = `https://api.nzbgeek.info/api?t=get&id=${id}`;
    assert.equal(await resolveNewznabUrl(input, []), undefined);
    assert.equal(
      await resolveNewznabUrl(input, [{ ...geek, enabled: false }]),
      undefined
    );
    assert.equal(
      await resolveNewznabUrl(input, [
        preset('https://api.nzbgeek.info/api', ''),
      ]),
      undefined
    );
    assert.equal(
      await resolveNewznabUrl(input, [geek, { ...geek, instanceId: 'two' }]),
      `${input}&apikey=${key}`
    );
    assert.equal(
      await resolveNewznabUrl(input, [
        geek,
        preset('https://api.nzbgeek.info/api', 'different-key'),
      ]),
      undefined
    );
  });

  it('preserves custom API paths and fixed routing parameters', async () => {
    const config = preset('https://indexer.example.test/1/api?indexer=one');
    const input = `https://indexer.example.test/1/api?t=get&id=${id}`;
    assert.equal(
      await resolveNewznabUrl(input, [config]),
      `${input}&indexer=one&apikey=${key}`
    );
    assert.equal(
      await resolveNewznabUrl(`${input}&indexer=other`, [config]),
      undefined
    );
    assert.equal(
      await resolveNewznabUrl(input.replace('/1/api', '/2/api'), [config]),
      undefined
    );
    assert.equal(
      await resolveNewznabUrl(
        input.replace('indexer.example.test', 'www.indexer.example.test'),
        [config]
      ),
      undefined
    );
  });
});
