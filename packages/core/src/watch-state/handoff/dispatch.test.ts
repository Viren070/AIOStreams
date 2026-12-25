import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsStore } from '../../config/index.js';
import { PlaybackHandoffRepository } from '../../db/repositories/playback-handoff.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import { dispatchPlayback } from './dispatch.js';

test('a pushed event carries whole milliseconds', async (t) => {
  t.mock.method(SettingsRepository, 'getAll', async () => []);
  t.mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
  const bodies: string[] = [];
  t.mock.method(PlaybackHandoffRepository, 'getSinkByAddon', async () => null);
  t.mock.method(PlaybackHandoffRepository, 'ensureSink', async () => ({
    id: 'sink',
    status: 'ok',
    activeAt: Date.now(),
  }));
  t.mock.method(
    PlaybackHandoffRepository,
    'enqueueMany',
    async (_id: string, events: { body: string }[]) => {
      bodies.push(...events.map((event) => event.body));
      return 0;
    }
  );

  await dispatchPlayback(
    { uuid: 'user', profile: 'profile' },
    [
      {
        instanceId: 'tracker',
        name: 'Tracker',
        baseUrl: 'https://tracker.example',
        query: '',
        events: ['stop'],
        pullable: false,
        types: [],
      },
    ],
    {
      kind: 'stop',
      type: 'series',
      videoId: 'tt36458668:1:5',
      baseId: 'tt36458668',
      itemKey: 'e|tt36458668|1|5',
      positionMs: 2103103.5,
      durationMs: 2103103.999998999,
      played: true,
    }
  );

  assert.equal(bodies.length, 1);
  const body = JSON.parse(bodies[0]);
  assert.equal(body.positionMs, 2103104);
  assert.equal(body.durationMs, 2103104);
});
