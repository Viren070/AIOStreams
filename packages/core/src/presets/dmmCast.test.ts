import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the parser's dependency graph.
import '../index.js';
import { DMMCastPreset } from './dmmCast.js';
import type { ParsedStream, Stream } from '../db/index.js';

// parse() reads runtime config, so call the DMM Cast hooks directly, after the
// same title-to-description fallback that parse() applies first.
const parser = Object.create(DMMCastPreset.getParser().prototype) as {
  getService(stream: Stream, parsed: ParsedStream): ParsedStream['service'];
  getInLibrary(stream: Stream, parsed: ParsedStream): boolean;
};

function parse(stream: Stream) {
  stream.description = stream.description || stream.title;
  const parsed = {} as ParsedStream;
  return {
    service: parser.getService(stream, parsed),
    library: parser.getInLibrary(stream, parsed),
  };
}

// Streams in the shapes DMM Cast sends: the "Cast a file" entry names its
// provider in `name`; every other stream ends its title with "🎬 DMM Cast <tag>"
// (plus " (Yours)" for the user's own casts).
const providers = [
  ['RD', 'realdebrid'],
  ['TB', 'torbox'],
  ['PM', 'premiumize'],
  ['AD', 'alldebrid'],
  ['DL', 'debridlink'],
  ['OC', 'offcloud'],
  ['EN', 'easynews'],
] as const;

describe('DMM Cast service detection', () => {
  for (const [tag, service] of providers) {
    it(`maps ${tag} streams to ${service}`, () => {
      const cast = parse({
        name: `DMM Cast ${tag} ✨`,
        title: 'Cast a file inside a torrent',
        externalUrl: 'https://debridmediamanager.com/movie/tt0120737',
      } as Stream);
      assert.deepEqual(cast.service, { id: service, cached: true });

      const other = parse({
        name: '4K • HEVC • 106.27 GB',
        title: `Some.Movie.2001.2160p.UHD.BluRay.REMUX.mkv\nTrueHD 7.1 • 🇬🇧\n🎬 DMM Cast ${tag}`,
        url: 'https://example.com/file.mkv',
      } as Stream);
      assert.deepEqual(other.service, { id: service, cached: true });
      assert.equal(other.library, false);

      const own = parse({
        name: '1080p • AVC • 8.20 GB',
        title: `Some.Movie.2001.1080p.BluRay.x264.mkv\n🎬 DMM Cast ${tag} (Yours)`,
        url: 'https://example.com/file.mkv',
      } as Stream);
      assert.deepEqual(own.service, { id: service, cached: true });
      assert.equal(own.library, true);
    });
  }

  it('ignores provider-like letters in release titles', () => {
    const tb = parse({
      name: '4K • HEVC • 61.03 GB',
      title:
        'THE.LORD.OF.THE.RINGS.2001.2160p.UHD.BluRay.REMUX.mkv\n🎬 DMM Cast TB',
      url: 'https://example.com/file.mkv',
    } as Stream);
    assert.deepEqual(tb.service, { id: 'torbox', cached: true });
  });

  it('ignores provider-like letters in release group names', () => {
    const pm = parse({
      name: '720p • AVC • 1.10 GB',
      title: 'Some.Show.S01E01.720p.HDTV.x264-TBS.mkv\n🎬 DMM Cast PM',
      url: 'https://example.com/file.mkv',
    } as Stream);
    assert.deepEqual(pm.service, { id: 'premiumize', cached: true });
  });
});
