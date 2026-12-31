import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { getSubtitles } from './resources.js';
import { Wrapper } from './wrapper.js';
import type { AIOStreamsContext } from './types.js';
import type { Addon } from '../db/index.js';
import type { Subtitle } from '../db/schemas.js';

function makeAddon(instanceId: string, name: string): Addon {
  return {
    instanceId,
    name,
    manifestUrl: `https://${instanceId}.example.com/manifest.json`,
    enabled: true,
    resources: ['subtitles'],
    preset: { id: instanceId, type: 'custom', options: { name } },
  } as unknown as Addon;
}

function makeContext(addons: Addon[]): AIOStreamsContext {
  const supportedResources: AIOStreamsContext['supportedResources'] = {};
  for (const addon of addons) {
    supportedResources[addon.instanceId] = [
      { name: 'subtitles', types: ['movie', 'series'], idPrefixes: ['tt'] },
    ];
  }
  return {
    addons,
    supportedResources,
    addonInitialisationErrors: [],
  } as unknown as AIOStreamsContext;
}

function makeSubtitle(id: string, lang = 'spa'): Subtitle {
  return {
    id,
    lang,
    url: `https://subs.example.com/${id}.srt`,
  };
}

describe('getSubtitles', () => {
  it('preserves configured addon order regardless of response latency', async () => {
    const addonA = makeAddon('addon-a', 'First Addon');
    const addonB = makeAddon('addon-b', 'Second Addon');
    const addonC = makeAddon('addon-c', 'Third Addon');
    const ctx = makeContext([addonA, addonB, addonC]);

    // Intentionally resolve later addons faster than earlier ones to simulate
    // a cached downstream addon racing an uncached higher-priority addon.
    const responses: Record<string, { delayMs: number; subs: Subtitle[] }> = {
      'addon-a': { delayMs: 45, subs: [makeSubtitle('a-1'), makeSubtitle('a-2')] },
      'addon-b': { delayMs: 5, subs: [makeSubtitle('b-1')] },
      'addon-c': { delayMs: 20, subs: [makeSubtitle('c-1'), makeSubtitle('c-2')] },
    };

    const stub = mock.method(Wrapper.prototype, 'getSubtitles', async function (this: any) {
      const id = this.addon.instanceId as string;
      const entry = responses[id];
      await new Promise((r) => setTimeout(r, entry.delayMs));
      return entry.subs;
    });

    try {
      const res = await getSubtitles(ctx, 'series', 'tt2543312:3:1');
      assert.equal(res.success, true);
      assert.equal(res.errors.length, 0);
      assert.deepEqual(
        res.data.map((s) => s.id),
        ['a-1', 'a-2', 'b-1', 'c-1', 'c-2']
      );
    } finally {
      stub.mock.restore();
    }
  });

  it('preserves addon order and records errors when an addon fails', async () => {
    const addonA = makeAddon('addon-a', 'First Addon');
    const addonB = makeAddon('addon-b', 'Broken Addon');
    const addonC = makeAddon('addon-c', 'Third Addon');
    const ctx = makeContext([addonA, addonB, addonC]);

    const stub = mock.method(Wrapper.prototype, 'getSubtitles', async function (this: any) {
      const id = this.addon.instanceId as string;
      if (id === 'addon-a') {
        await new Promise((r) => setTimeout(r, 30));
        return [makeSubtitle('a-1')];
      }
      if (id === 'addon-b') {
        throw new Error('upstream timeout');
      }
      return [makeSubtitle('c-1')];
    });

    try {
      const res = await getSubtitles(ctx, 'movie', 'tt0120903');
      assert.equal(res.success, true);
      assert.deepEqual(
        res.data.map((s) => s.id),
        ['a-1', 'c-1']
      );
      assert.equal(res.errors.length, 1);
      assert.match(res.errors[0].description, /upstream timeout/);
    } finally {
      stub.mock.restore();
    }
  });

  it('handles addons returning empty or undefined subtitle arrays without breaking order', async () => {
    const addonA = makeAddon('addon-a', 'Empty Addon');
    const addonB = makeAddon('addon-b', 'Second Addon');
    const addonC = makeAddon('addon-c', 'Third Addon');
    const ctx = makeContext([addonA, addonB, addonC]);

    const stub = mock.method(Wrapper.prototype, 'getSubtitles', async function (this: any) {
      const id = this.addon.instanceId as string;
      if (id === 'addon-a') return undefined as unknown as Subtitle[];
      if (id === 'addon-b') {
        await new Promise((r) => setTimeout(r, 25));
        return [makeSubtitle('b-1')];
      }
      return [makeSubtitle('c-1')];
    });

    try {
      const res = await getSubtitles(ctx, 'movie', 'tt0120903');
      assert.equal(res.success, true);
      assert.deepEqual(
        res.data.map((s) => s.id),
        ['b-1', 'c-1']
      );
    } finally {
      stub.mock.restore();
    }
  });
});
