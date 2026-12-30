import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import StreamDeduplicator from './deduplicator.js';
import type { ParsedStream, UserData } from '../db/schemas.js';
import { remainingServices } from '../main/serviceWrapper.js';
import { copyForEvaluation } from './snapshot.js';

function makeStream(
  mediaInfoQuality: 'probe' | 'indexer' | 'addon' | undefined,
  languages: string[],
  subtitles: string[],
  filename?: string
): ParsedStream {
  return {
    id: Math.random().toString(),
    type: 'p2p',
    filename,
    parsedFile: {
      audioChannels: [],
      visualTags: [],
      audioTags: [],
      languages,
      subtitles,
      mediaInfoQuality,
    },
    addon: {
      instanceId: 'test-instance',
      resultPassthrough: false,
      preset: { id: 'test-preset' },
    },
  } as unknown as ParsedStream;
}

// Access the private merge method directly to exercise it without
// standing up a full dedup grouping/winner-selection pipeline.
function merge(winner: ParsedStream, others: ParsedStream[]) {
  const dedup = new StreamDeduplicator({} as UserData) as unknown as {
    mergeLanguagesAndSubtitles: (
      winner: ParsedStream,
      others: ParsedStream[],
      fields: readonly string[]
    ) => void;
  };
  dedup.mergeLanguagesAndSubtitles(winner, others, ['languages', 'subtitles']);
}

async function dedup(streams: ParsedStream[]) {
  const deduplicator = new StreamDeduplicator({
    deduplicator: {
      enabled: true,
      keys: ['filename'],
      p2p: 'single_result',
    },
    presets: [],
    services: [],
  } as unknown as UserData);
  return deduplicator.deduplicate(streams);
}

describe('deduplicate', () => {
  it('file extension gets stripped correctly', async () => {
    const stream1 = makeStream(undefined, [], [], 'Name.mkv');
    const stream2 = makeStream(undefined, [], [], 'Name');
    const results = await dedup([stream1, stream2]);
    assert.equal(results.length, 1);
  });

  it('repost suffix gets stripped correctly', async () => {
    const stream1 = makeStream(undefined, [], [], 'Name-xpost');
    const stream2 = makeStream(undefined, [], [], 'Name');
    const results = await dedup([stream1, stream2]);
    assert.equal(results.length, 1);
  });

  it('repost suffix and file extension get stripped correctly together', async () => {
    const stream1 = makeStream(undefined, [], [], 'Name.mkv-xpost');
    const stream2 = makeStream(undefined, [], [], 'Name');
    const results = await dedup([stream1, stream2]);
    assert.equal(results.length, 1);
  });
});

describe('mergeLanguagesAndSubtitles', () => {
  it('takes only the probe, discarding the indexer entirely', () => {
    const winner = makeStream(undefined, [], []);
    const indexerOther = makeStream('indexer', ['English'], ['English']);
    const probeOther = makeStream('probe', ['French'], ['French']);
    merge(winner, [indexerOther, probeOther]);
    assert.deepEqual(winner.parsedFile?.languages, ['French']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['French']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'probe');
  });

  it('takes only the indexer, discarding the addon entirely', () => {
    const winner = makeStream(undefined, [], []);
    const indexerOther = makeStream('indexer', ['English'], ['English']);
    const addonOther = makeStream('addon', ['French'], ['French']);
    merge(winner, [indexerOther, addonOther]);
    assert.deepEqual(winner.parsedFile?.languages, ['English']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['English']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'indexer');
  });

  it('never lets a lower-tier other contaminate a winner already at the best tier', () => {
    const winner = makeStream('probe', ['English'], ['English']);
    const other = makeStream('addon', ['French'], ['French']);
    merge(winner, [other]);
    assert.deepEqual(winner.parsedFile?.languages, ['English']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['English']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'probe');
  });

  it('unions two sources that share the same tier', () => {
    const winner = makeStream('addon', ['English'], []);
    const other = makeStream('addon', ['French'], ['French']);
    merge(winner, [other]);
    assert.deepEqual(winner.parsedFile?.languages, ['English', 'French']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['French']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'addon');
  });

  it('falls back to merging everything when nobody has any tier', () => {
    const winner = makeStream(undefined, [], []);
    const other1 = makeStream(undefined, ['English'], []);
    const other2 = makeStream(undefined, ['French'], ['French']);
    merge(winner, [other1, other2]);
    assert.deepEqual(winner.parsedFile?.languages, ['English', 'French']);
    assert.deepEqual(winner.parsedFile?.subtitles, ['French']);
    assert.equal(winner.parsedFile?.mediaInfoQuality, undefined);
  });

  it('any real tier beats a source with no tier at all', () => {
    const winner = makeStream(undefined, [], []);
    const addonOther = makeStream('addon', ['English'], []);
    const unrankedOther = makeStream(undefined, ['French'], ['French']);
    merge(winner, [addonOther, unrankedOther]);
    assert.deepEqual(winner.parsedFile?.languages, ['English']);
    assert.deepEqual(winner.parsedFile?.subtitles, []);
    assert.equal(winner.parsedFile?.mediaInfoQuality, 'addon');
  });
});

function sourced(
  filename: string,
  presetId: string,
  addonName: string,
  service?: { id: string; cached: boolean }
): ParsedStream {
  return {
    id: Math.random().toString(),
    type: service ? 'debrid' : 'p2p',
    filename,
    service,
    parsedFile: {
      audioChannels: [],
      visualTags: [],
      audioTags: [],
      languages: [],
      subtitles: [],
    },
    addon: {
      instanceId: presetId,
      name: addonName,
      resultPassthrough: false,
      preset: { id: presetId },
    },
  } as unknown as ParsedStream;
}

async function dedupDebrid(streams: ParsedStream[]) {
  const deduplicator = new StreamDeduplicator({
    deduplicator: {
      enabled: true,
      keys: ['filename'],
      cached: 'single_result',
      uncached: 'single_result',
      p2p: 'single_result',
    },
    presets: [],
    services: [],
  } as unknown as UserData);
  return deduplicator.deduplicate(streams);
}

describe('dedupedAddons / dedupedServices', () => {
  it('lists the other addon whose copy was discarded', async () => {
    const results = await dedup([
      sourced('Same', 'a', 'Addon A'),
      sourced('Same', 'b', 'Addon B'),
    ]);
    assert.equal(results.length, 1);
    const winner = results[0];
    const loserName = winner.addon.name === 'Addon A' ? 'Addon B' : 'Addon A';
    assert.deepEqual(winner.dedupedAddons, [loserName]);
  });

  it("does not list a discarded copy from the winner's own addon", async () => {
    const results = await dedupDebrid([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: false }),
    ]);
    assert.equal(results.length, 1);
    assert.equal(results[0].dedupedAddons, undefined);
    assert.equal(results[0].dedupedServices, undefined);
  });

  it('lists the other service whose copy was discarded', async () => {
    const results = await dedupDebrid([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'a', 'Addon A', { id: 'torbox', cached: true }),
    ]);
    assert.equal(results.length, 1);
    const winner = results[0];
    const other = winner.service?.id === 'realdebrid' ? 'torbox' : 'realdebrid';
    assert.deepEqual(winner.dedupedServices, [other]);
    assert.equal(winner.dedupedAddons, undefined);
  });

  it('lists each discarded addon once', async () => {
    const results = await dedup([
      sourced('Same', 'a', 'Addon A'),
      sourced('Same', 'b', 'Addon B'),
      sourced('Same', 'b', 'Addon B'),
      sourced('Same', 'c', 'Addon C'),
    ]);
    assert.equal(results.length, 1);
    const winner = results[0];
    assert.equal(winner.dedupedAddons?.length, 2);
    assert.ok(!winner.dedupedAddons?.includes(winner.addon.name));
  });

  it('per_addon: does not list an addon that keeps its own copy', async () => {
    const dedupPerAddon = (streams: ParsedStream[]) =>
      new StreamDeduplicator({
        deduplicator: { enabled: true, keys: ['filename'], p2p: 'per_addon' },
        presets: [],
        services: [],
      } as unknown as UserData).deduplicate(streams);
    const results = await dedupPerAddon([
      sourced('Same', 'a', 'Addon A'),
      sourced('Same', 'a', 'Addon A'),
      sourced('Same', 'b', 'Addon B'),
      sourced('Same', 'b', 'Addon B'),
    ]);
    assert.equal(results.length, 2);
    for (const r of results) {
      assert.equal(r.dedupedAddons, undefined);
      assert.equal(r.dedupedServices, undefined);
    }
  });

  it('does not list retained streams from an excluded addon', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        p2p: 'single_result',
        excludeAddons: ['b'],
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A'),
      sourced('Same', 'b', 'Addon B'),
    ]);
    assert.equal(results.length, 2);
    for (const r of results) assert.equal(r.dedupedAddons, undefined);
  });

  it('keeps earlier results when a second pass changes the winner', async () => {
    const first = await dedup([
      sourced('Same', 'a', 'Addon A'),
      sourced('Same', 'b', 'Addon B'),
    ]);
    const winner = first[0];
    const earlier = winner.addon.name === 'Addon A' ? 'Addon B' : 'Addon A';
    assert.deepEqual(winner.dedupedAddons, [earlier]);
    // Addon C comes first, so it wins the second pass and the first pass's
    // winner is the discarded one whose own metadata must be carried over.
    const results = await dedup([sourced('Same', 'c', 'Addon C'), winner]);
    assert.equal(results.length, 1);
    assert.equal(results[0].addon.name, 'Addon C');
    assert.deepEqual([...(results[0].dedupedAddons ?? [])].sort(), [
      'Addon A',
      'Addon B',
    ]);
  });

  it('exclusive library: a filtered copy is attributed to its own addon', async () => {
    const lib = (s: ParsedStream) => ({ ...s, library: true }) as ParsedStream;
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        p2p: 'per_addon',
        libraryBehaviour: 'exclusive',
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      lib(sourced('Same', 'a', 'Addon A')),
      lib(sourced('Same', 'b', 'Addon B')),
      sourced('Same', 'b', 'Addon B'),
    ]);
    assert.equal(results.length, 2);
    for (const r of results) assert.equal(r.dedupedAddons, undefined);
  });

  it('keeps earlier services when a second pass changes the winner', async () => {
    const first = await dedupDebrid([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'a', 'Addon A', { id: 'torbox', cached: true }),
    ]);
    const winner = first[0];
    assert.equal(winner.dedupedServices?.length, 1);
    const fresh = sourced('Same', 'a', 'Addon A', {
      id: 'alldebrid',
      cached: true,
    });
    const results = await dedupDebrid([fresh, winner]);
    assert.equal(results.length, 1);
    assert.equal(results[0], fresh);
    assert.deepEqual([...(results[0].dedupedServices ?? [])].sort(), [
      'realdebrid',
      'torbox',
    ]);
  });

  it('aggressive + per_addon: an uncached drop belongs to its own addon', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'per_addon',
        uncached: 'per_addon',
        p2p: 'per_addon',
        multiGroupBehaviour: 'aggressive',
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'realdebrid', cached: false }),
    ]);
    assert.equal(results.length, 2);
    for (const r of results) assert.equal(r.dedupedAddons, undefined);
  });

  it('aggressive + per_service: an uncached drop belongs to its own service', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'per_service',
        uncached: 'per_service',
        p2p: 'per_service',
        multiGroupBehaviour: 'aggressive',
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'a', 'Addon A', { id: 'torbox', cached: true }),
      sourced('Same', 'a', 'Addon A', { id: 'torbox', cached: false }),
    ]);
    assert.equal(results.length, 2);
    for (const r of results) assert.equal(r.dedupedServices, undefined);
  });

  it('aggressive: a drop with no matching partition is listed on every winner', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'per_addon',
        uncached: 'per_addon',
        p2p: 'per_addon',
        multiGroupBehaviour: 'aggressive',
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'realdebrid', cached: false }),
    ]);
    assert.equal(results.length, 1);
    assert.deepEqual(results[0].dedupedAddons, ['Addon B']);
  });

  it('aggressive: a drop is attributed within the type that displaced it', async () => {
    const http = {
      ...sourced('Same', 'h', 'Addon H'),
      type: 'http',
    } as unknown as ParsedStream;
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'per_addon',
        uncached: 'per_addon',
        http: 'single_result',
        multiGroupBehaviour: 'aggressive',
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'realdebrid', cached: false }),
      http,
    ]);
    assert.equal(results.length, 2);
    const byName = new Map(results.map((r) => [r.addon.name, r]));
    const a = byName.get('Addon A');
    const h = byName.get('Addon H');
    assert.ok(a && h);
    assert.deepEqual(a.dedupedAddons, ['Addon B']);
    assert.equal(h.dedupedAddons, undefined);
  });

  it('aggressive: a retained cached stream records what displaced the uncached copy', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'disabled',
        uncached: 'single_result',
        multiGroupBehaviour: 'aggressive',
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'torbox', cached: false }),
    ]);
    assert.equal(results.length, 1);
    assert.equal(results[0].addon.name, 'Addon A');
    assert.deepEqual(results[0].dedupedAddons, ['Addon B']);
    assert.deepEqual(results[0].dedupedServices, ['torbox']);
  });

  it('conservative: an uncached drop belongs to the cached copy on its service', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'per_addon',
        uncached: 'per_addon',
        multiGroupBehaviour: 'conservative',
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'torbox', cached: true }),
      sourced('Same', 'c', 'Addon C', { id: 'torbox', cached: false }),
    ]);
    assert.equal(results.length, 2);
    const byName = new Map(results.map((r) => [r.addon.name, r]));
    const a = byName.get('Addon A');
    const b = byName.get('Addon B');
    assert.ok(a && b);
    assert.equal(a.dedupedAddons, undefined);
    assert.equal(a.dedupedServices, undefined);
    assert.deepEqual(b.dedupedAddons, ['Addon C']);
    assert.equal(b.dedupedServices, undefined);
  });

  it('conservative: a same-service cached copy that lost selection still credits its winner', async () => {
    const dedupConservative = (mode: 'per_addon' | 'single_result') =>
      new StreamDeduplicator({
        deduplicator: {
          enabled: true,
          keys: ['filename'],
          cached: mode,
          uncached: 'per_addon',
          multiGroupBehaviour: 'conservative',
        },
        presets: [],
        services: [
          { id: 'realdebrid', enabled: true },
          { id: 'torbox', enabled: true },
        ],
      } as unknown as UserData).deduplicate([
        sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
        sourced('Same', 'a', 'Addon A', { id: 'torbox', cached: true }),
        sourced('Same', 'b', 'Addon B', { id: 'torbox', cached: false }),
      ]);
    for (const mode of ['per_addon', 'single_result'] as const) {
      const results = await dedupConservative(mode);
      assert.equal(results.length, 1);
      assert.equal(results[0].service?.id, 'realdebrid');
      assert.deepEqual(results[0].dedupedAddons, ['Addon B']);
    }
  });

  it('conservative: a retained cached copy is credited, not the winner standing in its partition', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'single_result',
        uncached: 'per_addon',
        multiGroupBehaviour: 'conservative',
        excludeAddons: ['b'],
      },
      presets: [],
      services: [
        { id: 'realdebrid', enabled: true },
        { id: 'torbox', enabled: true },
      ],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'torbox', cached: true }),
      sourced('Same', 'c', 'Addon C', { id: 'torbox', cached: false }),
    ]);
    assert.equal(results.length, 2);
    const byName = new Map(results.map((r) => [r.addon.name, r]));
    const a = byName.get('Addon A');
    const b = byName.get('Addon B');
    assert.ok(a && b);
    assert.equal(a.dedupedAddons, undefined);
    assert.equal(a.dedupedServices, undefined);
    assert.deepEqual(b.dedupedAddons, ['Addon C']);
  });

  it('aggressive: a retained survivor only owns drops that match its configured partition', async () => {
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        cached: 'per_addon',
        uncached: 'per_addon',
        multiGroupBehaviour: 'aggressive',
        excludeAddons: ['b'],
      },
      presets: [],
      services: [
        { id: 'realdebrid', enabled: true },
        { id: 'torbox', enabled: true },
      ],
    } as unknown as UserData).deduplicate([
      sourced('Same', 'a', 'Addon A', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'realdebrid', cached: true }),
      sourced('Same', 'b', 'Addon B', { id: 'torbox', cached: true }),
      sourced('Same', 'c', 'Addon C', { id: 'realdebrid', cached: false }),
    ]);
    // Every cached copy survives (B's are excluded from deduplication). No
    // cached partition matches C's addon, so all of them are credited with it,
    // including the winners, not only B's copy that has no winner entry.
    assert.equal(results.length, 3);
    for (const r of results) assert.deepEqual(r.dedupedAddons, ['Addon C']);
  });
});

describe('remainingServices', () => {
  it('drops the wrapper’s own service and clears an empty list', () => {
    assert.deepEqual(remainingServices(['torbox', 'realdebrid'], 'torbox'), [
      'realdebrid',
    ]);
    assert.equal(remainingServices(['torbox'], 'torbox'), undefined);
    assert.equal(remainingServices(undefined, 'torbox'), undefined);
  });
});

describe('copyForEvaluation', () => {
  it('keeps a speculative pass from changing the original streams', async () => {
    const en = sourced('Same', 'a', 'Addon A');
    en.parsedFile = { ...en.parsedFile!, languages: ['English'] };
    const fr = sourced('Same', 'b', 'Addon B');
    fr.parsedFile = { ...fr.parsedFile!, languages: ['French'] };
    const results = await new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        p2p: 'single_result',
        merge: { enabled: true, fields: ['languages'] },
      },
      presets: [],
      services: [],
    } as unknown as UserData).deduplicate(copyForEvaluation([en, fr]));
    assert.equal(results.length, 1);
    assert.deepEqual(en.parsedFile?.languages, ['English']);
    assert.deepEqual(fr.parsedFile?.languages, ['French']);
    assert.equal(en.dedupedAddons, undefined);
    assert.equal(fr.dedupedAddons, undefined);
  });
});

describe('deduped list order', () => {
  const deduplicator = new StreamDeduplicator({
    deduplicator: {
      enabled: true,
      keys: ['filename'],
      cached: 'single_result',
    },
    presets: ['a', 'b', 'c', 'd'].map((instanceId) => ({ instanceId })),
    services: ['realdebrid', 'torbox', 'premiumize'].map((id) => ({
      id,
      enabled: true,
    })),
  } as unknown as UserData);
  const copy = (preset: string, service: string) =>
    sourced('Same', preset, `Addon ${preset}`, { id: service, cached: true });

  it('follows the config, not the order of the streams', async () => {
    const [winner] = await deduplicator.deduplicate([
      copy('d', 'premiumize'),
      copy('c', 'torbox'),
      copy('b', 'premiumize'),
      copy('a', 'realdebrid'),
    ]);
    assert.deepEqual(winner.dedupedAddons, ['Addon b', 'Addon c', 'Addon d']);
    assert.deepEqual(winner.dedupedServices, ['torbox', 'premiumize']);
  });

  it('keeps config order across deduplication passes', async () => {
    const first = await deduplicator.deduplicate([
      copy('a', 'realdebrid'),
      copy('d', 'premiumize'),
    ]);
    const [winner] = await deduplicator.deduplicate([
      ...first,
      copy('b', 'torbox'),
    ]);
    assert.deepEqual(winner.dedupedAddons, ['Addon b', 'Addon d']);
    assert.deepEqual(winner.dedupedServices, ['torbox', 'premiumize']);
  });
});

describe('conservative drops behind a library-filtered cached copy', () => {
  it('follows that copy to the result it is attributed to', async () => {
    const deduplicator = new StreamDeduplicator({
      deduplicator: {
        enabled: true,
        keys: ['filename'],
        multiGroupBehaviour: 'conservative',
        libraryBehaviour: 'exclusive',
        cached: 'per_service',
      },
      presets: [],
      services: [],
    } as unknown as UserData);
    const library = sourced('Same', 'a', 'Addon A', {
      id: 'realdebrid',
      cached: true,
    });
    library.library = true;
    const results = await deduplicator.deduplicate([
      library,
      sourced('Same', 'b', 'Addon B', { id: 'torbox', cached: true }),
      sourced('Same', 'c', 'Addon C', { id: 'torbox', cached: false }),
    ]);
    assert.equal(results.length, 1);
    assert.deepEqual(results[0].dedupedAddons?.sort(), ['Addon B', 'Addon C']);
    assert.deepEqual(results[0].dedupedServices, ['torbox']);
  });
});
