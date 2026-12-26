import { Router, Request, Response } from 'express';
import {
  config as appConfig,
  createLogger,
  formatZodError,
  getUsenetStatsOverview,
  getUsenetLiveStats,
  resetUsenetStats,
  getUsenetProviders,
  saveUsenetProviders,
  testUsenetProvider,
  runProviderSpeedTest,
  addUsenetNzb,
  requeueUsenetNzb,
  deleteUsenetLibraryEntry,
  clearUsenetLibrary,
  mintUsenetLibraryToken,
  exportUsenetLibraryNzb,
  repairArrEntryNow,
  UsenetLibraryRepository,
  engineStreamPath,
  type UsenetStatsWindow,
  type UsenetStatsResetTarget,
} from '@aiostreams/core';
import { ZodError } from 'zod';
import { createResponse } from '../../../utils/responses.js';
import { resolveDashboardNewznabUrl } from '../../../utils/resolve-newznab.js';
import {
  nzbUpload,
  pickUploadedFile,
  isFileTooLargeError,
} from '../../../middlewares/upload.js';

const router: Router = Router();
const logger = createLogger('dashboard:usenet');

const WINDOWS: UsenetStatsWindow[] = ['24h', '7d', '30d', 'all'];
const RESET_TARGETS: UsenetStatsResetTarget[] = [
  'providers',
  'indexers',
  'all',
];
function username(req: { user?: { username?: string } }): string {
  return req.user?.username ?? 'admin';
}

// GET /dashboard/usenet/stats?window=24h — full overview (live + providers + series).
router.get('/stats', async (req, res, next) => {
  try {
    const w = String(req.query.window ?? '24h') as UsenetStatsWindow;
    const window = WINDOWS.includes(w) ? w : '24h';
    const overview = await getUsenetStatsOverview(window);
    res.status(200).json(createResponse({ success: true, data: overview }));
  } catch (err) {
    next(err);
  }
});

/** A dry run deletes nothing, so it does not need confirming. */
function confirmed(body: Record<string, unknown>): boolean {
  return body.confirm === true || body.dryRun === true;
}

function confirmationRequired(res: Response): void {
  res.status(400).json(
    createResponse({
      success: false,
      error: {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Resetting stats is destructive and requires confirmation.',
      },
    })
  );
}

function finiteOrUndefined(v: unknown): number | undefined {
  if ((typeof v !== 'number' && typeof v !== 'string') || v === '') {
    return undefined;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

// POST /dashboard/usenet/stats/reset: drop recorded rollups for one provider
// or indexer (or all of them), optionally limited to an hour range.
router.post('/stats/reset', async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const target = body.target as UsenetStatsResetTarget;
    if (!RESET_TARGETS.includes(target)) {
      return res.status(400).json(
        createResponse({
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: `target must be one of ${RESET_TARGETS.join(', ')}`,
          },
        })
      );
    }
    if (!confirmed(body)) return confirmationRequired(res);
    const dryRun = body.dryRun === true;
    const result = await resetUsenetStats({
      target,
      id: typeof body.id === 'string' && body.id ? body.id : undefined,
      sinceMs: finiteOrUndefined(body.sinceMs),
      untilMs: finiteOrUndefined(body.untilMs),
      dryRun,
      username: username(req),
    });
    res.status(200).json(createResponse({ success: true, data: result }));
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/usenet/live — one-shot live tiles + pool. Seeds the first
// render (and is the fallback where SSE can't get through); /live/stream is
// what keeps the dashboard current.
router.get('/live', (_req, res, next) => {
  try {
    res
      .status(200)
      .json(createResponse({ success: true, data: getUsenetLiveStats() }));
  } catch (err) {
    next(err);
  }
});

const LIVE_TICK_MS = 1_500;
const LIVE_HEARTBEAT_MS = 15_000;

router.get('/live/stream', (req, res) => {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  let closed = false;
  let last = '';
  const tick = () => {
    if (closed) return;
    try {
      const frame = JSON.stringify({
        ...getUsenetLiveStats(),
        tickMs: LIVE_TICK_MS,
      });
      if (frame === last) return;
      last = frame;
      res.write(`data: ${frame}\n\n`);
    } catch {
      /* skip a frame */
    }
  };
  tick();
  const timer = setInterval(tick, LIVE_TICK_MS);
  const hb = setInterval(() => res.write(':hb\n\n'), LIVE_HEARTBEAT_MS);

  req.on('close', () => {
    closed = true;
    clearInterval(timer);
    clearInterval(hb);
    res.end();
  });
});

// GET /dashboard/usenet/providers — provider list with passwords masked.
router.get('/providers', (_req, res, next) => {
  try {
    res.status(200).json(
      createResponse({
        success: true,
        data: { providers: getUsenetProviders() },
      })
    );
  } catch (err) {
    next(err);
  }
});

// PUT /dashboard/usenet/providers — replace the provider list.
router.put('/providers', async (req, res) => {
  const body = (req.body ?? {}) as { providers?: unknown };
  if (!Array.isArray(body.providers)) {
    return res.status(400).json(
      createResponse({
        success: false,
        error: { code: 'BAD_REQUEST', message: 'providers[] is required' },
      })
    );
  }
  try {
    await saveUsenetProviders(body.providers as never[], username(req));
    logger.info({ count: body.providers.length }, 'usenet providers updated');
    res.status(200).json(
      createResponse({
        success: true,
        data: { providers: getUsenetProviders() },
      })
    );
  } catch (err) {
    const message =
      err instanceof ZodError
        ? formatZodError(err, { singleLine: true })
        : err instanceof Error
          ? err.message
          : 'Invalid providers';
    res.status(422).json(
      createResponse({
        success: false,
        error: { code: 'VALIDATION_ERROR', message },
      })
    );
  }
});

// POST /dashboard/usenet/providers/test — sign in and time an answer.
router.post('/providers/test', async (req, res, next) => {
  try {
    const result = await testUsenetProvider(
      (req.body ?? {}) as Record<string, unknown>
    );
    res.status(200).json(createResponse({ success: true, data: result }));
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/usenet/providers/:id/speedtest — measure download throughput
// by fanning a fixed test NZB out across the provider's whole connection pool.
router.post('/providers/:id/speedtest', async (req, res, next) => {
  try {
    const result = await runProviderSpeedTest({ id: req.params.id });
    res.status(200).json(createResponse({ success: true, data: result }));
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/usenet/library/:hash/files — file/folder tree for browsing.
router.get('/library/:hash/files', async (req, res, next) => {
  try {
    const entry = (await UsenetLibraryRepository.getResolved(req.params.hash))
      ?.entry;
    if (!entry) {
      return res.status(404).json(
        createResponse({
          success: false,
          error: { code: 'NOT_FOUND', message: 'library entry not found' },
        })
      );
    }
    res.status(200).json(
      createResponse({
        success: true,
        data: { hash: entry.nzbHash, name: entry.name, files: entry.files },
      })
    );
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/usenet/library — manual add by URL ({ url, name? }).
router.post('/library', async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as { url?: unknown; name?: unknown };
    if (typeof body.url !== 'string' || !body.url.trim()) {
      return res.status(400).json(
        createResponse({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'url is required' },
        })
      );
    }
    const url = body.url.trim();
    const entry = await addUsenetNzb({
      url,
      resolveUrl: (input) => resolveDashboardNewznabUrl(input, req, res),
      name: typeof body.name === 'string' ? body.name : undefined,
      owner: username(req),
    });
    logger.info(
      { nzbHash: entry.nzbHash, status: entry.status },
      'manual nzb add'
    );
    res.status(200).json(createResponse({ success: true, data: entry }));
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/usenet/library/upload — import a raw .nzb upload as multipart
// (file field `file`). The size cap (usenet.maxNzbSize) is enforced by the
// shared upload middleware; oversize uploads surface as a 413 below.
const UPLOAD_FIELDS = ['file'];
router.post(
  '/library/upload',
  nzbUpload(UPLOAD_FIELDS),
  async (req, res, next) => {
    try {
      const file = pickUploadedFile(req, UPLOAD_FIELDS);
      if (!file || file.buffer.length === 0) {
        return res.status(400).json(
          createResponse({
            success: false,
            error: { code: 'BAD_REQUEST', message: 'an .nzb file is required' },
          })
        );
      }
      const name =
        (typeof req.body?.name === 'string' && req.body.name) ||
        file.originalname ||
        undefined;
      const entry = await addUsenetNzb({
        xml: file.buffer,
        name,
        owner: username(req),
      });
      logger.info(
        { nzbHash: entry.nzbHash, status: entry.status },
        'uploaded nzb add'
      );
      res.status(200).json(createResponse({ success: true, data: entry }));
    } catch (err) {
      next(err);
    }
  }
);

// POST /dashboard/usenet/library/requeue — re-import entries ({ hashes: [...] }):
// each source NZB is re-fetched and pushed back through the inspect queue,
// replacing the existing row. A single-entry requeue is a batch of one.
const MAX_REQUEUE = 200;
// Each requeue grabs its NZB from the indexer, so the batch is throttled rather
// than firing every grab at once.
const REQUEUE_CONCURRENCY = 4;

router.post('/library/requeue', async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as { hashes?: unknown };
    const hashes = [
      ...new Set(
        (Array.isArray(body.hashes) ? body.hashes : [])
          .filter((h): h is string => typeof h === 'string')
          .map((h) => h.trim())
          .filter(Boolean)
      ),
    ];
    if (hashes.length === 0) {
      return res.status(400).json(
        createResponse({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'hashes is required' },
        })
      );
    }
    if (hashes.length > MAX_REQUEUE) {
      return res.status(400).json(
        createResponse({
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: `at most ${MAX_REQUEUE} entries can be requeued at once`,
          },
        })
      );
    }

    let cursor = 0;
    let requeued = 0;
    const errors: string[] = [];
    await Promise.all(
      Array.from(
        { length: Math.min(REQUEUE_CONCURRENCY, hashes.length) },
        async () => {
          while (cursor < hashes.length) {
            const hash = hashes[cursor++];
            try {
              await requeueUsenetNzb(hash);
              requeued++;
            } catch (err) {
              errors.push(
                err instanceof Error ? err.message : 'failed to requeue'
              );
            }
          }
        }
      )
    );
    logger.info(
      { username: username(req), requeued, failed: errors.length },
      'library entries requeued'
    );
    res.status(200).json(
      createResponse({
        success: true,
        data: { requeued, failed: errors.length, error: errors[0] },
      })
    );
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/usenet/library/:hash/repair: have the arr that grabbed it
// replace it.
router.post('/library/:hash/repair', async (req, res, next) => {
  try {
    const outcome = await repairArrEntryNow(req.params.hash);
    res.status(200).json(createResponse({ success: true, data: { outcome } }));
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/usenet/library/:hash/play/:fileSel? — minted stream URL.
// GET /dashboard/usenet/library/:hash/download/:fileSel? — same, as attachment.
async function mintAndRespond(
  req: {
    params: { hash: string; fileSel?: string };
    user?: { username?: string };
  },
  res: import('express').Response,
  next: import('express').NextFunction,
  download: boolean
): Promise<void> {
  try {
    const minted = await mintUsenetLibraryToken(
      req.params.hash,
      req.params.fileSel,
      username(req)
    );
    if (!minted) {
      res.status(404).json(
        createResponse({
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: 'no playable source for this entry',
          },
        })
      );
      return;
    }
    const url = `${engineStreamPath(minted.token)}${download ? '?download=1' : ''}`;
    res.status(200).json(
      createResponse({
        success: true,
        data: { url, filename: minted.filename },
      })
    );
  } catch (err) {
    next(err);
  }
}

router.get('/library/:hash/play{/:fileSel}', (req, res, next) =>
  mintAndRespond(req as never, res, next, false)
);
router.get('/library/:hash/download{/:fileSel}', (req, res, next) =>
  mintAndRespond(req as never, res, next, true)
);

// GET /dashboard/usenet/library/:hash/nzb — download the raw NZB for an entry.
// Useful for entries that failed because their articles are missing on every
// provider: the user can export the NZB and try it elsewhere.
router.get('/library/:hash/nzb', async (req, res, next) => {
  try {
    const exported = await exportUsenetLibraryNzb(req.params.hash);
    if (!exported) {
      res.status(404).json(
        createResponse({
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: 'no NZB available for this entry',
          },
        })
      );
      return;
    }
    res.setHeader('Content-Type', 'application/x-nzb');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(exported.filename)}"`
    );
    res.status(200).send(exported.xml);
  } catch (err) {
    next(err);
  }
});

// DELETE /dashboard/usenet/library — remove every entry.
router.delete('/library', async (_req, res, next) => {
  try {
    await clearUsenetLibrary();
    res
      .status(200)
      .json(createResponse({ success: true, data: { cleared: true } }));
  } catch (err) {
    next(err);
  }
});

// DELETE /dashboard/usenet/library/:hash — remove one entry.
router.delete('/library/:hash', async (req, res, next) => {
  try {
    const resolved = await UsenetLibraryRepository.getResolved(req.params.hash);
    await deleteUsenetLibraryEntry(resolved?.entry.nzbHash ?? req.params.hash);
    res
      .status(200)
      .json(createResponse({ success: true, data: { deleted: true } }));
  } catch (err) {
    next(err);
  }
});

// Translate the upload middleware's oversize-file error into a 413.
router.use(
  (
    err: unknown,
    _req: Request,
    res: Response,
    next: (err?: unknown) => void
  ) => {
    if (isFileTooLargeError(err)) {
      const maxMb = Math.floor(appConfig.usenet.maxNzbSize / 1_000_000);
      res.status(413).json(
        createResponse({
          success: false,
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: `NZB exceeds the ${maxMb}MB limit`,
          },
        })
      );
      return;
    }
    next(err);
  }
);

export default router;
