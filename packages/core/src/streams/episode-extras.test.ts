import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import type { ParsedFile, ParsedStream } from '../db/schemas.js';
import { isUnnumberedSingleFile } from './episode-extras.js';

function stream(
  fields: Partial<ParsedStream> & { parsedFile?: Partial<ParsedFile> }
): ParsedStream {
  return {
    ...fields,
    parsedFile: {
      title: 'Show Name',
      audioChannels: [],
      visualTags: [],
      audioTags: [],
      languages: [],
      ...fields.parsedFile,
    },
  } as ParsedStream;
}

const lone = (filename: string, numbers: number[]) =>
  isUnnumberedSingleFile(stream({ filename }), numbers);

describe('isUnnumberedSingleFile', () => {
  it('flags a lone file with no season or episode', () => {
    const movie = stream({
      filename: 'Show Name Movie (2019) BDRip 720p.mkv',
      folderName: 'Show Name (Movie) / 2019 / BDRip',
      size: 5_000_000_000,
    });
    assert.equal(isUnnumberedSingleFile(movie, [14]), true);
  });

  it('keeps a file whose addon reported a larger folder', () => {
    const packFile = stream({
      filename: 'Show Name Bonus.mkv',
      folderName: 'Show Name Complete',
      size: 500_000_000,
      folderSize: 20_000_000_000,
    });
    assert.equal(isUnnumberedSingleFile(packFile, [14]), false);
  });

  it('keeps a result whose file is not known', () => {
    const release = stream({
      filename: 'Show Name / 2017 / TV / WEB-DL 720p',
      size: 40_000_000_000,
    });
    assert.equal(isUnnumberedSingleFile(release, [14]), false);
  });

  it('keeps a file that carries a requested number on its own', () => {
    assert.equal(lone('Show Name 14.mkv', [14]), false);
    assert.equal(lone('Show_Name_014_720p.mp4', [14]), false);
    assert.equal(lone('Show.Name.14.720p.mkv', [14]), false);
    assert.equal(lone('Show Name #14.mkv', [14]), false);
    assert.equal(lone('Show Name 923.mkv', [32, 923]), false);
    // full-width digits
    assert.equal(lone('Show Name 第１４話.mkv', [14]), false);
    assert.equal(lone('Сериал №5.avi', [5]), false);
    assert.equal(lone('Сериал - №05.mkv', [5]), false);
  });

  it('takes a number glued to a word or a non-unit suffix', () => {
    assert.equal(
      lone('[Group] Show Name - 12END (BS11 1280x720 x264 AAC).mp4', [12]),
      false
    );
    assert.equal(lone('Show_Name_12END.mkv', [12]), false);
    assert.equal(lone('Show Name 24Fin.mkv', [24]), false);
    assert.equal(lone('ShowName05.mkv', [5]), false);
    assert.equal(lone('Name005.avi', [5]), false);
  });

  it('does not take a number inside another one for the episode', () => {
    assert.equal(lone('Show Name 140.mkv', [14]), true);
    assert.equal(lone('Show Name 2019.mkv', [19]), true);
    assert.equal(lone('Show Name x264.mkv', [264]), true);
    assert.equal(lone('Show Name 1080p.mkv', [1080]), true);
    assert.equal(lone('Show Name OVA №1.mkv', [2]), true);
  });

  it('does not take a number after a short tag or before a unit', () => {
    assert.equal(lone('Show.Name.OVA.AC3.mkv', [3]), true);
    assert.equal(lone('Show.Name.OVA.MP3.mkv', [3]), true);
    assert.equal(lone('Show.Name.2160p.HDR10.mkv', [10]), true);
    assert.equal(lone('Show.Name.S01.mkv', [1]), true);
    assert.equal(lone('Show Name OVA v2.mkv', [2]), true);
    assert.equal(lone('Show Name OVA 4K.mkv', [4]), true);
    assert.equal(lone('Show Name OVA [AAC 2ch].mkv', [2]), true);
  });

  it('does not take audio, codec or bit depth numbers for the episode', () => {
    assert.equal(lone('Show Name 10bit.mkv', [10]), true);
    assert.equal(lone('Show Name 10-bit.mkv', [10]), true);
    assert.equal(lone('Show.Name.1080p.WEB.DDP5.1.mkv', [1]), true);
    assert.equal(lone('Show.Name.1080p.WEB.DDP5.1.mkv', [5]), true);
    assert.equal(lone('Show Name AAC 2.0.mkv', [2]), true);
    assert.equal(lone('Show.Name.H.264.mkv', [264]), true);
    assert.equal(lone('Show.Name.1.8bit.mkv', [1]), false);
    assert.equal(lone('Show.Name.1.8.bit.mkv', [1]), false);
  });

  it('leaves numbered and dated results to the other checks', () => {
    assert.equal(
      isUnnumberedSingleFile(
        stream({
          filename: 'Show Name 02.mkv',
          parsedFile: { episodes: [2] },
        }),
        [14]
      ),
      false
    );
    assert.equal(
      isUnnumberedSingleFile(
        stream({
          filename: 'Show Name 2.mkv',
          parsedFile: { seasons: [2] },
        }),
        [14]
      ),
      false
    );
    assert.equal(
      isUnnumberedSingleFile(
        stream({
          filename: 'Show Name 2024.05.17.mkv',
          parsedFile: { date: '2024-05-17' },
        }),
        [14]
      ),
      false
    );
  });
});
