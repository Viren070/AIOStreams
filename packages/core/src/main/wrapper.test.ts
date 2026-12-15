import { test, describe, mock } from 'node:test';
import assert from 'node:assert/strict';
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from 'undici';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { RateLimitedError } from '../utils/index.js';
import { Wrapper } from './wrapper.js';

describe('Wrapper.getStreams', () => {
  test('cools an addon down when it answers with a rate limit stream', async (t) => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    const agent = new MockAgent();
    agent.disableNetConnect();
    const previous = getGlobalDispatcher();
    setGlobalDispatcher(agent);
    t.after(() => setGlobalDispatcher(previous));
    let hits = 0;
    agent
      .get('https://limited.test')
      .intercept({ path: /^\/stream\/movie\// })
      .reply(() => {
        hits++;
        return {
          statusCode: 200,
          data: JSON.stringify({
            streams: [
              {
                name: 'Addon',
                description: 'Public rate limit exceeded, try again later',
                url: 'https://limited.test/placeholder.mp4',
              },
            ],
          }),
          responseOptions: {
            headers: { 'content-type': 'application/json' },
          },
        };
      })
      .persist();

    const wrapper = new Wrapper({
      preset: { id: 'custom', type: 'custom', options: {} },
      manifestUrl: 'https://limited.test/manifest.json',
      enabled: true,
      name: 'Limited',
      timeout: 1000,
    });

    await assert.rejects(
      wrapper.getStreams('movie', 'tt0000001'),
      /Public rate limit exceeded/
    );
    await assert.rejects(
      wrapper.getStreams('movie', 'tt0000002'),
      RateLimitedError
    );
    assert.equal(hits, 1);
  });
});
