import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import {
  decodeInlineFileInfo,
  encodeInlineFileInfo,
  generatePlaybackUrl,
  parsePlaybackUrl,
  parseFileNames,
  playbackNzbHash,
  selectableFileNames,
  selectFileInTorrentOrNZB,
  type Torrent,
} from './utils.js';
import { decodeFileInfo } from '../main/failover.js';
import { toUrlSafeBase64 } from '../utils/general.js';
import type { DebridDownload, FileInfo } from './base.js';

const sampleTrackers = [
  'dht:c3da9a3dc2ce14d0d4fc0e87d1b2023502f8dcd6',
  'tracker:http://tracker.opentrackr.org:1337/announce',
  'tracker:udp://open.stealth.si:80/announce',
  'tracker:udp://tracker.torrent.eu.org:451/announce',
  'tracker:udp://exodus.desync.com:6969/announce',
  'tracker:udp://tracker.moeking.me:6969/announce',
  'tracker:udp://explodie.org:6969/announce',
  'tracker:udp://tracker1.bt.moack.co.kr:80/announce',
  'tracker:udp://tracker.theoks.net:6969/announce',
  'tracker:udp://tracker-udp.gbitt.info:80/announce',
  'tracker:http://bt.t-ru.org/ann?magnet',
  'tracker:http://bt2.t-ru.org/ann?magnet',
  'tracker:udp://open.demonii.com:1337/announce',
  'tracker:udp://tracker.opentrackr.org:1337/announce',
  'tracker:udp://p4p.arenabg.com:1337/announce',
];

describe('inline FileInfo compression', () => {
  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
  });

  after(() => {
    mock.restoreAll();
  });

  it('keeps small payloads as plain base64url', () => {
    const fileInfo: FileInfo = {
      type: 'torrent',
      title: 'Example.2026.1080p.WEB-DL.mkv',
      hash: 'a'.repeat(40),
      private: false,
      sources: [],
      index: 0,
    };

    const encoded = encodeInlineFileInfo(fileInfo);
    assert.equal(encoded.startsWith('z.'), false);
    assert.deepEqual(decodeInlineFileInfo(encoded), fileInfo);
  });

  it('compresses tracker-heavy torrent payloads inline instead of spilling to store', async () => {
    const fileInfo: FileInfo = {
      type: 'torrent',
      title:
        'The.Show.S03E08.Il.fato.degli.Uomini.ITA.ENG.2160p.AMZN.WEB-DL.DDP5.1.DV.HDR.H.265-MeM.mkv',
      hash: 'c3da9a3dc2ce14d0d4fc0e87d1b2023502f8dcd6',
      private: false,
      sources: sampleTrackers,
      index: 7,
    };

    const rawLen = toUrlSafeBase64(JSON.stringify(fileInfo)).length;
    assert.ok(rawLen > 500, `expected raw base64url > 500, got ${rawLen}`);

    const url = generatePlaybackUrl(
      'encryptedAuth',
      'metaHash',
      fileInfo,
      fileInfo.title
    );
    const parsed = parsePlaybackUrl(url);
    assert.ok(parsed);
    assert.equal(parsed.fileInfoRaw.startsWith('z.'), true);
    assert.ok(
      parsed.fileInfoRaw.length < rawLen,
      `expected compressed (${parsed.fileInfoRaw.length}) < raw (${rawLen})`
    );
    assert.deepEqual(await decodeFileInfo(parsed.fileInfoRaw), fileInfo);
  });

  it('remains backward-compatible with legacy uncompressed base64url segments', async () => {
    const fileInfo: FileInfo = {
      type: 'torrent',
      title: 'Legacy.Show.S01E01.1080p.mkv',
      hash: 'b'.repeat(40),
      private: false,
      sources: sampleTrackers,
      index: 0,
    };
    const legacyRaw = toUrlSafeBase64(JSON.stringify(fileInfo));
    assert.deepEqual(await decodeFileInfo(legacyRaw), fileInfo);
  });

  it('extracts NZB hash from compressed inline usenet URLs', () => {
    const fileInfo: FileInfo = {
      type: 'usenet',
      title: 'Long.Usenet.Release.2026.2160p.REMUX.HEVC.mkv',
      hash: 'd'.repeat(64),
      nzb: `https://indexer.example/api?t=get&id=${'1234567890'.repeat(40)}&apikey=secret`,
      index: 0,
    };

    const url = generatePlaybackUrl(
      'encryptedAuth',
      'metaHash',
      fileInfo,
      fileInfo.title
    );
    const parsed = parsePlaybackUrl(url);
    assert.ok(parsed);
    assert.equal(parsed.fileInfoRaw.startsWith('z.'), true);
    assert.equal(playbackNzbHash(url), fileInfo.hash);
  });

  it('rejects malformed or oversized compressed payloads safely', () => {
    assert.equal(decodeInlineFileInfo('z.not-valid-deflate'), undefined);
    const huge = Buffer.alloc(128 * 1024, 'a');
    const bomb = 'z.' + deflateRawSync(huge).toString('base64url');
    assert.equal(decodeInlineFileInfo(bomb), undefined);
  });

  it('skips compression for repetitive payloads over the 64 KiB inflate cap', () => {
    const fileInfo: FileInfo = {
      type: 'torrent',
      title: 'Oversized.Trackers.2026.1080p.mkv',
      hash: 'f'.repeat(40),
      private: false,
      sources: Array.from(
        { length: 1500 },
        () => 'tracker:udp://tracker.opentrackr.org:1337/announce'
      ),
      index: 0,
    };

    const encoded = encodeInlineFileInfo(fileInfo);
    assert.equal(encoded.startsWith('z.'), false);
    assert.ok(encoded.length > 1200);
    assert.deepEqual(decodeInlineFileInfo(encoded), fileInfo);
  });
});

describe('selectFileInTorrentOrNZB season pack selection without metadata', () => {
  const packTitle = 'The.Show.S03.2160p.AMZN.WEB-DL.DDP5.1.H.265-MeM';
  const torrent: Torrent = {
    type: 'torrent',
    title: packTitle,
    hash: 'e'.repeat(40),
    size: 12_000_000_000,
    sources: [],
    private: false,
  };

  const makeDownload = (): DebridDownload => ({
    id: 'dl-1',
    hash: torrent.hash,
    name: packTitle,
    status: 'downloaded',
    size: torrent.size,
    files: [
      {
        name: 'Season 03/The.Show.S03E01.Pilot.2160p.WEB-DL.mkv',
        size: 6_000_000_000,
        index: 1,
      },
      {
        name: 'Season 03/The.Show.S03E08.Finale.2160p.WEB-DL.mkv',
        size: 1_500_000_000,
        index: 8,
      },
      {
        name: 'Season 03/The.Show.S03E010.Extra.2160p.WEB-DL.mkv',
        size: 5_000_000_000,
        index: 10,
      },
    ],
  });

  it('selects the originally chosen episode by basename even when metadata is missing and another episode is much larger', async () => {
    const dl = makeDownload();
    const parsedFiles = await parseFileNames(
      selectableFileNames(dl.name ?? '', dl.files!)
    );

    const selected = await selectFileInTorrentOrNZB(
      torrent,
      dl,
      parsedFiles,
      undefined,
      {
        chosenFilename: 'The.Show.S03E08.Finale.2160p.WEB-DL.mkv',
        chosenIndex: -1,
      }
    );

    assert.equal(
      selected?.name,
      'Season 03/The.Show.S03E08.Finale.2160p.WEB-DL.mkv'
    );
  });

  it('matches chosenIndex against file.index when metadata is missing', async () => {
    const dl = makeDownload();
    const parsedFiles = await parseFileNames(
      selectableFileNames(dl.name ?? '', dl.files!)
    );

    const selected = await selectFileInTorrentOrNZB(
      torrent,
      dl,
      parsedFiles,
      undefined,
      {
        chosenFilename: 'unknown',
        chosenIndex: 8,
      }
    );

    assert.equal(
      selected?.name,
      'Season 03/The.Show.S03E08.Finale.2160p.WEB-DL.mkv'
    );
  });

  it('does not let chosenFilename/chosenIndex override explicit metadata episode matching', async () => {
    const dl = makeDownload();
    const parsedFiles = await parseFileNames(
      selectableFileNames(dl.name ?? '', dl.files!)
    );

    const selected = await selectFileInTorrentOrNZB(
      torrent,
      dl,
      parsedFiles,
      {
        titles: ['The Show'],
        season: 3,
        episode: 8,
      },
      {
        chosenFilename: 'The.Show.S03E01.Pilot.2160p.WEB-DL.mkv',
        chosenIndex: 1,
      }
    );

    assert.equal(
      selected?.name,
      'Season 03/The.Show.S03E08.Finale.2160p.WEB-DL.mkv'
    );
  });
});
