import { Router, type Response } from 'express';
import { handleWebdav } from '@aiostreams/fsmux';
import {
  createLogger,
  config as appConfig,
  checkAuthToken,
  Permission,
  shareFilesystem,
  UserRepository,
} from '@aiostreams/core';
import { canMountPlexLibrary } from '../plex-sync.js';
import { hasPlexTree } from '../plex-virtual.js';
import {
  resolveConfigCredentials,
  parseBasicAuthHeader,
} from '../utils/basic-auth.js';

const logger = createLogger('server:webdav');
const router: Router = Router();

const REALM = 'AIOStreams WebDAV';

function unauthorized(res: Response): void {
  res.setHeader('WWW-Authenticate', `Basic realm="${REALM}"`);
  res.status(401).type('text/plain').send('Unauthorized');
}

/**
 * Read-only WebDAV over the share tree (the usenet library today). Basic
 * auth with an `AIOSTREAMS_AUTH` user holding the `webdav` permission; every
 * request below the mount terminates here so nothing falls through to the
 * SPA.
 */
router.use((req, res, next) => {
  if (!appConfig.shares.webdav.enabled) {
    res.status(404).type('text/plain').send('WebDAV is disabled');
    return;
  }
  let credentials: ReturnType<typeof parseBasicAuthHeader>;
  try {
    credentials = parseBasicAuthHeader(req, { allowEncrypted: false });
  } catch {
    unauthorized(res);
    return;
  }
  if (!credentials) {
    unauthorized(res);
    return;
  }
  const check = checkAuthToken(
    `${credentials.uuid}:${credentials.password}`,
    Permission.Webdav
  );
  if (!check.ok) {
    logger.warn(
      { username: credentials.uuid, reason: check.reason },
      'webdav login refused'
    );
    unauthorized(res);
    return;
  }
  res.locals.davOwner = check.username;
  next();
});

async function serve(
  req: import('express').Request,
  res: Response,
  scope: 'library' | 'user'
) {
  const clientIp = req.requestIp || req.ip || req.socket.remoteAddress;
  await handleWebdav(req, res, {
    fs: shareFilesystem({
      owner: String(res.locals.davOwner ?? ''),
      clientIp,
      scope,
    }),
    base: req.baseUrl,
    path: req.path,
    peer: clientIp,
    logger,
  });
}

router.all('/{*splat}', (req, res) => serve(req, res, 'library'));

export const plexWebdavRouter: Router = Router();
plexWebdavRouter.all('/{*splat}', async (req, res) => {
  if (!appConfig.shares.webdav.enabled) {
    res.sendStatus(404);
    return;
  }
  try {
    const credentials = await resolveConfigCredentials(req, res, {
      allowEncrypted: false,
      allowSession: false,
    });
    if (!credentials || !(await canMountPlexLibrary(credentials.uuid))) {
      unauthorized(res);
      return;
    }
    await UserRepository.verifyUser(credentials.uuid, credentials.password);
    res.locals.davOwner = credentials.uuid;
  } catch {
    unauthorized(res);
    return;
  }
  // Until a build is published the mount would look empty, and a Plex scan of
  // an empty folder can remove the library's items, so it is unavailable.
  if (!hasPlexTree(res.locals.davOwner)) {
    res.setHeader('Retry-After', '30');
    res.sendStatus(503);
    return;
  }
  await serve(req, res, 'user');
});

export default router;
