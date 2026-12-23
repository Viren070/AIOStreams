import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Subtitle } from '../db/schemas.js';
import {
  decodeSubtitle,
  dedupeByContent,
  dedupeByIdentity,
  subtitleFingerprint,
  subtitleIdentityKeys,
} from './subtitle-deduplicator.js';

const sub = (id: string, url: string, lang = 'eng'): Subtitle => ({
  id,
  url,
  lang,
});

const SRT = `1
00:00:01,000 --> 00:00:03,500
<i>Hello there.</i>

2
00:00:04,000 --> 00:00:06,000
General Kenobi!
`;

const VTT = `WEBVTT

NOTE converted from SRT

intro
00:00:01.000 --> 00:00:03.500 align:start
Hello there.

00:04.000 --> 00:06.000
General   Kenobi!
`;

describe('subtitleIdentityKeys', () => {
  it('reads the OpenSubtitles file ID from known download hosts', () => {
    const keys = subtitleIdentityKeys(
      sub(
        'a',
        'https://dl.opensubtitles.org/en/download/src-api/vrf-19f10c61/file/1958538692.srt'
      )
    );
    assert.ok(keys.includes('opensubtitles:1958538692'));
  });

  it('ignores /file/<n> on unrelated hosts', () => {
    const keys = subtitleIdentityKeys(
      sub('a', 'https://example.com/file/1958538692')
    );
    assert.deepEqual(keys, ['url:https://example.com/file/1958538692']);
  });
});

describe('dedupeByIdentity', () => {
  it('drops repeated URLs and the same OpenSubtitles file from another addon', () => {
    const result = dedupeByIdentity([
      sub(
        'subsense',
        'https://dl.opensubtitles.org/en/download/src-api/vrf-1/file/1958538703.srt'
      ),
      sub(
        'os-v3',
        'https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/1958538703'
      ),
      sub('subdl', 'https://subdl.example/a.srt'),
      sub('subdl-again', 'https://subdl.example/a.srt'),
      sub('other', 'https://subdl.example/b.srt'),
    ]);
    assert.deepEqual(
      result.map((s) => s.id),
      ['subsense', 'subdl', 'other']
    );
  });
});

describe('subtitleFingerprint', () => {
  it('matches the same cues packaged as SRT and WebVTT', () => {
    assert.equal(subtitleFingerprint(SRT), subtitleFingerprint(VTT));
  });

  it('ignores CRLF and a BOM', () => {
    assert.equal(
      subtitleFingerprint('\uFEFF' + SRT.replace(/\n/g, '\r\n')),
      subtitleFingerprint(SRT)
    );
  });

  it('keeps the same text with different timings apart', () => {
    const shifted = SRT.replace('00:00:01,000', '00:00:02,000');
    assert.notEqual(subtitleFingerprint(shifted), subtitleFingerprint(SRT));
  });

  it('tells different text apart', () => {
    assert.notEqual(
      subtitleFingerprint(SRT.replace('General Kenobi!', 'Generale Kenobi!')),
      subtitleFingerprint(SRT)
    );
  });

  it('gives no fingerprint to a body without cues', () => {
    assert.equal(
      subtitleFingerprint('<html>Just a moment...</html>'),
      undefined
    );
  });

  it('stays fast on unclosed tags', () => {
    const cue = '1\n00:00:01,000 --> 00:00:02,000\n';
    const started = Date.now();
    subtitleFingerprint(cue + '<'.repeat(80000) + '{\\'.repeat(80000));
    assert.ok(Date.now() - started < 500);
  });
});

describe('decodeSubtitle', () => {
  it('reads Windows-1252 files the same as UTF-8 ones', () => {
    const text = '1\n00:00:01,000 --> 00:00:02,000\nPerché è così\n';
    const utf8 = new TextEncoder().encode(text);
    const cp1252 = Uint8Array.from(
      [...text].map(
        (c) => ({ é: 0xe9, è: 0xe8, ì: 0xec })[c] ?? c.charCodeAt(0)
      )
    );
    assert.equal(decodeSubtitle(cp1252), decodeSubtitle(utf8));
  });
});

describe('dedupeByContent', () => {
  const files: Record<string, string> = {
    'https://a.example/1.srt': SRT,
    'https://b.example/1.vtt': VTT,
    'https://c.example/other.srt': SRT.replace('Hello', 'Bye'),
    'https://d.example/ita.srt': SRT,
  };
  const fetched: string[] = [];
  const fetchText = async (url: string) => {
    fetched.push(url);
    if (url.includes('broken')) throw new Error('timeout');
    return files[url];
  };

  it('drops files with the same text in the same language only', async () => {
    const result = await dedupeByContent(
      [
        sub('a', 'https://a.example/1.srt'),
        sub('b', 'https://b.example/1.vtt'),
        sub('c', 'https://c.example/other.srt'),
        sub('d', 'https://d.example/ita.srt', 'ita'),
      ],
      40,
      fetchText
    );
    assert.deepEqual(
      result.map((s) => s.id),
      ['a', 'c', 'd']
    );
    // a language with a single subtitle has nothing to compare against
    assert.ok(!fetched.includes('https://d.example/ita.srt'));
  });

  it('keeps files that cannot be downloaded', async () => {
    const result = await dedupeByContent(
      [
        sub('a', 'https://a.example/broken-1.srt'),
        sub('b', 'https://a.example/broken-2.srt'),
      ],
      40,
      fetchText
    );
    assert.equal(result.length, 2);
  });

  it('downloads at most maxFiles files', async () => {
    fetched.length = 0;
    const many = Array.from({ length: 5 }, (_, i) =>
      sub(`s${i}`, `https://limit.example/${i}.srt`)
    );
    const result = await dedupeByContent(many, 2, fetchText);
    assert.equal(fetched.length, 2);
    assert.equal(result.length, 5);
  });

  it('answers at the deadline and keeps subtitles it could not compare', async () => {
    const slow = async (url: string) => {
      if (url.includes('slow')) await new Promise((r) => setTimeout(r, 300));
      return SRT;
    };
    const started = Date.now();
    const result = await dedupeByContent(
      [
        sub('fast-1', 'https://deadline.example/fast-1.srt'),
        sub('fast-2', 'https://deadline.example/fast-2.srt'),
        sub('slow', 'https://deadline.example/slow.srt'),
      ],
      40,
      slow,
      50
    );
    assert.ok(Date.now() - started < 250);
    assert.deepEqual(
      result.map((s) => s.id),
      ['fast-1', 'slow']
    );
  });

  it('keeps bodies without cues, even when they are the same', async () => {
    const page = async () => '<html>Just a moment...</html>';
    const result = await dedupeByContent(
      [
        sub('p1', 'https://page.example/1.srt'),
        sub('p2', 'https://page.example/2.srt'),
      ],
      40,
      page
    );
    assert.equal(result.length, 2);
  });

  it('drops queued downloads at the deadline', async () => {
    const asked: string[] = [];
    const slow = async (url: string) => {
      asked.push(url);
      await new Promise((r) => setTimeout(r, 100));
      return SRT;
    };
    const many = Array.from({ length: 8 }, (_, i) =>
      sub(`q${i}`, `https://queue.example/${i}.srt`)
    );
    const result = await dedupeByContent(many, 40, slow, 20);
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(asked.length, 6);
    assert.equal(result.length, 8);
  });
});

describe('dedupeByContent file limit', () => {
  it('shares the limit between languages', async () => {
    const asked: string[] = [];
    const record = async (url: string) => {
      asked.push(url);
      return undefined;
    };
    await dedupeByContent(
      [
        ...Array.from({ length: 6 }, (_, i) =>
          sub(`e${i}`, `https://share.example/eng-${i}.srt`)
        ),
        sub('i0', 'https://share.example/ita-0.srt', 'ita'),
        sub('i1', 'https://share.example/ita-1.srt', 'ita'),
      ],
      4,
      record
    );
    assert.deepEqual(asked.sort(), [
      'https://share.example/eng-0.srt',
      'https://share.example/eng-1.srt',
      'https://share.example/ita-0.srt',
      'https://share.example/ita-1.srt',
    ]);
  });
});
