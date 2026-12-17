import {
  DebridDownload,
  DebridServiceConfig,
  PlaybackInfo,
  UsenetDebridService,
} from './base.js';
import { ServiceId, createLogger, fromUrlSafeBase64 } from '../utils/index.js';
import { NNTPServers, NNTPServersSchema } from '../db/schemas.js';
import { servesClientNzbs } from '../usenet/integration/client-nzb.js';
import { checkLibraryNzbs } from './aiostreams.js';

const logger = createLogger('nntp');

export class NntpService implements UsenetDebridService {
  readonly serviceName: ServiceId = 'nntp';
  readonly capabilities = { torrents: false, usenet: true };
  readonly serviceLogger = logger;

  private servers: NNTPServers;

  constructor(config: DebridServiceConfig) {
    const parsedConfig = NNTPServersSchema.parse(
      JSON.parse(Buffer.from(config.token, 'base64').toString())
    );
    this.servers = parsedConfig;
  }

  async checkNzbs(
    nzbs: { name?: string; hash?: string }[],
    checkOwned?: boolean
  ): Promise<DebridDownload[]> {
    // NZBs then pass through this instance, so its library knows them.
    if (servesClientNzbs()) return checkLibraryNzbs(nzbs);
    return nzbs.map(({ hash: h, name: n }, index) => {
      return {
        id: index,
        status: 'cached',
        library: false,
        hash: h,
        name: n,
      };
    });
  }

  resolve(
    playbackInfo: PlaybackInfo,
    filename: string,
    cacheAndPlay: boolean
  ): Promise<string | undefined> {
    throw new Error('Method not implemented.');
  }
}
