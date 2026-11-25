import { NextFunction, Request, Response, Router } from 'express';
import {
  createLogger,
  decodeUsenetStreamToken,
  handOffUsenetStream,
  openNativeUsenetStream,
  DebridError,
} from '@aiostreams/core';
import { mapDebridErrorToStaticFile } from '../../utils/static-errors.js';
import { serveRangeStream } from '../../utils/range-stream.js';
import { headerPairs } from '../../utils/handoff.js';
import { corsMiddleware } from '../../middlewares/cors.js';

const logger = createLogger('server:usenet');
const router: Router = Router();

router.use(corsMiddleware);

/**
 * Byte-serving endpoint for native usenet streams. The token is an encrypted
 * capability minted by `NativeService.resolve` (which already validated
 * the user's `aiostreamsAuth`), so no additional auth is required here. The
 * connection is handed to the engine, which answers it directly; one that
 * can't be is served through here.
 */
router.get(
  '/stream/:token{/:filename}',
  async (req: Request, res: Response, next: NextFunction) => {
    const token = String(req.params.token);
    const download = req.query.download !== undefined;
    const clientIp = req.requestIp || req.ip || req.socket.remoteAddress;
    try {
      const decoded = decodeUsenetStreamToken(token);
      if (
        decoded &&
        (await handOffUsenetStream(decoded, {
          socket: req.socket,
          method: req.method,
          headers: headerPairs(req.rawHeaders),
          clientIp,
          disposition: download ? 'attachment' : 'inline',
        }))
      ) {
        return;
      }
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
        disposition: download ? 'attachment' : 'inline',
      });
    } catch (err) {
      if (err instanceof DebridError) {
        logger.warn({ err }, 'usenet stream failed before any bytes were sent');
        if (download) {
          res.status(err.statusCode || 502).json({
            success: false,
            detail: err.message,
          });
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
