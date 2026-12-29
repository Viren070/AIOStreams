import { Router, Request, Response, NextFunction } from 'express';
import {
  EztvAddon,
  KnabenAddon,
  M3uAddon,
  M3uError,
  NewznabAddon,
  ProwlarrAddon,
  SeaDexAddon,
  ThePirateBayAddon,
  TorBoxSearchAddon,
  TorznabAddon,
  TrbBaseAddon,
  TRB_SITES,
  TsukihimeAddon,
  createLogger,
  fromUrlSafeBase64,
  type Manifest,
  type NabNamespaceId,
  type Stream,
} from '@aiostreams/core';
import { liveTvRouter } from './livetv.js';
import { attachNabTestRoute } from './nab-test.js';

interface StreamAddon {
  getManifest(): Manifest | Promise<Manifest>;
  getStreams(type: string, id: string): Promise<Stream[]>;
}

type StreamAddonFactory = (config: any, clientIp?: string) => StreamAddon;

function streamAddonRouter(
  name: string,
  createInstance: StreamAddonFactory,
  options?: { nabTest?: NabNamespaceId }
): Router {
  const router: Router = Router();
  const logger = createLogger(`builtins:${name}`);
  if (options?.nabTest) {
    attachNabTestRoute(router, options.nabTest);
  }

  const createAddon = (encodedConfig: string | undefined, userIp?: string) =>
    createInstance(
      encodedConfig ? JSON.parse(fromUrlSafeBase64(encodedConfig)) : undefined,
      userIp
    );

  router.get(
    '/:encodedConfig/manifest.json',
    async (
      req: Request<{ encodedConfig?: string }>,
      res: Response,
      next: NextFunction
    ) => {
      try {
        res.json(
          await createAddon(req.params.encodedConfig, req.userIp).getManifest()
        );
      } catch (error) {
        logger.error({ err: error }, 'Failed to get manifest');
        next(error);
      }
    }
  );

  router.get(
    '/:encodedConfig/stream/:type/:id.json',
    async (
      req: Request<{ encodedConfig?: string; type: string; id: string }>,
      res: Response,
      next: NextFunction
    ) => {
      const { encodedConfig, type, id } = req.params;
      try {
        const streams = await createAddon(encodedConfig, req.userIp).getStreams(
          type,
          id
        );
        res.json({ streams });
      } catch (error) {
        logger.error({ err: error, type, id }, 'Failed to get streams');
        next(error);
      }
    }
  );

  return router;
}

export { default as gdrive } from './gdrive.js';
export { default as easynews } from './easynews.js';
export { default as library } from './library.js';
export { default as xtream } from './xtream.js';

export const torboxSearch = streamAddonRouter(
  'torbox-search',
  (c, ip) => new TorBoxSearchAddon(c, ip)
);
export const torznab = streamAddonRouter(
  'torznab',
  (c, ip) => new TorznabAddon(c, ip),
  { nabTest: 'torznab' }
);
export const newznab = streamAddonRouter(
  'newznab',
  (c, ip) => new NewznabAddon(c, ip),
  { nabTest: 'newznab' }
);
export const prowlarr = streamAddonRouter(
  'prowlarr',
  (c, ip) => new ProwlarrAddon(c, ip)
);
export const knaben = streamAddonRouter(
  'knaben',
  (c, ip) => new KnabenAddon(c, ip)
);
export const eztv = streamAddonRouter('eztv', (c, ip) => new EztvAddon(c, ip));
export const therarbg = streamAddonRouter(
  'therarbg',
  (c, ip) => new TrbBaseAddon(c, ip, TRB_SITES.therarbg)
);
export const thePirateBay = streamAddonRouter(
  'the-pirate-bay',
  (c, ip) => new ThePirateBayAddon(c, ip)
);
export const tsukihime = streamAddonRouter(
  'tsukihime',
  (c, ip) => new TsukihimeAddon(c, ip)
);
export const torrentGalaxy = streamAddonRouter(
  'torrent-galaxy',
  (c, ip) => new TrbBaseAddon(c, ip, TRB_SITES['torrent-galaxy'])
);
export const seadex = streamAddonRouter(
  'seadex',
  (c, ip) => new SeaDexAddon(c, ip)
);
export const m3u = liveTvRouter((config) => new M3uAddon(config), M3uError);
