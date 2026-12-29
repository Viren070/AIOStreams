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
  TheRARBGAddon,
  TorBoxSearchAddon,
  TorrentGalaxyAddon,
  TorznabAddon,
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

type StreamAddonCtor = new (config: any, clientIp?: string) => StreamAddon;

function streamAddonRouter(
  name: string,
  Addon: StreamAddonCtor,
  options?: { nabTest?: NabNamespaceId }
): Router {
  const router: Router = Router();
  const logger = createLogger(`builtins:${name}`);
  if (options?.nabTest) {
    attachNabTestRoute(router, options.nabTest);
  }

  const createAddon = (encodedConfig: string | undefined, userIp?: string) =>
    new Addon(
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
  TorBoxSearchAddon
);
export const torznab = streamAddonRouter('torznab', TorznabAddon, {
  nabTest: 'torznab',
});
export const newznab = streamAddonRouter('newznab', NewznabAddon, {
  nabTest: 'newznab',
});
export const prowlarr = streamAddonRouter('prowlarr', ProwlarrAddon);
export const knaben = streamAddonRouter('knaben', KnabenAddon);
export const eztv = streamAddonRouter('eztv', EztvAddon);
export const therarbg = streamAddonRouter('therarbg', TheRARBGAddon);
export const thePirateBay = streamAddonRouter(
  'the-pirate-bay',
  ThePirateBayAddon
);
export const tsukihime = streamAddonRouter('tsukihime', TsukihimeAddon);
export const torrentGalaxy = streamAddonRouter(
  'torrent-galaxy',
  TorrentGalaxyAddon
);
export const seadex = streamAddonRouter('seadex', SeaDexAddon);
export const m3u = liveTvRouter((config) => new M3uAddon(config), M3uError);
