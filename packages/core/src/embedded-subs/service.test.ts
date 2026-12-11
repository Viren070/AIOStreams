import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pLimit from 'p-limit';
import { DiskBackedCache } from '../utils/index.js';
import { messageSrt, noticeSrt } from './domain.js';
import { extractEmbeddedSubtitle, type RangeReader } from './extract.js';
import type { EmbeddedSubsPayload } from './payload.js';
import {
  prewarmEmbeddedSubtitle,
  serveEmbeddedSubtitle,
  type EmbeddedSubsDeps,
} from './service.js';
import { singleFlight } from './single-flight.js';

const file = new Uint8Array(
  readFileSync(
    fileURLToPath(new URL('./fixtures/fixture.mkv', import.meta.url))
  )
);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LOAD_FAILED = messageSrt("Couldn't load embedded subtitles");

function fixtureReader(
  beforeRead?: (call: number) => Promise<void>
): RangeReader {
  let call = 0;
  return {
    async read(start, length) {
      await (beforeRead?.(call++) ?? new Promise((r) => setImmediate(r)));
      return file.slice(start, Math.min(file.length, start + length));
    },
  };
}

function payload(over: Partial<EmbeddedSubsPayload> = {}): EmbeddedSubsPayload {
  return {
    target: 'FILE1',
    iso6392: 'spa',
    name: 'Spanish',
    apiKey: 'key',
    ...over,
  };
}

/** Real cache in a temp dir; every target resolves to an RD link carrying it as the download id. */
function testDeps(
  over: Partial<EmbeddedSubsDeps> & { reader?: () => RangeReader } = {}
): EmbeddedSubsDeps & { opened: string[] } {
  const opened: string[] = [];
  const { reader, ...rest } = over;
  return {
    opened,
    resolveTarget: async (url) =>
      `https://x1.download.real-debrid.com/d/${url}/f.mkv`,
    openReader: (url) => {
      opened.push(url);
      return (reader ?? (() => fixtureReader()))();
    },
    cache: singleFlight(
      new DiskBackedCache<string>({
        name: 'embedded-subs-test',
        dir: mkdtempSync(join(tmpdir(), 'embedded-subs-')),
        maxMemBytes: 1024 * 1024,
        maxDiskBytes: 0,
        serialize: (v) => Buffer.from(v, 'utf8'),
        deserialize: (b) => b.toString('utf8'),
        sizeOf: (v) => Buffer.byteLength(v, 'utf8'),
      })
    ),
    limit: pLimit(2),
    noticeAfterMs: 5_000,
    ...rest,
  };
}

async function expectedSpanishSrt(): Promise<string> {
  const out = await extractEmbeddedSubtitle(fixtureReader(), 'spa');
  assert.equal(out.kind, 'subtitles');
  return out.kind === 'subtitles' ? out.srt : '';
}

function importsOf(name: string): string[] {
  const src = readFileSync(
    fileURLToPath(new URL(`./${name}`, import.meta.url)),
    'utf8'
  );
  return [...src.matchAll(/^import[\s\S]*?from\s+'([^']+)'/gm)].map(
    (m) => m[1]
  );
}

describe('embedded subtitles service', () => {
  it('layerBoundaries', () => {
    const src = (name: string) =>
      readFileSync(
        fileURLToPath(new URL(`./${name}`, import.meta.url)),
        'utf8'
      );
    assert.deepEqual(importsOf('matroska.ts'), []);
    assert.doesNotMatch(src('matroska.ts'), /^import\b/m);
    const forbidden = [
      /http-range/,
      /service/,
      /grab-cache/,
      /makeRequest/,
      /express/,
      /main\//,
    ];
    for (const name of ['domain.ts', 'extract.ts']) {
      const imports = src(name).match(/^import[\s\S]*?from\s+'[^']+';/gm) ?? [];
      for (const statement of imports) {
        for (const pattern of forbidden) {
          assert.doesNotMatch(statement, pattern, `${name}: ${statement}`);
        }
      }
    }
    assert.deepEqual(
      importsOf('extract.ts').sort(),
      [
        '../jellyfin/subtitles.js',
        './domain.js',
        './frame-encoding.js',
        './matroska.js',
      ].sort()
    );
    assert.deepEqual(importsOf('payload.ts'), ['../utils/index.js']);
    assert.deepEqual(importsOf('http-range.ts'), [
      '../utils/index.js',
      './extract.js',
    ]);
  });

  it('servesExtractedSrt', async () => {
    const deps = testDeps();
    assert.equal(
      await serveEmbeddedSubtitle(payload(), deps),
      await expectedSpanishSrt()
    );
    // Second request is served from the cache
    assert.equal(
      await serveEmbeddedSubtitle(payload(), deps),
      await expectedSpanishSrt()
    );
    assert.equal(deps.opened.length, 1);
  });

  it('concurrentRequestsShareOneExtraction', async () => {
    const deps = testDeps();
    const [a, b] = await Promise.all([
      serveEmbeddedSubtitle(payload(), deps),
      serveEmbeddedSubtitle(payload(), deps),
    ]);
    const srt = await expectedSpanishSrt();
    assert.equal(a, srt);
    assert.equal(b, srt);
    assert.equal(deps.opened.length, 1);
  });

  it('slowExtractionReturnsNoticeThenResult', async () => {
    const deps = testDeps({
      noticeAfterMs: 50,
      reader: () => fixtureReader((call) => sleep(call === 0 ? 200 : 0)),
    });
    assert.equal(await serveEmbeddedSubtitle(payload(), deps), noticeSrt());
    await sleep(250);
    assert.equal(
      await serveEmbeddedSubtitle(payload(), deps),
      await expectedSpanishSrt()
    );
    assert.equal(deps.opened.length, 1);
  });

  it('backgroundFailureAfterNoticeIsHandled', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on('unhandledRejection', onUnhandled);
    try {
      const deps = testDeps({
        noticeAfterMs: 20,
        reader: () => ({
          read: async () => {
            await sleep(60);
            throw new Error('network down');
          },
        }),
      });
      assert.equal(await serveEmbeddedSubtitle(payload(), deps), noticeSrt());
      await sleep(120);
      assert.deepEqual(unhandled, []);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('noLanguageIsNotCached', async () => {
    const deps = testDeps();
    const p = payload({ iso6392: 'ger', name: 'German' });
    const expected = messageSrt('No embedded subtitles in German');
    assert.equal(await serveEmbeddedSubtitle(p, deps), expected);
    assert.equal(await serveEmbeddedSubtitle(p, deps), expected);
    assert.equal(deps.opened.length, 2);
  });

  it('readerFailureIsNotCached', async () => {
    let fail = true;
    const deps = testDeps({
      reader: () =>
        fail
          ? { read: async () => Promise.reject(new Error('network down')) }
          : fixtureReader(),
    });
    assert.equal(await serveEmbeddedSubtitle(payload(), deps), LOAD_FAILED);
    fail = false;
    assert.equal(
      await serveEmbeddedSubtitle(payload(), deps),
      await expectedSpanishSrt()
    );
    assert.equal(deps.opened.length, 2);
  });

  it('trackWithoutReadableLinesIsAFailure', async () => {
    // Head, info and index reads succeed; every block window comes back empty
    const deps = testDeps({
      reader: () => {
        let call = 0;
        return {
          async read(start, length) {
            return call++ < 7
              ? file.slice(start, Math.min(file.length, start + length))
              : new Uint8Array(0);
          },
        };
      },
    });
    assert.equal(await serveEmbeddedSubtitle(payload(), deps), LOAD_FAILED);
    assert.equal(await serveEmbeddedSubtitle(payload(), deps), LOAD_FAILED);
    assert.equal(deps.opened.length, 2);
  });

  it('nonRdTargetGivesMessage', async () => {
    const deps = testDeps({
      resolveTarget: async () => 'https://example.com/file.mkv',
    });
    assert.equal(await serveEmbeddedSubtitle(payload(), deps), LOAD_FAILED);
    const unresolved = testDeps({ resolveTarget: async () => undefined });
    assert.equal(
      await serveEmbeddedSubtitle(payload(), unresolved),
      LOAD_FAILED
    );
    assert.equal(deps.opened.length + unresolved.opened.length, 0);
  });

  it('globalLimitOfTwo', async () => {
    let active = 0;
    let maxActive = 0;
    const deps = testDeps({
      reader: () =>
        fixtureReader(async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          await sleep(5);
          active--;
        }),
    });
    const srts = await Promise.all(
      ['FILE1', 'FILE2', 'FILE3'].map((target) =>
        serveEmbeddedSubtitle(payload({ target }), deps)
      )
    );
    const srt = await expectedSpanishSrt();
    assert.deepEqual(srts, [srt, srt, srt]);
    assert.equal(deps.opened.length, 3);
    assert.equal(maxActive, 2);
  });

  it('prewarmFillsTheCache', async () => {
    const deps = testDeps();
    prewarmEmbeddedSubtitle(payload(), deps);
    await sleep(100);
    assert.equal(deps.opened.length, 1);
    assert.equal(
      await serveEmbeddedSubtitle(payload(), deps),
      await expectedSpanishSrt()
    );
    assert.equal(deps.opened.length, 1);
  });

  it('oneExtractionAtATimePerFile', async () => {
    let active = 0;
    let maxActive = 0;
    const deps = testDeps({
      reader: () =>
        fixtureReader(async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          await sleep(2);
          active--;
        }),
    });
    const [spa, eng] = await Promise.all([
      serveEmbeddedSubtitle(payload({ target: 'SAMEFILE' }), deps),
      serveEmbeddedSubtitle(
        payload({ target: 'SAMEFILE', iso6392: 'eng', name: 'English' }),
        deps
      ),
    ]);
    assert.equal(spa, await expectedSpanishSrt());
    assert.match(eng, /Hello/);
    assert.equal(deps.opened.length, 2);
    assert.equal(maxActive, 1);
  });

  it('prewarmSkipsAFileThatIsAlreadyBeingExtracted', async () => {
    // Separate limiters: only the per-file queue links the two
    const busy = testDeps({ reader: () => fixtureReader(() => sleep(10)) });
    const idle = testDeps();
    const running = serveEmbeddedSubtitle(payload({ target: 'QUEUED1' }), busy);
    await sleep(15);
    prewarmEmbeddedSubtitle(
      payload({ target: 'QUEUED1', iso6392: 'eng', name: 'English' }),
      idle
    );
    await running;
    await sleep(50);
    assert.equal(idle.opened.length, 0);
  });

  it('prewarmStaysOutWhileARequestIsStillResolvingItsTarget', async () => {
    let first = true;
    const deps = testDeps({
      resolveTarget: async (url) => {
        if (first) {
          first = false;
          await sleep(20);
        }
        return `https://x1.download.real-debrid.com/d/${url}/f.mkv`;
      },
    });
    const request = serveEmbeddedSubtitle(
      payload({ target: 'RESOLVING1' }),
      deps
    );
    prewarmEmbeddedSubtitle(
      payload({ target: 'RESOLVING1', iso6392: 'eng', name: 'English' }),
      deps
    );
    assert.equal(await request, await expectedSpanishSrt());
    await sleep(50);
    assert.equal(deps.opened.length, 1);
  });

  it('prewarmNeverWaitsForABusyLimiter', async () => {
    const resolved: string[] = [];
    const deps = testDeps({
      reader: () => fixtureReader(() => sleep(20)),
      resolveTarget: async (url) => {
        resolved.push(url);
        return `https://x1.download.real-debrid.com/d/${url}/f.mkv`;
      },
    });
    const busy = serveEmbeddedSubtitle(payload({ target: 'BUSY1' }), deps);
    await sleep(5);
    // One slot is still free, but it stays for on-demand requests
    prewarmEmbeddedSubtitle(payload({ target: 'WARM1' }), deps);
    await busy;
    assert.deepEqual(resolved, ['BUSY1']);
    assert.deepEqual(deps.opened, [
      'https://x1.download.real-debrid.com/d/BUSY1/f.mkv',
    ]);
  });

  it('prewarmsDoNotPileUp', async () => {
    const deps = testDeps({ reader: () => fixtureReader(() => sleep(5)) });
    prewarmEmbeddedSubtitle(payload({ target: 'WARM2' }), deps);
    prewarmEmbeddedSubtitle(payload({ target: 'WARM3' }), deps);
    await sleep(20);
    assert.equal(deps.opened.length, 1);
    assert.equal(deps.limit.pendingCount, 0);
    // The on-demand request for the skipped file still works
    assert.equal(
      await serveEmbeddedSubtitle(payload({ target: 'WARM3' }), deps),
      await expectedSpanishSrt()
    );
  });
});
