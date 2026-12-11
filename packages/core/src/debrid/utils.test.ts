import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { inferBareNumberedEpisodes, selectFileInTorrentOrNZB } from './utils.js';
import type { DebridFile } from './base.js';
import type { ParsedResult } from '@aiostreams/release-parser';

const parsed = (title: string) => ({ title }) as ParsedResult;
const video = (name: string): DebridFile => ({ name, size: 1_000 });

describe('inferBareNumberedEpisodes', () => {
  it('infers a bare episode number from a contiguous pack-wide sequence', () => {
    const files = [
      video('Season 1/Noukin 01.mkv'),
      video('Season 1/Noukin 02.mkv'),
      video('Season 1/Noukin 03.mkv'),
    ];
    const parsedFiles = new Map(
      files.map((file) => [file.name!, parsed('Noukin')])
    );

    const inferred = inferBareNumberedEpisodes(files, parsedFiles);

    assert.deepEqual(inferred.get(files[0].name!)?.episodes, [1]);
    assert.deepEqual(inferred.get(files[1].name!)?.episodes, [2]);
    assert.deepEqual(inferred.get(files[2].name!)?.episodes, [3]);
  });

  it('leaves a lone movie title with a trailing number or year alone', () => {
    const files = [video('Toy Story 2.mkv'), video('Film 2019.mkv')];
    const parsedFiles = new Map(
      files.map((file) => [file.name!, parsed(file.name!)])
    );

    assert.equal(inferBareNumberedEpisodes(files, parsedFiles).size, 0);
  });

  it('does not infer from non-contiguous numbered files', () => {
    const files = [video('Noukin 01.mkv'), video('Noukin 03.mkv')];
    const parsedFiles = new Map(
      files.map((file) => [file.name!, parsed('Noukin')])
    );

    assert.equal(inferBareNumberedEpisodes(files, parsedFiles).size, 0);
  });
});

describe('selectFileInTorrentOrNZB', () => {
  it('does not infer episode scores for a movie with numbered sequels', async () => {
    const files = [
      video('Example Film.mkv'),
      video('Example Film 2.mkv'),
      video('Example Film 3.mkv'),
    ];
    const parsedFiles = new Map(
      files.map((file) => [file.name!, parsed(file.name!.slice(0, -4))])
    );

    const selected = await selectFileInTorrentOrNZB(
      { type: 'torrent', title: 'Example Film', size: 3_000, sources: [] },
      { id: 'pack', status: 'downloaded', files },
      parsedFiles,
      { titles: ['Example Film'] }
    );

    assert.equal(selected?.name, 'Example Film.mkv');
  });
});
