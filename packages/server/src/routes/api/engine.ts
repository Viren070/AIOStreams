import { NextFunction, Request, Response, Router } from 'express';
import {
  createLogger,
  decodeClientNzbToken,
  loadClientNzb,
  DebridError,
  decodeEngineStream,
  handOffEngineArchive,
  handOffQbittorrentStream,
  handOffTorrentStream,
  handOffUsenetStream,
  openEngineArchive,
  openNativeUsenetStream,
  openQbittorrentStream,
  openTorrentStream,
  type UsenetStreamToken,
} from '@aiostreams/core';
import { mapDebridErrorToStaticFile } from '../../utils/static-errors.js';
import { serveRangeStream } from '../../utils/range-stream.js';
import { headerPairs } from '../../utils/handoff.js';
import { corsMiddleware } from '../../middlewares/cors.js';

const logger = createLogger('server:engine');
const router: Router = Router();

router.use(corsMiddleware);

type Disposition = 'inline' | 'attachment';

function disposition(req: Request): Disposition {
  return req.query.download !== undefined ? 'attachment' : 'inline';
}

/** A download has no player to show the error video. */
function failed(res: Response, err: DebridError, as: Disposition): void {
  if (as === 'attachment') {
    res
      .status(err.statusCode || 502)
      .json({ success: false, detail: err.message });
  } else {
    res.redirect(302, `/static/${mapDebridErrorToStaticFile(err.code)}`);
  }
}

async function serveUsenet(
  req: Request,
  res: Response,
  token: string,
  decoded: UsenetStreamToken | undefined
): Promise<void> {
  const as = disposition(req);
  const clientIp = req.requestIp || req.ip || req.socket.remoteAddress;
  const handed =
    decoded &&
    (await handOffUsenetStream(decoded, {
      socket: req.socket,
      method: req.method,
      headers: headerPairs(req.rawHeaders),
      clientIp,
      disposition: as,
    }));
  if (handed) return;
  await serveRangeStream(req, res, {
    open: (range, signal) =>
      openNativeUsenetStream({
        token,
        start: range?.start,
        end: range?.endExclusive,
        suffixLength: range?.suffixLength,
        head: req.method === 'HEAD',
        signal,
        clientIp,
      }),
    disposition: as,
  });
}

async function serveTorrent(
  req: Request,
  res: Response,
  token: string
): Promise<void> {
  const as = disposition(req);
  const handed = await handOffTorrentStream(token, {
    socket: req.socket,
    method: req.method,
    headers: headerPairs(req.rawHeaders),
    disposition: as,
  });
  if (handed) return;
  await serveRangeStream(req, res, {
    open: (range, signal) =>
      openTorrentStream({ token, range, head: req.method === 'HEAD', signal }),
    disposition: as,
  });
}

async function serveQbittorrent(
  req: Request,
  res: Response,
  token: string
): Promise<void> {
  const as = disposition(req);
  const handed = await handOffQbittorrentStream(token, {
    socket: req.socket,
    method: req.method,
    headers: headerPairs(req.rawHeaders),
    disposition: as,
  });
  if (handed) return;
  await serveRangeStream(req, res, {
    open: (range, signal) =>
      openQbittorrentStream({
        token,
        range,
        head: req.method === 'HEAD',
        signal,
      }),
    disposition: as,
  });
}

/**
 * A usenet, torrent or qBittorrent file from the engine. The token is an
 * encrypted capability minted by whoever already checked the user's
 * credential. The connection is handed to the engine, which answers it
 * directly; one that can't be is served through here.
 */
export async function serveEngineStream(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = String(req.params.token);
  const stream = decodeEngineStream(token);
  try {
    if (stream?.kind === 'torrent') await serveTorrent(req, res, token);
    else if (stream?.kind === 'qbittorrent') {
      await serveQbittorrent(req, res, token);
    } else await serveUsenet(req, res, token, stream?.token);
  } catch (err) {
    if (err instanceof DebridError) {
      logger.warn({ err }, 'engine stream failed before any bytes were sent');
      return failed(res, err, disposition(req));
    }
    next(err);
  }
}

router.get('/stream/:token{/:filename}', serveEngineStream);

/** NZB for a native NNTP player; the token is minted with the stream list. */
router.get(
  '/nzb/:token{/:filename}',
  async (req: Request, res: Response, next: NextFunction) => {
    const nzb = decodeClientNzbToken(String(req.params.token));
    if (!nzb) {
      res.status(404).json({ success: false, detail: 'Unknown NZB' });
      return;
    }
    try {
      const xml = await loadClientNzb(nzb);
      res.type('application/x-nzb').send(xml);
    } catch (err) {
      if (err instanceof DebridError) {
        logger.warn({ err }, 'failed to serve nzb');
        res
          .status(err.statusCode || 502)
          .json({ success: false, detail: err.message });
        return;
      }
      next(err);
    }
  }
);

/** Every file of a library item as one `.tar`, minted on the dashboard. */
router.get(
  '/archive/:token{/:filename}',
  async (req: Request, res: Response, next: NextFunction) => {
    const token = String(req.params.token);
    const as = disposition(req);
    try {
      const handed = await handOffEngineArchive(token, {
        socket: req.socket,
        method: req.method,
        headers: headerPairs(req.rawHeaders),
        disposition: as,
      });
      if (handed) return;
      await serveRangeStream(req, res, {
        open: (range, signal) =>
          openEngineArchive({
            token,
            range,
            head: req.method === 'HEAD',
            signal,
          }),
        disposition: as,
      });
    } catch (err) {
      if (err instanceof DebridError) {
        logger.warn({ err }, 'archive failed before any bytes were sent');
        return failed(res, err, as);
      }
      next(err);
    }
  }
);

export default router;
