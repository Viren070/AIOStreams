import {
  BaseDebridConfig,
  BaseDebridConfigSchema,
} from '../base/debrid.js';
import { TrbBaseAddon } from '../base/trb.js';
import { TrbSite } from '../base/trb-api.js';
import { config as appConfig } from '../../config/index.js';

const site: TrbSite = {
  id: 'torrent-galaxy',
  name: 'Torrent Galaxy',
  indexerLabel: 'TGx',
  getConfig: () => appConfig.builtins.torrentGalaxy,
};

export class TorrentGalaxyAddon extends TrbBaseAddon<BaseDebridConfig> {
  constructor(userData: BaseDebridConfig, clientIp?: string) {
    super(userData, BaseDebridConfigSchema, clientIp, site);
  }
}
