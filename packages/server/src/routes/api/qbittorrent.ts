import { NextFunction, Request, Response, Router } from 'express';
import {
  config as appConfig,
  createLogger,
  checkAuthToken,
  decodeSignedPayload,
  encodeSignedPayload,
  handleQbittorrentRequest,
  hasPermission,
  Permission,
} from '@aiostreams/core';
import { torrentUpload } from '../../middlewares/upload.js';
import { readCookie } from '../../middlewares/auth.js';
import { flatParams } from '../../utils/flat-params.js';

const logger = createLogger('server:qbittorrent');
const router: Router = Router();

/** qBittorrent's own session lifetime; clients log in again when told to. */
const SESSION_TTL_MS = 60 * 60_000;
const SESSION_COOKIE = 'SID';

/** Its own keys, so neither this nor a dashboard session passes for the other. */
interface QbittorrentSession {
  qbittorrent: string;
  expires: number;
}

/**
 * The user a request comes from: a session from `auth/login`, or an
 * `AIOSTREAMS_AUTH` credential as Basic auth or a bearer key. The user and
 * the permission are checked on every request, so removing either ends it.
 */
function requestUser(req: Request): string | undefined {
  const session = decodeSignedPayload<QbittorrentSession>(
    readCookie(req, SESSION_COOKIE)
  );
  if (
    typeof session?.qbittorrent === 'string' &&
    session.expires > Date.now()
  ) {
    const user = session.qbittorrent;
    return appConfig.bootstrap.auth?.has(user) &&
      hasPermission(user, Permission.Qbittorrent)
      ? user
      : undefined;
  }
  const [scheme, credential] = (req.headers.authorization ?? '').split(' ');
  if (!credential || !/^(basic|bearer)$/i.test(scheme)) return undefined;
  const check = checkAuthToken(credential, Permission.Qbittorrent);
  return check.ok ? check.username : undefined;
}

router.use((_req: Request, res: Response, next: NextFunction) => {
  if (!appConfig.torrent.enabled || !appConfig.torrent.qbittorrentApiEnabled) {
    res.status(403).type('text/plain').send('qBittorrent API is disabled');
    return;
  }
  next();
});

// Not part of the API: send someone who opens it in a browser to the library.
router.get('/', (_req, res) => {
  res.redirect('/dashboard/engine/library');
});

router.post('/api/v2/auth/login', (req: Request, res: Response) => {
  const { username = '', password = '' } = flatParams(req);
  const check = checkAuthToken(
    `${username}:${password}`,
    Permission.Qbittorrent
  );
  if (!check.ok) {
    logger.debug({ reason: check.reason }, 'qBittorrent API login refused');
    res.type('text/plain').send('Fails.');
    return;
  }
  const session: QbittorrentSession = {
    qbittorrent: check.username,
    expires: Date.now() + SESSION_TTL_MS,
  };
  res.cookie(SESSION_COOKIE, encodeSignedPayload(session), {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
  });
  res.type('text/plain').send('Ok.');
});

router.post('/api/v2/auth/logout', (_req: Request, res: Response) => {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.type('text/plain').send('');
});

router.all(
  '/api/v2/*method',
  (req: Request, res: Response, next: NextFunction) => {
    const owner = requestUser(req);
    if (!owner) {
      res.status(403).type('text/plain').send('Forbidden');
      return;
    }
    res.locals.owner = owner;
    next();
  },
  torrentUpload('torrents'),
  async (req: Request, res: Response, next: NextFunction) => {
    const owner = res.locals.owner as string;
    const method = ([] as string[]).concat(req.params.method).join('/');
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    try {
      const { status, body } = await handleQbittorrentRequest({
        method,
        params: flatParams(req),
        files: files.map((f) => f.buffer),
        owner,
      });
      if (typeof body === 'string') {
        res.status(status).type('text/plain').send(body);
      } else {
        res.status(status).json(body);
      }
    } catch (err) {
      next(err);
    }
  }
);

export default router;
