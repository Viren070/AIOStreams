import { Router, type Request, type Response } from 'express';
import { createHash } from 'crypto';
import {
  lookupFor,
  msToTicks,
  SegmentSubmitError,
  segmentsEnabled,
  segmentSubmissionsEnabled,
  segmentsFor,
  submitSegment,
  type Segment,
  type SegmentType,
  type SubmittableSegmentType,
  type UserData,
} from '@aiostreams/core';
import { bodyOf, jf, jfOptional, param } from './context.js';
import { locate } from './playback.js';

const router: Router = Router({ mergeParams: true });

const KNOWN_TYPES: SegmentType[] = ['Intro', 'Recap', 'Outro'];
const EMPTY = { Items: [] as unknown[], TotalRecordCount: 0, StartIndex: 0 };

/**
 * Stable per (item, type) so a client that re-reads sees the same ids. Nothing
 * dereferences a segment id, it only has to be a guid-shaped constant.
 */
function segmentId(itemId: string, type: SegmentType): string {
  return createHash('sha256')
    .update(`${itemId}|${type}`)
    .digest('hex')
    .slice(0, 32);
}

/** Absent means every type; an empty array means the configuration turned them all off. */
function allowedTypes(userData: UserData): Set<SegmentType> | null {
  const configured = userData.jellyfin?.segmentTypes;
  return configured ? new Set(configured) : null;
}

function requestedTypes(req: Request): Set<string> | null {
  const raw = req.query.includeSegmentTypes;
  const values = (Array.isArray(raw) ? raw : [raw])
    .filter((v): v is string => typeof v === 'string')
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
  return values.length ? new Set(values) : null;
}

async function mediaSegments(req: Request, res: Response) {
  if (!segmentsEnabled()) {
    res.json(EMPTY);
    return;
  }
  const itemId = param(req, 'itemId');
  const loc = await locate(req, itemId);
  if (!loc || loc.ctx.userData.jellyfin?.segments === false) {
    res.json(EMPTY);
    return;
  }

  // The memo is the only place a real runtime is on hand.
  const lookup = lookupFor(loc.descriptor, loc.memo?.runtimeMs);
  if (!lookup) {
    res.json(EMPTY);
    return;
  }

  const allowed = allowedTypes(loc.ctx.userData);
  const requested = requestedTypes(req);
  const wanted = (s: string) =>
    (!allowed || allowed.has(s as SegmentType)) &&
    (!requested || requested.has(s));
  // Only types we can produce, or a request for Commercial waits on every provider.
  const types = requested
    ? KNOWN_TYPES.filter(wanted)
    : allowed && [...allowed];
  if (types?.length === 0) {
    res.json(EMPTY);
    return;
  }
  const segments = (
    await segmentsFor(
      lookup,
      { pmdbApiKey: loc.ctx.userData.pmdbApiKey },
      types ?? undefined
    )
  ).filter((s: Segment) => wanted(s.type));

  res.json({
    Items: segments.map((s) => ({
      Id: segmentId(itemId, s.type),
      ItemId: itemId,
      Type: s.type,
      StartTicks: msToTicks(s.startMs),
      EndTicks: msToTicks(s.endMs),
    })),
    TotalRecordCount: segments.length,
    StartIndex: 0,
  });
}

router.get('/MediaSegments/:itemId', jfOptional(mediaSegments));

/**
 * A segment the viewer marked, sent on to IntroDB with the configuration's
 * own key, which never leaves the server. The body is `Type` and `StartMs`
 * and `EndMs` in the file's time.
 */
router.post(
  '/AIOStreams/Segments/:itemId',
  jf(async (req, res, ctx) => {
    if (ctx.apiKey) {
      res.status(403).json({ Message: 'Not available to API keys' });
      return;
    }
    if (!segmentSubmissionsEnabled()) {
      res
        .status(404)
        .json({ Message: 'Skip markers are turned off on this server' });
      return;
    }
    const apiKey = ctx.userData.introdbApiKey;
    if (!apiKey) {
      res
        .status(404)
        .json({ Message: 'This configuration has no IntroDB API key' });
      return;
    }
    const body = bodyOf(req);
    const type = body.Type;
    const startMs = body.StartMs;
    const endMs = body.EndMs;
    // The type itself is checked against the item's kind in core.
    if (
      typeof type !== 'string' ||
      typeof startMs !== 'number' ||
      typeof endMs !== 'number'
    ) {
      res
        .status(400)
        .json({ Message: 'A segment needs a Type, StartMs and EndMs' });
      return;
    }
    const loc = await locate(req, param(req, 'itemId'));
    if (!loc) {
      res.status(404).json({ Message: 'Item not found' });
      return;
    }
    const lookup = lookupFor(loc.descriptor);
    if (!lookup) {
      res
        .status(400)
        .json({ Message: 'Only movies and episodes take segments' });
      return;
    }
    try {
      const result = await submitSegment(
        lookup,
        { type: type as SubmittableSegmentType, startMs, endMs },
        apiKey
      );
      res.json({ Id: result.id, Status: result.status });
    } catch (error) {
      if (!(error instanceof SegmentSubmitError)) throw error;
      res.status(error.status).json({ Message: error.message });
    }
  })
);

export default router;
