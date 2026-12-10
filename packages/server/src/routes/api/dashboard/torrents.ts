import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  ACTIVITY_WINDOWS,
  addTorrentDownload,
  clearTorrentLibrary,
  getTorrentActivity,
  getTorrentLive,
  type ActivityWindow,
  createLogger,
  DebridError,
  EngineError,
  exportTorrentFile,
  removeLibraryTorrent,
  repairTorrentNow,
  requeueTorrent,
  setTorrentKept,
  torrentDetails,
  torrentFileUrl,
  torrentOverview,
} from '@aiostreams/core';
import { createResponse } from '../../../utils/responses.js';
import {
  isFileTooLargeError,
  torrentUpload,
} from '../../../middlewares/upload.js';

const router: Router = Router();
const logger = createLogger('dashboard:torrents');

function username(req: { user?: { username?: string } }): string {
  return req.user?.username ?? 'admin';
}

function fail(res: Response, status: number, code: string, message: string) {
  res
    .status(status)
    .json(createResponse({ success: false, error: { code, message } }));
}

function notFound(res: Response): void {
  fail(res, 404, 'NOT_FOUND', 'No torrent in the library has that hash');
}

router.get('/', async (_req, res, next) => {
  try {
    res.json(createResponse({ success: true, data: await torrentOverview() }));
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/torrents/live: rates, the cache and the busiest torrents, or
// null while the engine isn't running.
router.get('/live', async (_req, res, next) => {
  try {
    const live = (await getTorrentLive()) ?? null;
    res.json(createResponse({ success: true, data: live }));
  } catch (err) {
    next(err);
  }
});

router.get('/activity', async (req, res, next) => {
  try {
    const asked = String(req.query.window ?? '24h') as ActivityWindow;
    const window = ACTIVITY_WINDOWS.includes(asked) ? asked : '24h';
    res.json(
      createResponse({ success: true, data: await getTorrentActivity(window) })
    );
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/torrents: add magnets, info hashes or `.torrent` links
// (`links`, one per line) and `.torrent` files (`torrents`). Each is added
// on its own; the answer counts them.
router.post('/', torrentUpload('torrents'), async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as { links?: unknown };
    const links = String(body.links ?? '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const files = ((req.files as Express.Multer.File[] | undefined) ?? []).map(
      (f) => f.buffer
    );
    if (links.length + files.length === 0) {
      return fail(
        res,
        400,
        'BAD_REQUEST',
        'a magnet, link or file is required'
      );
    }
    const inputs = [
      ...links.map((link) => ({ link })),
      ...files.map((file) => ({ file })),
    ];
    let added = 0;
    const errors: string[] = [];
    for (const input of inputs) {
      try {
        await addTorrentDownload({
          ...input,
          origin: 'dashboard',
          owner: username(req),
        });
        added++;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'failed to add');
      }
    }
    logger.info(
      { username: username(req), added, failed: errors.length },
      'torrents added'
    );
    res.json(
      createResponse({
        success: true,
        data: { added, failed: errors.length, error: errors[0] },
      })
    );
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/torrents/requeue: import { hashes } again.
router.post('/requeue', async (req, res, next) => {
  try {
    const hashes = (req.body ?? {}).hashes;
    if (!Array.isArray(hashes) || hashes.length === 0) {
      return fail(res, 400, 'BAD_REQUEST', 'hashes is required');
    }
    let requeued = 0;
    const errors: string[] = [];
    for (const hash of new Set(hashes.map(String))) {
      try {
        await requeueTorrent(hash.toLowerCase());
        requeued++;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'failed to requeue');
      }
    }
    logger.info(
      { username: username(req), requeued, failed: errors.length },
      'torrents requeued'
    );
    res.json(
      createResponse({
        success: true,
        data: { requeued, failed: errors.length, error: errors[0] },
      })
    );
  } catch (err) {
    next(err);
  }
});

router.get('/:hash', async (req, res, next) => {
  try {
    const details = await torrentDetails(req.params.hash);
    if (!details) return notFound(res);
    res.json(createResponse({ success: true, data: details }));
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/torrents/:hash/keep: { keep } downloads it whole and seeds
// it, or goes back to streaming it and deletes what was downloaded.
router.post('/:hash/keep', async (req, res, next) => {
  try {
    const keep = (req.body ?? {}).keep === true;
    await setTorrentKept(req.params.hash, keep);
    res.json(createResponse({ success: true, data: { kept: keep } }));
  } catch (err) {
    if (err instanceof DebridError) {
      return fail(res, err.statusCode, err.code ?? 'BAD_REQUEST', err.message);
    }
    if (err instanceof EngineError) {
      return fail(res, err.status, 'ENGINE_ERROR', err.message);
    }
    next(err);
  }
});

// GET /dashboard/torrents/:hash/torrent: the `.torrent` file.
router.get('/:hash/torrent', async (req, res, next) => {
  try {
    const exported = await exportTorrentFile(req.params.hash);
    if (!exported) return notFound(res);
    res.setHeader('Content-Type', 'application/x-bittorrent');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(exported.filename)}`
    );
    res.status(200).send(exported.file);
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/torrents/:hash/play/:index? and .../download/:index?: a
// stream URL for the file, or its only feature file when none is given.
async function fileUrl(
  req: Request,
  res: Response,
  next: NextFunction,
  download: boolean
): Promise<void> {
  try {
    const index = req.params.index;
    const minted = await torrentFileUrl(String(req.params.hash), {
      index: index === undefined ? undefined : Number(index),
      owner: username(req),
      download,
    });
    if (!minted) {
      return fail(
        res,
        404,
        'NOT_FOUND',
        'Pick a file to play from this torrent'
      );
    }
    res.json(createResponse({ success: true, data: minted }));
  } catch (err) {
    next(err);
  }
}

router.get('/:hash/play{/:index}', (req, res, next) =>
  fileUrl(req, res, next, false)
);
router.get('/:hash/download{/:index}', (req, res, next) =>
  fileUrl(req, res, next, true)
);

// POST /dashboard/torrents/:hash/repair: have the arr that grabbed it replace it.
router.post('/:hash/repair', async (req, res, next) => {
  try {
    const outcome = await repairTorrentNow(req.params.hash.toLowerCase());
    res.json(createResponse({ success: true, data: { outcome } }));
  } catch (err) {
    next(err);
  }
});

// DELETE /dashboard/torrents: every torrent, with what the engine holds.
router.delete('/', async (_req, res, next) => {
  try {
    await clearTorrentLibrary();
    res.json(createResponse({ success: true, data: { cleared: true } }));
  } catch (err) {
    next(err);
  }
});

router.delete('/:hash', async (req, res, next) => {
  try {
    await removeLibraryTorrent(req.params.hash);
    res.json(createResponse({ success: true, data: { removed: true } }));
  } catch (err) {
    next(err);
  }
});

// Translate the upload middleware's oversize-file error into a 413.
router.use(
  (err: unknown, _req: Request, res: Response, next: NextFunction): void => {
    if (isFileTooLargeError(err)) {
      return fail(
        res,
        413,
        'PAYLOAD_TOO_LARGE',
        'That .torrent file is too large'
      );
    }
    next(err);
  }
);

export default router;
