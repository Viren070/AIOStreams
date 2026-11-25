import { NextFunction, Request, Response, Router } from 'express';
import {
  createLogger,
  handOffTorrentStream,
  openTorrentStream,
  DebridError,
} from '@aiostreams/core';
import { mapDebridErrorToStaticFile } from '../../utils/static-errors.js';
import { serveRangeStream } from '../../utils/range-stream.js';
import { headerPairs } from '../../utils/handoff.js';
import { corsMiddleware } from '../../middlewares/cors.js';

const logger = createLogger('server:torrent');
const router: Router = Router();

router.use(corsMiddleware);

/**
 * Byte-serving endpoint for torrents the built-in engine streams. The token is
 * an encrypted capability minted by `NativeService.resolve`, which already
 * checked the user's credential. The connection is handed to the engine,
 * which answers it directly; one that can't be is served through here.
 */
router.get(
  '/stream/:token{/:filename}',
  async (req: Request, res: Response, next: NextFunction) => {
    const token = String(req.params.token);
    try {
      const handed = await handOffTorrentStream(token, {
        socket: req.socket,
        method: req.method,
        headers: headerPairs(req.rawHeaders),
      });
      if (handed) return;
      await serveRangeStream(req, res, {
        open: (range, signal) =>
          openTorrentStream({
            token,
            range,
            head: req.method === 'HEAD',
            signal,
          }),
      });
    } catch (err) {
      if (err instanceof DebridError) {
        logger.warn(
          { err },
          'torrent stream failed before any bytes were sent'
        );
        res.redirect(302, `/static/${mapDebridErrorToStaticFile(err.code)}`);
        return;
      }
      next(err);
    }
  }
);

export default router;
