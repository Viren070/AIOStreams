import { before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { settingsStore } from '../config/index.js';
import { SettingsRepository } from '../db/repositories/settings.js';
import { ScrapistPreset } from './scrapist.js';
import { PresetManager } from './presetManager.js';
import type { Addon, ParsedStream, Stream, UserData } from '../db/index.js';

const addon = {
  name: 'Scrapist',
  manifestUrl: 'https://scrapist.tv/stremio/abc/manifest.json',
  enabled: true,
  timeout: 7000,
  resources: ['stream'],
  preset: { id: 'scrapist', type: 'scrapist', options: {} },
} as unknown as Addon;

before(async () => {
  mock.method(SettingsRepository, 'getAll', async () => []);
  mock.method(SettingsRepository, 'getVersion', async () => 0);
  await settingsStore.initialise();
});

function parse(stream: Stream): ParsedStream {
  const Parser = ScrapistPreset.getParser();
  const parsed = new Parser(addon).parse(stream);
  assert.ok(!('skip' in parsed));
  return parsed as ParsedStream;
}

describe('Scrapist streams', () => {
  it('reads the title line without its emoji or a leading space', () => {
    const parsed = parse({
      name: 'Scrapist TB⚡\n4K',
      description:
        '📄 Example Show (2008) S01 (2160p WEB-DL H265 DDP 5 1 - GRP) \n💾 40.10 GB\n👤 7\n🔎 DMM\n🎞 WEB-DL',
      url: 'https://example.com/play/1',
      behaviorHints: {
        bingeGroup: 'qwakTV|2160p||DMM',
        videoSize: 43057207705,
      },
    } as Stream);

    assert.equal(
      parsed.filename,
      'Example Show (2008) S01 (2160p WEB-DL H265 DDP 5 1 - GRP)'
    );
    assert.equal(parsed.service?.id, 'torbox');
    assert.equal(parsed.service?.cached, true);
    assert.equal(parsed.torrent?.seeders, 7);
    assert.equal(parsed.indexer, 'DMM');
    assert.equal(parsed.size, 43057207705);
  });

  it("keeps a season pack's size as the folder size", () => {
    const hash = 'b6342b827dbeb010c03180742f938af45ffd7947';
    const parsed = parse({
      name: 'Scrapist TB⚡\n4K',
      description:
        '📦 Example Show S01 2160p BluRay H265 AC3 5.1-GRP \n💾 53.45 GB (pack)\n👤 100\n🔎 TPB',
      url: `https://example.com/play/${hash}/1`,
    } as Stream);

    assert.equal(
      parsed.filename,
      'Example Show S01 2160p BluRay H265 AC3 5.1-GRP'
    );
    assert.equal(parsed.size, undefined);
    assert.equal(parsed.folderSize, Math.round(53.45 * 1024 ** 3));
    assert.equal(parsed.parsedFile?.seasonPack, true);
    assert.equal(parsed.torrent?.infoHash, hash);
    assert.equal(
      parsed.torrent?.title,
      'Example Show S01 2160p BluRay H265 AC3 5.1-GRP'
    );
    assert.equal(parsed.torrent?.seeders, 100);
    assert.equal(parsed.indexer, 'TPB');
  });

  it('prefers the filename Scrapist sends in behaviorHints', () => {
    const parsed = parse({
      name: 'Scrapist RD⚡\n1080p',
      description:
        '📄 [Group] Example Anime - 01 (BD 1080p HEVC Opus).mkv\n💾 3.28 GB\n👤 3\n🔎 NyaaSi',
      url: 'https://example.com/play/2',
      behaviorHints: {
        filename: '[Group] Example Anime - 01 (BD 1080p HEVC Opus).mkv',
        videoSize: 3521873183,
      },
    } as Stream);

    assert.equal(
      parsed.filename,
      '[Group] Example Anime - 01 (BD 1080p HEVC Opus).mkv'
    );
    assert.equal(parsed.service?.id, 'realdebrid');
    assert.equal(parsed.indexer, 'NyaaSi');
  });
});

describe('Scrapist preset', () => {
  const userData = {} as UserData;

  it('is listed in the marketplace', () => {
    assert.ok(
      PresetManager.getPresetList().some((preset) => preset.ID === 'scrapist')
    );
    assert.equal(PresetManager.fromId('scrapist'), ScrapistPreset);
  });

  it('uses the pasted manifest link', async () => {
    const [generated] = await ScrapistPreset.generateAddons(userData, {
      name: 'Scrapist',
      manifestUrl: 'https://scrapist.tv/stremio/abc/manifest.json',
    });
    assert.equal(
      generated.manifestUrl,
      'https://scrapist.tv/stremio/abc/manifest.json'
    );
    assert.deepEqual(
      generated.resources,
      ScrapistPreset.METADATA.SUPPORTED_RESOURCES
    );
  });

  it('rejects a link that is not a manifest', async () => {
    await assert.rejects(
      ScrapistPreset.generateAddons(userData, {
        name: 'Scrapist',
        manifestUrl: 'https://scrapist.tv/account',
      }),
      /manifest\.json/
    );
  });
});
