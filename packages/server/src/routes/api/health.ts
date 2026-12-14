import { Router, Request, Response, NextFunction } from 'express';
import { createResponse } from '../../utils/responses.js';
import { APIError, constants, createLogger, getDb } from '@aiostreams/core';
const router: Router = Router();
const logger = createLogger('server');

const READY_TTL_MS = 2000;
// Longer than pg's 2s connection timeout.
const PING_TIMEOUT_MS = 2500;
const PING_RETRY_MS = 5000;
let readyUntil = 0;
let pending: { startedAt: number; result: Promise<void> } | undefined;

async function checkDatabase(): Promise<void> {
  const startedAt = Date.now();
  if (startedAt < readyUntil) return;
  // Share a stalled ping for a while, then retry in case its socket hung.
  if (pending && startedAt - pending.startedAt < PING_RETRY_MS) {
    return pending.result;
  }

  let timer: NodeJS.Timeout;
  const ping = getDb()
    .ping()
    .then(() => {
      if (pending === mine) readyUntil = Date.now() + READY_TTL_MS;
    })
    .catch((error) => {
      logger.error(`Database ping failed: ${error}`);
      throw error;
    })
    .finally(() => {
      clearTimeout(timer);
      if (pending === mine) pending = undefined;
    });
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      logger.warn(`Database ping timed out after ${PING_TIMEOUT_MS}ms`);
      reject(new Error('Database ping timed out'));
    }, PING_TIMEOUT_MS);
  });
  const mine = { startedAt, result: Promise.race([ping, deadline]) };
  pending = mine;
  return mine.result;
}

router.get('/live', (_req: Request, res: Response) => {
  res.status(200).json(createResponse({ success: true, detail: 'OK' }));
});

router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await checkDatabase();
    res.status(200).json(createResponse({ success: true, detail: 'OK' }));
  } catch {
    next(new APIError(constants.ErrorCode.DATABASE_ERROR, 503));
  }
});

export default router;
