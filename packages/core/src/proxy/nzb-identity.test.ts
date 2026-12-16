import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Synthetic proxy user; must be set before the config loads.
process.env.AIOSTREAMS_AUTH = 'proxyuser:synthetic-pass-6f1c';
await import('../index.js');
const { proxyNzbs } = await import('../builtins/utils/general.js');
const { unwrapProxyUrl } = await import('./token.js');
const { hashNzbUrl, canonicalNzbHash, sentNzbHash, withPlayPath } =
  await import('../debrid/utils.js');
const { constants } = await import('../utils/index.js');
// Synthetic values only.
const USER = 'proxyuser';
const PASS = 'synthetic-pass-6f1c';
const INDEXER_KEY = 'synthetic0indexer0key0123456789ab';
// A classic newznab t=get URL: canonicalNzbHash keeps only t/id, drops apikey.
const NZB_URL = `http://127.0.0.1:9/api?t=get&id=abc123&apikey=${INDEXER_KEY}`;
const AUTH = `${USER}:${PASS}`;

const tokenOf = (url: string) =>
  new URL(url).pathname.split('/proxy/')[1].split('/')[0];

/** Run proxyNzbs over one synthetic NZB and return the URL it produces. */
async function proxied(url: string, title = 'release'): Promise<string> {
  const nzbs = [{ nzb: url, title, hash: 'h' }] as any;
  await proxyNzbs(nzbs, AUTH);
  return nzbs[0].nzb as string;
}

/** Every base64url-looking run of the URL, decoded, plus the raw URL. */
function readableForms(url: string): string[] {
  const runs = url.match(/[A-Za-z0-9_-]{8,}/g) ?? [];
  return [
    decodeURIComponent(url),
    ...runs.map((r) => Buffer.from(r, 'base64url').toString('latin1')),
  ];
}

describe('proxyNzbs', () => {
  it('hands services a sealed s. token with no credential inside', async () => {
    const url = await proxied(NZB_URL);
    assert.match(tokenOf(url), /^s\.[A-Za-z0-9_-]+$/);
    for (const text of readableForms(url)) {
      for (const secret of [PASS, INDEXER_KEY, '127.0.0.1', USER]) {
        assert.ok(!text.includes(secret), `URL reveals ${secret}`);
      }
    }
  });

  it('produces the same URL for the same NZB across calls', async () => {
    assert.equal(await proxied(NZB_URL), await proxied(NZB_URL));
    assert.notEqual(await proxied(NZB_URL), await proxied(`${NZB_URL}&x=1`));
  });

  it('still unwraps to the upstream URL', async () => {
    const url = await proxied(NZB_URL);
    assert.equal(unwrapProxyUrl(url), NZB_URL);
  });
});

describe('dedup/cached matching ignores the sealed wrapper', () => {
  it('hashNzbUrl (clean) and canonicalNzbHash match the upstream URL', async () => {
    const url = await proxied(NZB_URL);
    assert.equal(hashNzbUrl(url), hashNzbUrl(NZB_URL));
    assert.deepEqual(canonicalNzbHash(url), canonicalNzbHash(NZB_URL));
    // The newznab t=get shape is recognised through the wrapper.
    assert.equal(canonicalNzbHash(url).stable, true);
  });

  it('hashNzbUrl(url, false) and sentNzbHash are stable per NZB', async () => {
    const [a, b] = [await proxied(NZB_URL), await proxied(NZB_URL)];
    assert.equal(a, b);
    assert.equal(hashNzbUrl(a, false), hashNzbUrl(b, false));
    assert.equal(sentNzbHash(a), sentNzbHash(b));
    assert.notEqual(
      sentNzbHash(a),
      sentNzbHash(await proxied(`${NZB_URL}&x=1`))
    );
  });
});

describe('withPlayPath on a sealed URL', () => {
  it('keeps the token intact and still unwraps to the upstream URL', async () => {
    const url = await proxied(NZB_URL);
    const pathed = withPlayPath(url, 'jellyfin');
    assert.equal(tokenOf(pathed), tokenOf(url));
    assert.match(tokenOf(pathed), /^s\.[A-Za-z0-9_-]+$/);
    assert.equal(unwrapProxyUrl(pathed), NZB_URL);
    assert.ok(
      new URL(pathed).searchParams.get(constants.PLAY_PATH_MARKER) ===
        'jellyfin'
    );
  });
});
