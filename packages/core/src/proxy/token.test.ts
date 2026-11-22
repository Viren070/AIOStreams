import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Synthetic proxy user; must be set before the config loads.
process.env.AIOSTREAMS_AUTH = 'proxyuser:synthetic-pass-6f1c';
await import('../index.js');
const { BuiltinProxy } = await import('./builtin.js');
const { decodeProxyToken, sealProxyToken, unwrapProxyUrl } =
  await import('./token.js');
const { openString, sealString } = await import('../utils/crypto.js');
const { toUrlSafeBase64 } = await import('../utils/general.js');
const { hashNzbUrl } = await import('../debrid/utils.js');
const { proxyNzbs } = await import('../builtins/utils/general.js');
const { constants } = await import('../utils/index.js');
// Synthetic values only.
const USER = 'proxyuser';
const PASS = 'synthetic-pass-6f1c';
const INDEXER_KEY = 'synthetic0indexer0key0123456789ab';
const NZB_URL = `http://127.0.0.1:9/getnzb/abc123.nzb&i=1&r=${INDEXER_KEY}`;

const proxy = () =>
  new BuiltinProxy({
    id: constants.BUILTIN_SERVICE,
    enabled: true,
    url: 'http://localhost:3000',
    credentials: `${USER}:${PASS}`,
  } as any);

async function nzbProxyUrl(url = NZB_URL): Promise<string> {
  const urls = await proxy().generateUrls(
    [{ url, filename: 'release.nzb', type: 'nzb' }],
    false
  );
  assert.ok(Array.isArray(urls));
  return urls[0];
}

const tokenOf = (url: string) =>
  new URL(url).pathname.split('/proxy/')[1].split('/')[0];

/** Every base64url-looking run of the URL, decoded, plus the raw URL. */
function readableForms(url: string): string[] {
  const runs = url.match(/[A-Za-z0-9_-]{8,}/g) ?? [];
  return [
    decodeURIComponent(url),
    ...runs.map((r) => Buffer.from(r, 'base64url').toString('latin1')),
  ];
}

describe('NZB proxy URLs (unencrypted mode)', () => {
  it('do not expose the credentials or the indexer URL', async () => {
    const url = await nzbProxyUrl();
    assert.match(tokenOf(url), /^s\.[A-Za-z0-9_-]+$/);
    for (const text of readableForms(url)) {
      for (const secret of [PASS, INDEXER_KEY, '127.0.0.1', USER]) {
        assert.ok(!text.includes(secret), `URL reveals ${secret}`);
      }
    }
  });

  it('stay the same for the same NZB, so a service hash matches', async () => {
    const [a, b] = [await nzbProxyUrl(), await nzbProxyUrl()];
    assert.equal(a, b);
    assert.equal(hashNzbUrl(a, false), hashNzbUrl(b, false));
    assert.notEqual(a, await nzbProxyUrl(NZB_URL + 'x'));
  });

  it('decode for the server to the original auth and NZB URL', async () => {
    const url = await nzbProxyUrl();
    const decoded = decodeProxyToken(tokenOf(url));
    assert.ok(decoded);
    assert.equal(decoded.encrypted, true);
    assert.deepEqual(JSON.parse(decoded.rawAuth), {
      username: USER,
      password: PASS,
    });
    assert.equal(JSON.parse(decoded.rawData).url, NZB_URL);
    assert.equal(JSON.parse(decoded.rawData).type, 'nzb');
    // Library aliasing and RemuxDB lookups unwrap to the URL behind the proxy.
    assert.equal(unwrapProxyUrl(url), NZB_URL);
    assert.equal(hashNzbUrl(url), hashNzbUrl(NZB_URL));
  });

  it('are what proxyNzbs hands to services', async () => {
    const nzbs = [{ nzb: NZB_URL, title: 'release', hash: 'h' }] as any;
    await proxyNzbs(nzbs, `${USER}:${PASS}`);
    assert.match(tokenOf(nzbs[0].nzb), /^s\./);
    assert.equal(unwrapProxyUrl(nzbs[0].nzb), NZB_URL);
  });
});

describe('decodeProxyToken', () => {
  const rawAuth = JSON.stringify({ username: USER, password: PASS });
  const rawData = JSON.stringify({ url: NZB_URL, type: 'nzb' });

  it('rejects every single-character change to a sealed token', () => {
    const token = sealProxyToken(rawAuth, rawData);
    const body = token.slice(2);
    for (let i = 0; i < body.length; i++) {
      const c = body[i] === 'A' ? 'B' : 'A';
      const tampered = `s.${body.slice(0, i)}${c}${body.slice(i + 1)}`;
      // Includes flips of the unused bits of the last character: they decode
      // to the same bytes, but are not the spelling sealString wrote.
      assert.equal(decodeProxyToken(tampered), null, `flip at ${i}`);
    }
    assert.equal(decodeProxyToken(token.slice(0, -4)), null, 'truncated');
    assert.equal(decodeProxyToken(`${token}.x`), null, 'extra segment');
    assert.equal(decodeProxyToken('s.'), null, 'empty');
  });

  it('accepts only the canonical spelling, so a token has one URL', () => {
    const body = sealProxyToken(rawAuth, rawData).slice(2);
    assert.ok(decodeProxyToken(`s.${body}`));
    const spellings = [
      `${body.slice(0, 40)}*${body.slice(40)}`, // Node skips this character
      `${body.slice(0, 40)}!${body.slice(40)}`,
      `${body}~`,
      `${body}=`, // padding
      `${body}==`,
      ` ${body}`,
    ];
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (const c of alphabet) {
      const last = `${body.slice(0, -1)}${c}`;
      // Same bytes, different final character (unused bits).
      if (
        c !== body.at(-1) &&
        Buffer.from(last, 'base64url').equals(Buffer.from(body, 'base64url'))
      ) {
        spellings.push(last);
      }
    }
    for (const spelling of spellings) {
      assert.equal(
        decodeProxyToken(`s.${spelling}`),
        null,
        `accepted ${JSON.stringify(spelling.slice(-6))}`
      );
    }
  });

  it('rejects a token sealed with another key', () => {
    const other = Buffer.alloc(32, 7);
    const forged = `s.${sealString(JSON.stringify({ a: rawAuth, d: rawData }), other)}`;
    assert.equal(decodeProxyToken(forged), null);
    assert.equal(openString(forged.slice(2), other) !== null, true);
  });

  it('binds the credentials to one destination', () => {
    // Auth from one token cannot be paired with another destination.
    const a = sealProxyToken(rawAuth, rawData).slice(2);
    const b = sealProxyToken(
      rawAuth,
      JSON.stringify({ url: 'http://169.254.169.254/', type: 'stream' })
    ).slice(2);
    const half = Math.floor(a.length / 2);
    assert.equal(
      decodeProxyToken(`s.${a.slice(0, half)}${b.slice(half)}`),
      null
    );
  });

  it('refuses the legacy unsigned u mode and unknown modes', () => {
    const u = `u.${toUrlSafeBase64(rawAuth)}.${toUrlSafeBase64(rawData)}`;
    assert.equal(decodeProxyToken(u), null);
    assert.equal(decodeProxyToken(`x.${u.slice(2)}`), null);
    assert.equal(decodeProxyToken(`${u}.signature`), null);
  });

  it('still decodes encrypted e tokens', async () => {
    const urls = await proxy().generateUrls([
      { url: 'http://127.0.0.1:9/video.mkv', filename: 'v.mkv' },
    ]);
    assert.ok(Array.isArray(urls));
    const token = tokenOf(urls[0]);
    assert.match(token, /^e\./);
    const decoded = decodeProxyToken(token);
    assert.equal(
      JSON.parse(decoded!.rawData).url,
      'http://127.0.0.1:9/video.mkv'
    );
    // The legacy two-part form is the same encryption without the prefix.
    assert.ok(decodeProxyToken(token.slice(2)));
  });
});
