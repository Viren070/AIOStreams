import { Addon, Option, ParsedStream, Stream, UserData } from '../db/index.js';
import { baseOptions, Preset } from './preset.js';
import { constants } from '../utils/index.js';
import { config as appConfig } from '../config/index.js';
import { StreamParser } from '../index.js';

export class BrazucaTorrentsParser extends StreamParser {
  override getFolder(stream: Stream): string | undefined {
    const description = stream.description;
    if (!description) {
      return undefined;
    }

    const lines = description.split('\n');
    const saveIconIndex = lines.findIndex((line) => line.includes('💾'));

    if (saveIconIndex === -1) {
      return undefined;
    }
    if (saveIconIndex >= 2) {
      return lines[0].trim() || undefined;
    }
    return undefined;
  }

  protected override *getFilename(
    stream: Stream,
    currentParsedStream: ParsedStream
  ): Generator<string, string | undefined> {
    const description = stream.description;
    if (!description) {
      return undefined;
    }

    const lines = description.split('\n');
    const saveIconIndex = lines.findIndex((line) => line.includes('💾'));

    if (saveIconIndex === -1) {
      return undefined;
    }
    if (saveIconIndex >= 2) {
      return lines[saveIconIndex - 1].trim() || undefined;
    }
    return lines[0].trim() || undefined;
  }
}

export class BrazucaTorrentsPreset extends Preset {
  static override getParser(): typeof StreamParser {
    return BrazucaTorrentsParser;
  }
  static override get METADATA() {
    const supportedResources = [constants.STREAM_RESOURCE];

    const options: Option[] = [
      ...baseOptions(
        'Brazuca Torrents',
        supportedResources,
        appConfig.presets.brazucaTorrents.defaultTimeout ??
          appConfig.presets.defaultTimeout
      ),
    ];

    return {
      ID: 'brazuca-torrents',
      NAME: 'Brazuca Torrents',
      LOGO: 'https://i.imgur.com/KVpfrAk.png',
      URL: appConfig.presets.brazucaTorrents.url,
      TIMEOUT:
        appConfig.presets.brazucaTorrents.defaultTimeout ??
        appConfig.presets.defaultTimeout,
      USER_AGENT:
        appConfig.presets.brazucaTorrents.defaultUserAgent ??
        appConfig.http.defaultUserAgent,
      SUPPORTED_SERVICES: [],
      DESCRIPTION:
        'Fornece streams de filmes e series dublados de provedores de torrent',
      OPTIONS: options,
      SUPPORTED_STREAM_TYPES: [constants.P2P_STREAM_TYPE],
      SUPPORTED_RESOURCES: supportedResources,
    };
  }

  static async generateAddons(
    userData: UserData,
    options: Record<string, any>
  ): Promise<Addon[]> {
    return [this.generateAddon(userData, options)];
  }

  private static generateAddon(
    userData: UserData,
    options: Record<string, any>
  ): Addon {
    const baseUrl = options.url
      ? new URL(options.url).origin
      : this.DEFAULT_URL;

    const url = options.url?.endsWith('/manifest.json')
      ? options.url
      : `${baseUrl}/manifest.json`;

    return {
      name: options.name || this.METADATA.NAME,
      manifestUrl: url,
      enabled: true,
      resources: options.resources || this.METADATA.SUPPORTED_RESOURCES,
      identifier: 'p2p',
      displayIdentifier: 'P2P',
      timeout: options.timeout || this.METADATA.TIMEOUT,
      preset: {
        id: '',
        type: this.METADATA.ID,
        options: options,
      },
      headers: {
        'User-Agent': this.METADATA.USER_AGENT,
      },
    };
  }
}
