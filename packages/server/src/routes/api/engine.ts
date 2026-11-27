import { NextFunction, Request, Response, Router } from 'express';
import {
  createLogger,
  DebridError,
  handOffEngineArchive,
  openEngineArchive,
} from '@aiostreams/core';
import { serveRangeStream } from '../../utils/range-stream.js';
import { headerPairs } from '../../utils/handoff.js';
import { corsMiddleware } from '../../middlewares/cors.js';

const logger = createLogger('server:engine');
const router: Router = Router();

router.use(corsMiddleware);

/**
 * Every file of a library item as one `.tar`, any range of it. The token is
 * minted on the dashboard. The connection is handed to the engine, which
 * answers it directly; one that can't be is served through here.
 */
router.get(
  '/archive/:token{/:filename}',
  async (req: Request, res: Response, next: NextFunction) => {
    const token = String(req.params.token);
    const disposition =
      req.query.download !== undefined ? 'attachment' : 'inline';
    try {
      const handed = await handOffEngineArchive(token, {
        socket: req.socket,
        method: req.method,
        headers: headerPairs(req.rawHeaders),
        disposition,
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
        disposition,
      });
    } catch (err) {
      if (err instanceof DebridError) {
        logger.warn({ err }, 'archive failed before any bytes were sent');
        res
          .status(err.statusCode || 502)
          .json({ success: false, detail: err.message });
        return;
      }
      next(err);
    }
  }
);

export default router;
