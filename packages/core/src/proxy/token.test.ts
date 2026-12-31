import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Synthetic proxy user; must be set before the config loads.
process.env.AIOSTREAMS_AUTH = 'proxyuser:synthetic-pass-6f1c';
await import('../index.js');
const { BuiltinProxy } = await import('./builtin.js');
const { decodeProxyToken, sealProxyToken, unwrapNzbSource, unwrapProxyUrl } =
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
  const forms = [decodeURIComponent(url)];
  for (const run of runs) {
    for (const enc of ['base64', 'base64url'] as const) {
      forms.push(Buffer.from(run, enc).toString('latin1'));
    }
  }
  return forms;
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

  it('leaves a u link readable only as the saved source of an NZB', async () => {
    const at = (token: string) =>
      `http://localhost:3000/api/v1/proxy/${token}/release.nzb`;
    const u = `u.${toUrlSafeBase64(rawAuth)}.${toUrlSafeBase64(rawData)}`;
    assert.equal(unwrapNzbSource(at(u)), NZB_URL);
    assert.equal(unwrapProxyUrl(at(u)), at(u));
    // The library entry it names is still found by a new link's hash.
    assert.equal(hashNzbUrl(at(u)), hashNzbUrl(await nzbProxyUrl()));
    assert.equal(unwrapNzbSource(await nzbProxyUrl()), NZB_URL);
    for (const token of [`x.${u.slice(2)}`, `${u}.signature`, 'u.a.b', 'u..']) {
      assert.equal(unwrapNzbSource(at(token)), at(token));
    }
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

  it('refuses a valid sealed body placed in a non-sealed mode', () => {
    // The sealed body carries no key material: in an e-mode (or legacy
    // two-part) position it is not AES-CBC ciphertext and must not decode.
    const body = sealProxyToken(rawAuth, rawData).slice(2);
    assert.equal(decodeProxyToken(`e.${body}.${body}`), null);
    assert.equal(decodeProxyToken(`${body}.${body}`), null);
  });

  it('refuses a sealed token with another prefix case or an extra segment', () => {
    const token = sealProxyToken(rawAuth, rawData);
    assert.ok(decodeProxyToken(token));
    assert.equal(decodeProxyToken(`S${token.slice(1)}`), null);
    assert.equal(decodeProxyToken(`${token}.x`), null);
  });

  it('refuses the legacy base64 u form even for a real user', () => {
    const u = `u.${toUrlSafeBase64(rawAuth)}.${toUrlSafeBase64(rawData)}`;
    assert.equal(decodeProxyToken(u), null);
    // The old prefix-less two-part base64 form is refused the same way.
    assert.equal(
      decodeProxyToken(
        `${toUrlSafeBase64(rawAuth)}.${toUrlSafeBase64(rawData)}`
      ),
      null
    );
  });

  it('refuses a sealed payload that is not {a: string, d: string}', () => {
    const seal = (payload: unknown) =>
      `s.${sealString(JSON.stringify(payload))}`;
    assert.equal(decodeProxyToken(seal({ a: 1, d: rawData })), null);
    assert.equal(decodeProxyToken(seal({ a: rawAuth, d: 2 })), null);
    assert.equal(decodeProxyToken(seal({ a: rawAuth })), null); // missing d
    assert.equal(decodeProxyToken(seal([rawAuth, rawData])), null); // array
    assert.equal(decodeProxyToken(`s.${sealString('not json')}`), null);
  });

  it('binds each NZB to its own token and unwraps to its own URL', () => {
    const a = sealProxyToken(
      rawAuth,
      JSON.stringify({ url: NZB_URL, type: 'nzb' })
    );
    const b = sealProxyToken(
      rawAuth,
      JSON.stringify({ url: `${NZB_URL}x`, type: 'nzb' })
    );
    assert.notEqual(a, b);
    assert.equal(JSON.parse(decodeProxyToken(a)!.rawData).url, NZB_URL);
    assert.equal(JSON.parse(decodeProxyToken(b)!.rawData).url, `${NZB_URL}x`);
    assert.equal(
      unwrapProxyUrl(`http://localhost:3000/proxy/${a}/x.nzb`),
      NZB_URL
    );
    assert.equal(
      unwrapProxyUrl(`http://localhost:3000/proxy/${b}/x.nzb`),
      `${NZB_URL}x`
    );
  });
});

describe('sealString / openString', () => {
  const key = Buffer.alloc(32, 0x42);
  const otherKey = Buffer.alloc(32, 0x17);

  const flip = (raw: Buffer, i: number): string => {
    const b = Buffer.from(raw);
    b[i] ^= 1;
    return b.toString('base64url');
  };

  it('is deterministic for a key and across instances sharing it', () => {
    const a = sealString('release', key);
    const b = sealString('release', key);
    // A second "instance" is just another Buffer holding the same key bytes.
    const c = sealString('release', Buffer.from(key));
    assert.equal(a, b);
    assert.equal(b, c);
    assert.equal(sealString('release2', key) === a, false);
  });

  it('separates keys: different keys never cross-open', () => {
    const a = sealString('release', key);
    const b = sealString('release', otherKey);
    assert.notEqual(a, b);
    assert.equal(openString(a, otherKey), null);
    assert.equal(openString(b, key), null);
    assert.equal(openString(a, key), 'release');
    assert.equal(openString(b, otherKey), 'release');
  });

  it('rejects a single flipped bit in the nonce, tag or ciphertext', () => {
    const raw = Buffer.from(sealString('release', key), 'base64url');
    // nonce [0,12), tag [12,28), ciphertext [28,...)
    for (const i of [0, 11, 12, 27, 28, raw.length - 1]) {
      assert.equal(openString(flip(raw, i), key), null, `bit flip at ${i}`);
    }
  });

  it('rejects a token with one byte appended or removed', () => {
    const raw = Buffer.from(sealString('release', key), 'base64url');
    const appended = Buffer.concat([raw, Buffer.from([0])]).toString(
      'base64url'
    );
    const removed = raw.subarray(0, raw.length - 1).toString('base64url');
    assert.equal(openString(appended, key), null);
    assert.equal(openString(removed, key), null);
  });

  it('rejects tokens reassembled with a 4, 8 or 12 byte tag', () => {
    const raw = Buffer.from(sealString('release', key), 'base64url');
    const nonce = raw.subarray(0, 12);
    const ciphertext = raw.subarray(28);
    for (const tagLen of [4, 8, 12]) {
      const reassembled = Buffer.concat([
        nonce,
        Buffer.alloc(tagLen, 0xaa),
        ciphertext,
      ]).toString('base64url');
      assert.equal(openString(reassembled, key), null, `tag length ${tagLen}`);
    }
  });

  it('rejects truncated and empty inputs', () => {
    // Fewer than the 28 raw bytes a nonce+tag needs.
    assert.equal(
      openString(Buffer.alloc(27, 1).toString('base64url'), key),
      null
    );
    assert.equal(openString('', key), null);
    assert.equal(openString('s.', key), null);
  });

  it('accepts only the spelling it writes', () => {
    const body = sealString('release', key);
    assert.equal(openString(body, key), 'release');
    const std = Buffer.from(body, 'base64url')
      .toString('base64')
      .replace(/=+$/, '');
    const spellings = [
      `${body}=`,
      `${body}==`,
      `${body}+`,
      `${body}/`,
      `${body.slice(0, 8)} ${body.slice(8)}`,
      `${body.slice(0, 8)}.${body.slice(8)}`,
      std, // the standard-base64 spelling, where it differs from base64url
    ];
    for (const spelling of spellings) {
      if (spelling === body) continue;
      assert.equal(
        openString(spelling, key),
        null,
        `accepted ${JSON.stringify(spelling.slice(-8))}`
      );
    }
  });
});
