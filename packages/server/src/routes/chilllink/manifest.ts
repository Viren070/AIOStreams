import { Router, Request, Response, NextFunction } from 'express';
import {
  APIError,
  config as appConfig,
  constants,
  Env,
  userScopeIdSuffix,
} from '@aiostreams/core';
import { Manifest } from '@aiostreams/core';
import { createLogger } from '@aiostreams/core';
import { getRequestEngine } from '../../middlewares/userData.js';

const logger = createLogger('server');
const router: Router = Router();

interface ChillLinkManifest {
  id: string;
  version: string;
  name: string;
  description: string;
  supported_endpoints: {
    feeds: string | null;
    streams: string | null;
  };
}

const manifest = async (req: Request): Promise<ChillLinkManifest> => {
  const config = req.userData;
  let addonId = appConfig.branding.addonId;
  if (config) {
    addonId += `.${userScopeIdSuffix(config)}`;
  }
  let resources: Manifest['resources'] = [];
  if (config) {
    const aiostreams = await getRequestEngine(req, { skipFailedAddons: true });
    resources = aiostreams.getResources();
  }
  return {
    name: config?.addonName || appConfig.branding.addonName,
    id: addonId,
    version:
      appConfig.bootstrap.version === 'unknown'
        ? '0.0.0'
        : appConfig.bootstrap.version,
    description: config?.addonDescription || appConfig.bootstrap.description,
    supported_endpoints: {
      feeds: null,
      streams:
        resources.find(
          (resource) =>
            (typeof resource === 'string' ? resource : resource.name) ===
            'stream'
        ) !== undefined
          ? '/streams'
          : null,
    },
  };
};

router.get(
  '/',
  async (
    req: Request,
    res: Response<ChillLinkManifest>,
    next: NextFunction
  ) => {
    logger.debug('Manifest request received', { uuid: req.userData?.uuid });
    try {
      res.status(200).json(await manifest(req));
    } catch (error) {
      logger.error(`Failed to generate manifest: ${error}`);
      next(new APIError(constants.ErrorCode.INTERNAL_SERVER_ERROR));
    }
  }
);

export default router;
