import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { redactUrlParams } from './redact.js';

const b64url = (o: unknown) =>
  Buffer.from(JSON.stringify(o)).toString('base64url');
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64');

describe('redactUrlParams', () => {
  it('keeps plain credential params redacted as before', () => {
    assert.equal(
      redactUrlParams('https://idx.example/api?t=search&apikey=abc123&q=x'),
      'https://idx.example/api?t=search&apikey=<redacted>&q=x'
    );
  });

  it('redacts credential params inside a percent-encoded URL', () => {
    const inner = encodeURIComponent(
      'https://idx.example/api?t=get&id=1&apikey=SECRETKEY'
    );
    const out = redactUrlParams(`http://proxy/replay?url=${inner}&x=1`);
    assert.ok(!out.includes('SECRETKEY'), out);
    assert.ok(out.includes('apikey%3D<redacted>'), out);
    assert.ok(out.endsWith('&x=1'), out);
  });

  it('redacts the newznab r= key, plain and encoded', () => {
    assert.equal(
      redactUrlParams('https://idx.example/getnzb/abc.nzb?i=1&r=SECRETKEY'),
      'https://idx.example/getnzb/abc.nzb?i=1&r=<redacted>'
    );
    const inner = encodeURIComponent(
      'https://idx.example/getnzb/abc.nzb&i=1&r=SECRETKEY'
    );
    const out = redactUrlParams(`http://proxy/replay?url=${inner}`);
    assert.ok(!out.includes('SECRETKEY'), out);
    assert.ok(out.includes('r%3D<redacted>'), out);
  });

  it('leaves other single-letter params alone', () => {
    const s = 'https://idx.example/api?t=search&q=r&i=5';
    assert.equal(redactUrlParams(s), s);
  });

  it('redacts a base64url config in an addon URL and keeps the path', () => {
    const cfg = b64url({ debridService: 'x', apiKey: 'dbg_SECRETKEY_123' });
    const out = redactUrlParams(
      `http://comet:8000/${cfg}/stream/movie/tt0111161.json`
    );
    assert.equal(
      out,
      'http://comet:8000/<redacted>/stream/movie/tt0111161.json'
    );
  });

  it('redacts a padded standard-base64 config in a lock key', () => {
    const cfg = b64({ tmdbApiKey: 'SECRET+KEY' });
    const out = redactUrlParams(
      `Redis lock acquired for key: http://h/b/${cfg}/manifest.json`
    );
    assert.ok(!out.includes(cfg), out);
    assert.ok(out.endsWith('/<redacted>/manifest.json'), out);
  });

  it('redacts a JWT whole', () => {
    const jwt = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'user-1234567890' })}.c2lnbmF0dXJlLXNpZ25hdHVyZS1zaWduYXR1cmU`;
    assert.equal(redactUrlParams(`bearer ${jwt} end`), 'bearer <redacted> end');
  });

  it('redacts a standard-base64 config whole when it contains slashes', () => {
    const cfg = b64({ name: 'Example???', apiKey: 'SECRET' });
    assert.ok(cfg.includes('/'), cfg);
    const out = redactUrlParams(`http://h/${cfg}/manifest.json`);
    assert.equal(out, 'http://h/<redacted>/manifest.json');
  });

  it('keeps the path after a long config with many slashes', () => {
    const cfg = b64({ blob: '?'.repeat(600), apiKey: 'SECRET' });
    assert.ok(cfg.split('/').length > 40, 'needs many slashes');
    const out = redactUrlParams(`http://h/${cfg}/stream/movie/tt1.json`);
    assert.equal(out, 'http://h/<redacted>/stream/movie/tt1.json');
  });

  it('redacts a config whose slashes are percent-encoded', () => {
    const cfg = encodeURIComponent(
      b64({ name: 'Example???', apiKey: 'SECRET' })
    );
    assert.ok(cfg.includes('%2F'), cfg);
    const out = redactUrlParams(`http://h/x?config=${cfg}&y=1`);
    assert.equal(out, 'http://h/x?config=<redacted>&y=1');
  });

  it('redacts credentials behind repeated URL encoding', () => {
    const once = encodeURIComponent(
      'https://idx.example/api?t=get&apikey=SECRET1'
    );
    const twice = encodeURIComponent(`http://proxy/replay?url=${once}`);
    const nab = encodeURIComponent(
      encodeURIComponent('https://idx.example/getnzb/a.nzb?i=1&r=SECRET2')
    );
    const out = redactUrlParams(`http://outer/go?u=${twice}&v=${nab}`);
    assert.ok(!out.includes('SECRET1'), out);
    assert.ok(!out.includes('SECRET2'), out);
  });

  it('redacts a short-payload JWT with its signature', () => {
    const jwt = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: '1' })}.c2ln`;
    assert.equal(redactUrlParams(`t=${jwt} end`), 't=<redacted> end');
  });

  it('redacts a URL-encoded standard-base64 config with plus signs', () => {
    const cfg = encodeURIComponent(
      b64({ name: 'Example>>>', apiKey: 'FAKEKEY' })
    );
    assert.ok(cfg.includes('%2B'), cfg);
    const out = redactUrlParams(`http://h/a/${cfg}/manifest.json`);
    assert.equal(out, 'http://h/a/<redacted>/manifest.json');
  });

  it('looks inside the value of an ordinary encoded param', () => {
    const s = encodeURIComponent(
      'http://proxy/?url=' +
        encodeURIComponent('https://idx/?apikey=FAKEKEY&t=1')
    );
    const out = redactUrlParams(`http://outer/go?u=${s}`);
    assert.ok(!out.includes('FAKEKEY'), out);
    assert.ok(out.includes('t%253D1'), out);
  });

  it('keeps redacting through a deeper-encoded ampersand in a credential', () => {
    const s = encodeURIComponent('https://idx/?password=FIRST%26FAKEKEY&t=1');
    const out = redactUrlParams(`http://outer/go?u=${s}`);
    assert.ok(!out.includes('FAKEKEY'), out);
    assert.ok(out.includes('%26t%3D1'), out);
  });

  it('does not touch identifiers that merely contain eyJ', () => {
    for (const s of [
      'KeyJSONDeserializationErrorKeyJSONDeserializationError',
      'https://keyjunctionstreaming.example/manifest.json',
    ]) {
      assert.equal(redactUrlParams(s), s);
    }
  });

  it('redacts every config in a dotted or slash-separated chain', () => {
    const auth = b64url({ user: 'u', password: 'FAKEPASS' });
    const data = b64url({ nzb: 'https://idx/getnzb/a.nzb?i=1&r=FAKEKEY2' });
    const out = redactUrlParams(`http://h/nzb/u.${auth}.${data}/file.mkv`);
    assert.ok(!out.includes('FAKEPASS') && !out.includes(data), out);
    assert.ok(out.endsWith('/file.mkv'), out);
    const two = redactUrlParams(`http://h/${auth}/${data}/manifest.json`);
    assert.equal(two, 'http://h/<redacted>/<redacted>/manifest.json');
  });

  it('redacts a config inside a twice-encoded URL', () => {
    const cfg = b64({ name: 'Example???>>>', apiKey: 'FAKEKEY' });
    const inner = encodeURIComponent(
      encodeURIComponent(`https://addon/${cfg}/manifest.json`)
    );
    const out = redactUrlParams(`http://outer/go?u=${inner}`);
    assert.ok(!out.includes('FAKEKEY'), out);
    assert.ok(out.includes('<redacted>'), out);
    const encodedCfg = encodeURIComponent(encodeURIComponent(cfg));
    assert.ok(!out.includes(encodedCfg.slice(0, 20)), out);
  });

  it('redacts pretty-printed JSON configs and JWTs', () => {
    const pretty = (o: unknown) =>
      Buffer.from(JSON.stringify(o, null, 2)).toString('base64url');
    const jwt = `${pretty({ alg: 'HS256', typ: 'JWT' })}.${pretty({ sub: '1' })}.c2lnbmF0dXJl`;
    assert.equal(redactUrlParams(`bearer ${jwt}`), 'bearer <redacted>');
    const cfg = pretty({ apiKey: 'FAKEKEY' });
    assert.equal(redactUrlParams(`http://h/${cfg}/x`), 'http://h/<redacted>/x');
  });

  it('leaves ordinary words with those prefixes alone', () => {
    const s = 'ewokVillageConstructionCrew eyAndEarTrainingExercises';
    assert.equal(redactUrlParams(s), s);
  });

  it('masks a userinfo password that contains an encoded param', () => {
    const out = redactUrlParams(
      'https://alice:FAKEPASS%3Ftoken%3Dmore@webdav.example/a/b.mkv'
    );
    assert.equal(out, 'https://alice:<redacted>@webdav.example/a/b.mkv');
  });

  it('stays fast on adversarial input', () => {
    const inputs = [
      '%3F' + 'token'.repeat(10000),
      '%3F' + 'token'.repeat(10000) + '%3D',
      'eyJ' + 'A/'.repeat(20000),
      '%253F' + 'a'.repeat(50000),
      'eyJ' + '='.repeat(32000) + 'A',
      'eyJ' + '%2F'.repeat(20000),
      '%3Fu%3D'.repeat(8000),
      '%3Ftoken%3D' + '%2526'.repeat(10000),
      'ewo' + 'A/'.repeat(20000),
      'eyJ' + '%25252F'.repeat(8000),
      ('eyJ' + 'A'.repeat(20) + '/').repeat(2000),
    ];
    for (const input of inputs) {
      const start = performance.now();
      redactUrlParams(input);
      assert.ok(
        performance.now() - start < 250,
        `slow on ${input.slice(0, 12)}`
      );
    }
  });

  it('leaves ordinary text and short tokens alone', () => {
    const s =
      'Applied basic filters in 295.00ms, removed 544 streams (eyJ short)';
    assert.equal(redactUrlParams(s), s);
  });
});
