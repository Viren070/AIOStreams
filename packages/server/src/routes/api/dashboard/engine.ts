import { Router } from 'express';
import {
  countEngineLibrary,
  engineArchiveUrl,
  engineDisk,
  engineProgramStatus,
  engineRoute,
  listEngineLibrary,
  mediaInfoProber,
  setLibraryProtected,
  torrentEngineState,
  torrentLibraryBus,
  usenetEngineState,
  usenetLibraryBus,
  type EngineLibraryKind,
  type EngineLibraryOrigin,
  type EngineLibrarySort,
  type EngineLibraryState,
  type ProbeFinished,
} from '@aiostreams/core';
import { createResponse } from '../../../utils/responses.js';

const router: Router = Router();

const KINDS: EngineLibraryKind[] = ['usenet', 'torrent'];
const STATES: EngineLibraryState[] = [
  'queued',
  'active',
  'ready',
  'degraded',
  'failed',
];
const ORIGINS: EngineLibraryOrigin[] = ['playback', 'dashboard', 'arr'];
const SORTS: EngineLibrarySort[] = ['activity', 'added', 'name', 'size'];

/** The values of a comma-separated parameter that are allowed. */
function csv<T extends string>(value: unknown, allowed: T[]): T[] {
  return String(value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is T => allowed.includes(s as T));
}

function one<T extends string>(value: unknown, allowed: T[]): T | undefined {
  return allowed.includes(value as T) ? (value as T) : undefined;
}

// GET /dashboard/engine/status: the program, where each engine stands, each
// one's part of the library, and what each stores on disk.
router.get('/status', async (_req, res, next) => {
  try {
    const [program, library, disk, usenetRoute, torrentRoute] =
      await Promise.all([
        engineProgramStatus(),
        countEngineLibrary(),
        engineDisk(),
        engineRoute('usenet'),
        engineRoute('torrent'),
      ]);
    const engines = {
      usenet: { ...usenetEngineState(), route: usenetRoute },
      torrent: { ...torrentEngineState(), route: torrentRoute },
    };
    res.status(200).json(
      createResponse({
        success: true,
        data: { program, engines, library, disk },
      })
    );
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/engine/library: a page of usenet releases and torrents.
router.get('/library', async (req, res, next) => {
  try {
    const limit = Number(req.query.limit);
    const offset = Number(req.query.offset);
    const page = await listEngineLibrary({
      kind: one(req.query.kind, KINDS),
      states: csv(req.query.states, STATES),
      origins: csv(req.query.origins, ORIGINS),
      search: String(req.query.q ?? '').trim() || undefined,
      sort: one(req.query.sort, SORTS),
      dir: req.query.dir === 'asc' ? 'asc' : 'desc',
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
    res.status(200).json(createResponse({ success: true, data: page }));
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/engine/library/:kind/:id/archive: a URL for every file of an
// item as one `.tar`.
router.get('/library/:kind/:id/archive', async (req, res, next) => {
  try {
    const kind = one(req.params.kind, KINDS);
    const minted = kind && (await engineArchiveUrl(kind, req.params.id));
    if (!minted) {
      res.status(404).json(
        createResponse({
          success: false,
          error: { code: 'NOT_FOUND', message: 'No such item in the library' },
        })
      );
      return;
    }
    res.status(200).json(createResponse({ success: true, data: minted }));
  } catch (err) {
    next(err);
  }
});

// POST /dashboard/engine/library/:kind/:id/protect: { protected } keeps an item
// until someone deletes it, or lets the retention remove it again.
router.post('/library/:kind/:id/protect', async (req, res, next) => {
  try {
    const kind = one(req.params.kind, KINDS);
    const value = (req.body ?? {}).protected === true;
    if (!kind || !(await setLibraryProtected(kind, req.params.id, value))) {
      res.status(404).json(
        createResponse({
          success: false,
          error: { code: 'NOT_FOUND', message: 'No such item in the library' },
        })
      );
      return;
    }
    res
      .status(200)
      .json(createResponse({ success: true, data: { protected: value } }));
  } catch (err) {
    next(err);
  }
});

// GET /dashboard/engine/library/stream: SSE with a `change` frame whenever
// either library changes or a probe stores media info, so the page refetches
// instead of polling.
router.get('/library/stream', (req, res) => {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  let closed = false;
  let pending: NodeJS.Timeout | null = null;
  // Bursts (bulk deletes, a pack's files probed) come out as one frame.
  const onChange = () => {
    if (closed || pending) return;
    pending = setTimeout(() => {
      pending = null;
      if (!closed) res.write('data: {"type":"change"}\n\n');
    }, 250);
  };
  const onProbe = ({ releaseKeys, outcome }: ProbeFinished) => {
    if (
      outcome === 'stored' &&
      releaseKeys.some((k) => k.startsWith('nh1:') || k.startsWith('btih:'))
    ) {
      onChange();
    }
  };
  usenetLibraryBus.on('change', onChange);
  torrentLibraryBus.on('change', onChange);
  mediaInfoProber.on('finished', onProbe);
  const heartbeat = setInterval(() => res.write(':hb\n\n'), 15_000);

  req.on('close', () => {
    closed = true;
    usenetLibraryBus.off('change', onChange);
    torrentLibraryBus.off('change', onChange);
    mediaInfoProber.off('finished', onProbe);
    if (pending) clearTimeout(pending);
    clearInterval(heartbeat);
    res.end();
  });
});

export default router;
