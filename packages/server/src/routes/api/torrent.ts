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
    const disposition =
      req.query.download !== undefined ? 'attachment' : 'inline';
    try {
      const handed = await handOffTorrentStream(token, {
        socket: req.socket,
        method: req.method,
        headers: headerPairs(req.rawHeaders),
        disposition,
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
        disposition,
      });
    } catch (err) {
      if (err instanceof DebridError) {
        logger.warn(
          { err },
          'torrent stream failed before any bytes were sent'
        );
        // A download has no player to show the error video.
        if (disposition === 'attachment') {
          res
            .status(err.statusCode || 502)
            .json({ success: false, detail: err.message });
        } else {
          res.redirect(302, `/static/${mapDebridErrorToStaticFile(err.code)}`);
        }
        return;
      }
      next(err);
    }
  }
);

export default router;
