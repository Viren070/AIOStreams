import { NextFunction, Request, Response, Router } from 'express';
import {
  APIError,
  constants,
  createLogger,
  decodeProxyToken,
  ProxyDataSchema,
  resolveHeaderOverride,
  appConfig,
  getTimeTakenSincePoint,
  makeUrlLogSafe,
  rewriteRequestUrl,
  resolveDispatcher,
  getRedirectHop,
  takeBasicAuthFromUrl,
  MAX_REDIRECTS,
  REQUEST_BODY_HEADERS,
  validateCredentials,
  hasPermission,
  Permission,
  downloadManager,
  NzbTooLargeError,
  BuiltinProxy,
  streamRegistry,
  proxyTargetKey,
  PLAYBACK_PATH_PREFIX,
  withPlayPath,
  onProxiedPlay,
} from '@aiostreams/core';
import { z } from 'zod';
import { request, Dispatcher } from 'undici';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';
import { requireAdmin } from '../../middlewares/auth.js';
import { corsMiddleware } from '../../middlewares/cors.js';
import { StaticFiles } from '../../utils/static-errors.js';
import {
  isRemuxFileName,
  remuxManager,
  RemuxPlaylistNotReadyError,
} from '../../utils/remuxer.js';
import { isSafariBrowser } from '../../utils/safari-user-agent.js';

const logger = createLogger('server');
const router: Router = Router();

function sanitiseHeaderValue(value: string): string {
  return value.replace(/[^\t\x20-\x7e]/g, '');
}

const HOP_BY_HOP = [
  'connection',
  'upgrade',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'proxy-connection',
];

// A helper to iterate over the headers object
function sanitiseHeaders(
  headers: Record<string, string | string[] | number | undefined>
): Record<string, string | string[]> {
  const sanitised: Record<string, string | string[]> = {};

  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined || HOP_BY_HOP.includes(key.toLowerCase())) {
      continue;
    }

    if (Array.isArray(value)) {
      sanitised[key] = value.map((v) => sanitiseHeaderValue(v));
    } else if (typeof value === 'number') {
      sanitised[key] = String(value);
    } else {
      sanitised[key] = sanitiseHeaderValue(value);
    }
  }

  return sanitised;
}

/**
 * Byte offset a client's `Range` header asks for. Suffix ranges (`bytes=-N`)
 * have no known start, so they read as 0.
 */
function rangeStart(header: string | undefined): number {
  const match = /^bytes=(\d+)-/.exec((header ?? '').trim());
  return match ? Number(match[1]) : 0;
}

/**
 * Total size of the resource from a `Content-Range: bytes a-b/total` header.
 * `Content-Length` is the length of the returned range on a 206, so using it
 * would shrink the reported file size on every seek.
 */
function totalFromContentRange(header: string | string[] | undefined): number {
  const value = Array.isArray(header) ? header[0] : header;
  const match = /\/(\d+)\s*$/.exec(value ?? '');
  return match ? Number(match[1]) : 0;
}

function copyHeaders(headers: Record<string, string | string[] | undefined>) {
  const exclude = new Set([
    // Host headers
    'host',
    'x-forwarded-host',
    'x-forwarded-port',
    'x-forwarded-proto',
    'forwarded',
    // IP headers
    'x-client-ip',
    'x-forwarded-for',
    'cf-connecting-ip',
    'do-connecting-ip',
    'fastly-client-ip',
    'true-client-ip',
    'x-real-ip',
    'x-cluster-client-ip',
    'x-forwarded',
    'forwarded-for',
    'x-appengine-user-ip',
    'cf-pseudo-ipv4',
    'x-forwarded-proto',
    'x-aiostreams-remux-internal',
    // Credentials
    'cookie',
    'referer',

    ...HOP_BY_HOP,
  ]);
  return Object.fromEntries(
    Object.entries(headers).filter(([key]) => !exclude.has(key))
  );
}

export default router;

const ProxyAuthSchema = z.object({
  username: z.string(),
  password: z.string(),
});

type ProxyAuth = z.infer<typeof ProxyAuthSchema>;
type ProxyData = z.infer<typeof ProxyDataSchema>;

/**
 * Decode the `{mode}.{auth}.{data}` path segment, then authenticate and
 * authorise the caller. Throws {@link APIError} (mapped to the right status by
 * the route's catch) on any malformed / unauthenticated / unauthorised request.
 */
function decodeAndAuthorizeRequest(
  encryptedAuthAndData: string,
  requestId: string
): { auth: ProxyAuth; data: ProxyData; encrypted: boolean } {
  const decoded = decodeProxyToken(encryptedAuthAndData);
  if (!decoded) {
    logger.error(`[${requestId}] Decryption failed`);
    throw new APIError(
      constants.ErrorCode.ENCRYPTION_ERROR,
      undefined,
      'Could not decrypt data or auth'
    );
  }

  const data = ProxyDataSchema.parse(JSON.parse(decoded.rawData));
  const auth = ProxyAuthSchema.parse(JSON.parse(decoded.rawAuth));

  if (!validateCredentials(auth.username, auth.password)) {
    logger.warn(`[${requestId}] Authentication failed`, {
      username: auth.username,
    });
    throw new APIError(
      constants.ErrorCode.UNAUTHORIZED,
      undefined,
      'Invalid auth'
    );
  }

  if (!hasPermission(auth.username, Permission.Proxy)) {
    logger.warn(`[${requestId}] Proxy access denied`, {
      username: auth.username,
    });
    throw new APIError(
      constants.ErrorCode.FORBIDDEN,
      undefined,
      'Proxy access not permitted for this user'
    );
  }

  return { auth, data, encrypted: decoded.encrypted };
}

/**
 * Build the outbound header set for an upstream request to `urlObj`: client
 * headers + the caller's `requestHeaders`, then per-host / `[context]` override
 * headers, then any URL userinfo folded into a Basic auth header (and stripped
 * from `urlObj`). Header names are lowercased. Mutates `urlObj`.
 */
function buildOutboundHeaders(
  clientHeaders: Record<string, string | string[] | undefined>,
  requestHeaders: Record<string, string> | undefined,
  urlObj: URL,
  context?: 'nzb_grabs'
): Record<string, string | string[] | undefined> {
  const headers = Object.fromEntries(
    Object.entries({ ...clientHeaders, ...requestHeaders }).map(
      ([key, value]) => [key.toLowerCase(), value]
    )
  );
  for (const [name, value] of Object.entries(
    resolveHeaderOverride(urlObj, context)?.headers ?? {}
  )) {
    headers[name.toLowerCase()] = value;
  }
  const basicAuth = takeBasicAuthFromUrl(urlObj);
  if (basicAuth) {
    headers['authorization'] = basicAuth;
  }
  return headers;
}

/**
 * Serve a NZB grab (`type: 'nzb'`) from the NZB cache. Throws
 * {@link APIError} on failure.
 */
async function serveCachedNzb(
  method: string,
  res: Response,
  data: ProxyData,
  requestId: string,
  username: string
): Promise<void> {
  let nzb: Buffer;
  try {
    nzb = await downloadManager.cachedNzb(data.url);
  } catch (error) {
    if (error instanceof NzbTooLargeError) {
      throw new APIError(constants.ErrorCode.BAD_REQUEST, 413, error.message);
    }
    logger.error(`[${requestId}] Failed to grab NZB`, {
      username,
      url: makeUrlLogSafe(data.url),
      error: error instanceof Error ? error.message : String(error),
    });
    throw new APIError(
      constants.ErrorCode.INTERNAL_SERVER_ERROR,
      502,
      'Failed to grab NZB'
    );
  }

  res.status(200);
  res.set('Content-Type', 'application/x-nzb');
  res.set('Content-Length', String(nzb.length));
  if (data.filename) {
    res.set(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(data.filename)}"`
    );
  }
  // Let any caller-supplied response headers win, matching the streaming path.
  if (data.responseHeaders) {
    res.set(data.responseHeaders);
  }
  logger.debug(`[${requestId}] Served NZB from cache`, {
    username,
    bytes: nzb.length,
    url: makeUrlLogSafe(data.url),
  });
  if (method === 'HEAD') {
    res.end();
  } else {
    res.end(nzb);
  }
}

router.use(corsMiddleware);

// POST /generate — produce a proxified URL. Admin-only (dashboard session).
// Credentials are injected server-side from AIOSTREAMS_AUTH for the session
// user — the proxy password never reaches the browser.
const GenerateSchema = ProxyDataSchema.extend({
  encrypt: z.boolean().optional().default(true),
});

router.post(
  '/generate',
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = GenerateSchema.parse(req.body ?? {});
      const username = (req as { user?: { username?: string } }).user?.username;
      const password = username
        ? appConfig.bootstrap.auth?.get(username)
        : undefined;
      if (!username || !password) {
        throw new APIError(
          constants.ErrorCode.UNAUTHORIZED,
          undefined,
          'No AIOSTREAMS_AUTH credentials for the current session user'
        );
      }
      const proxy = new BuiltinProxy({
        id: constants.BUILTIN_SERVICE,
        enabled: true,
        url: appConfig.bootstrap.baseUrl,
        credentials: `${username}:${password}`,
      } as any);
      const urls = await proxy.generateUrls(
        [
          {
            url: body.url,
            filename: body.filename,
            type: body.type ?? 'stream',
            headers: {
              request: body.requestHeaders,
              response: body.responseHeaders,
            },
          },
        ],
        body.encrypt
      );
      if (!urls || 'error' in (urls as object)) {
        throw new APIError(
          constants.ErrorCode.INTERNAL_SERVER_ERROR,
          undefined,
          (urls as { error: string })?.error ?? 'Failed to generate URL'
        );
      }
      res.json({ proxified_url: (urls as string[])[0] });
    } catch (error) {
      next(error);
    }
  }
);

router.get('/remux/:streamId/meta', (req, res) => {
  const session = remuxManager.get(req.params.streamId);
  if (!appConfig.bootstrap.enableBuiltInRemux || !session) {
    res.sendStatus(404);
    return;
  }
  res.set('Cache-Control', 'no-store').json({
    duration: session.duration ?? null,
    startOffset: session.startOffset,
    generation: session.generation,
  });
});

router.post('/remux/:streamId/seek', async (req, res, next) => {
  const session = remuxManager.get(req.params.streamId);
  if (!appConfig.bootstrap.enableBuiltInRemux || !session) {
    res.sendStatus(404);
    return;
  }
  const value = req.query.t;
  const seconds =
    typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (
    !Number.isFinite(seconds) ||
    seconds < 0 ||
    (session.duration !== undefined && seconds >= session.duration)
  ) {
    res.sendStatus(400);
    return;
  }
  const audioValue = req.query.audio;
  const audioIndex =
    audioValue === undefined
      ? undefined
      : typeof audioValue === 'string' && /^\d+$/.test(audioValue)
        ? Number(audioValue)
        : NaN;
  if (
    audioIndex !== undefined &&
    (!Number.isSafeInteger(audioIndex) ||
      !session.probe?.streams?.some(
        (stream) => stream.codec_type === 'audio' && stream.index === audioIndex
      ))
  ) {
    res.sendStatus(400);
    return;
  }
  if (session.seeking) {
    res.sendStatus(409);
    return;
  }
  try {
    const startOffset = await remuxManager.seek(session, seconds, audioIndex);
    res.set('Cache-Control', 'no-store').json({
      startOffset,
      generation: session.generation,
    });
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : String(error) },
      'Remux seek failed'
    );
    next(
      new APIError(
        constants.ErrorCode.INTERNAL_SERVER_ERROR,
        502,
        'Remux seek failed'
      )
    );
  }
});

router.get(
  ['/remux/:streamId/:file', '/remux/:streamId/:generation/:file'],
  async (
    req: Request<{ streamId: string; file: string; generation?: string }>,
    res,
    next
  ) => {
    const session = remuxManager.get(req.params.streamId);
    if (
      !appConfig.bootstrap.enableBuiltInRemux ||
      !session ||
      (req.params.generation !== undefined &&
        req.params.generation !== String(session.generation)) ||
      !isRemuxFileName(req.params.file)
    ) {
      res.sendStatus(404);
      return;
    }
    const generation = session.generation;
    try {
      res.set('Cache-Control', 'no-store');
      res.type(
        req.params.file.endsWith('.m3u8')
          ? 'application/vnd.apple.mpegurl'
          : req.params.file.endsWith('.m4s')
            ? 'video/iso.segment'
            : 'video/mp4'
      );
      if (req.params.file === 'playlist.m3u8') {
        const playlist = await remuxManager.playlist(session);
        if (generation !== session.generation) {
          res.sendStatus(410);
          return;
        }
        res.send(playlist);
      } else {
        const file = await remuxManager.file(session, req.params.file);
        if (generation !== session.generation) {
          res.sendStatus(410);
          return;
        }
        await new Promise<void>((resolve, reject) => {
          res.sendFile(file, (error) => (error ? reject(error) : resolve()));
        });
        if (req.method !== 'HEAD') {
          const contentRange = res.getHeader('Content-Range');
          const range =
            typeof contentRange === 'string'
              ? /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange)
              : null;
          if (res.statusCode === 206 && !range)
            throw new Error('Invalid remux Content-Range');
          await remuxManager.served(
            session,
            req.params.file,
            generation,
            range
              ? {
                  start: Number(range[1]),
                  end: Number(range[2]),
                  size: Number(range[3]),
                }
              : undefined
          );
        }
      }
    } catch (error) {
      if (error instanceof RemuxPlaylistNotReadyError && !res.headersSent) {
        res.set('Retry-After', '1').sendStatus(503);
        return;
      }
      if (
        res.destroyed &&
        error instanceof Error &&
        (error.message === 'Request aborted' ||
          (error as NodeJS.ErrnoException).code === 'ECONNRESET')
      )
        return;
      logger.warn(
        { err: error instanceof Error ? error.message : String(error) },
        'Remux output unavailable'
      );
      if (!res.headersSent) {
        next(
          new APIError(
            constants.ErrorCode.INTERNAL_SERVER_ERROR,
            502,
            'Remux output unavailable'
          )
        );
      }
    }
  }
);

interface ProxyParams {
  encryptedAuthAndData: string;
  filename?: string; // optional
}

router.all(
  '/:encryptedAuthAndData{/:filename}',
  async (req: Request<ProxyParams>, res: Response, next: NextFunction) => {
    const startTime = Date.now();
    const requestId = Math.random().toString(36).substring(7);
    let upstreamResponse: Dispatcher.ResponseData | undefined;
    let auth: { username: string; password: string } | undefined;
    let data: z.infer<typeof ProxyDataSchema> | undefined;
    let clientIp: string | undefined;
    let session: ReturnType<typeof streamRegistry.open> | undefined;

    try {
      const {
        auth: decodedAuth,
        data: decodedData,
        encrypted,
      } = decodeAndAuthorizeRequest(req.params.encryptedAuthAndData, requestId);
      auth = decodedAuth;
      data = decodedData;
      const filename = req.params.filename as string | undefined;
      const internalId = req.get('x-aiostreams-remux-internal');
      const internalSession = remuxManager.internal(internalId);
      const isInternalRemux =
        !!internalSession &&
        internalSession.username === auth.username &&
        internalSession.password === auth.password &&
        ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(
          req.socket.remoteAddress ?? ''
        );
      const resolveRemux =
        req.method === 'GET' && req.query.__aiostreams_remux === 'resolve';

      if (
        !resolveRemux &&
        data.type === 'nzb' &&
        (req.method === 'GET' || req.method === 'HEAD')
      ) {
        await serveCachedNzb(req.method, res, data, requestId, auth.username);
        return;
      }

      // Track the connection
      clientIp = isInternalRemux
        ? internalSession.clientIp
        : req.requestIp || req.ip || req.socket.remoteAddress;

      // prepare and execute upstream request
      const clientHeaders = isInternalRemux
        ? { ...internalSession.headers, range: req.headers.range }
        : copyHeaders(req.headers);

      const isBodyRequest =
        req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH';
      const isGetRequest = req.method === 'GET';
      const playbackUrl =
        req.query[constants.PLAY_PATH_MARKER] === 'jellyfin' &&
        data.url.includes(PLAYBACK_PATH_PREFIX)
          ? withPlayPath(data.url, 'jellyfin')
          : data.url;

      const userAgent = req.get('user-agent') ?? '';
      if (
        appConfig.bootstrap.enableBuiltInRemux &&
        data.directForSafari &&
        !isInternalRemux &&
        isSafariBrowser(userAgent) &&
        (req.method === 'GET' || req.method === 'HEAD')
      ) {
        if (resolveRemux) {
          res.set('Cache-Control', 'no-store').json({ remux: false });
          return;
        }
        const upstream = new URL(data.url);
        if (
          upstream.username ||
          upstream.password ||
          Object.keys(data.requestHeaders ?? {}).length ||
          Object.keys(data.responseHeaders ?? {}).length ||
          Object.keys(resolveHeaderOverride(upstream)?.headers ?? {}).length
        ) {
          throw new APIError(
            constants.ErrorCode.BAD_REQUEST,
            409,
            'This stream requires proxy headers and cannot be sent directly to Safari'
          );
        }
        res.set('Cache-Control', 'no-store').redirect(302, playbackUrl);
        return;
      }
      const remuxEligible =
        appConfig.bootstrap.enableBuiltInRemux &&
        data.remuxForSafari &&
        data.type !== 'nzb' &&
        !isInternalRemux &&
        req.query.__aiostreams_remux !== 'source' &&
        isGetRequest &&
        (!req.headers.range || /^bytes=0-/.test(req.headers.range.trim())) &&
        isSafariBrowser(userAgent);
      if (resolveRemux && !remuxEligible) {
        res.set('Cache-Control', 'no-store').json({ remux: false });
        return;
      }
      if (
        data.remuxOnly &&
        !isInternalRemux &&
        !remuxEligible &&
        (req.method === 'GET' || req.method === 'HEAD')
      ) {
        res.set('Cache-Control', 'no-store').redirect(302, playbackUrl);
        return;
      }
      if (remuxEligible) {
        const audioLanguages =
          typeof req.query.__aiostreams_audio_languages === 'string'
            ? req.query.__aiostreams_audio_languages
                .split(',')
                .filter((language) =>
                  /^[a-z]{2,3}(?:-[a-z]{2,8})?$/i.test(language)
                )
                .slice(0, 10)
            : [];
        const remux = remuxManager.create(
          auth.username,
          auth.password,
          clientIp,
          clientHeaders,
          audioLanguages
        );
        const source = new URL(
          `${constants.BUILTIN_PROXY_PATH_PREFIX}${req.params.encryptedAuthAndData}/${encodeURIComponent(filename ?? '')}`,
          `http://127.0.0.1:${appConfig.bootstrap.port}`
        );
        source.search = new URL(req.originalUrl, 'http://localhost').search;
        source.searchParams.delete('__aiostreams_remux');
        source.searchParams.delete('__aiostreams_audio_languages');
        source.searchParams.delete('__aiostreams_start');
        const requestedStart =
          resolveRemux && typeof req.query.__aiostreams_start === 'string'
            ? Number(req.query.__aiostreams_start)
            : 0;
        let stage: 'probe' | 'start' | 'playlist' = 'probe';
        try {
          const probe = await remuxManager.probe(source.toString(), remux.id);
          const probeMs = Date.now() - startTime;
          if (remuxManager.shouldRemux(probe, remux.audioLanguages)) {
            stage = 'start';
            const start =
              Number.isFinite(requestedStart) &&
              requestedStart > 0 &&
              requestedStart < Number(probe.format?.duration)
                ? requestedStart
                : 0;
            await remuxManager.start(remux, source.toString(), probe, start);
            stage = 'playlist';
            await Promise.all([
              remuxManager.file(remux, 'playlist.m3u8'),
              remuxManager.file(remux, 'init.mp4'),
              remuxManager.readStartOffset(remux, start),
            ]);
            logger.info(
              { probeMs, readyMs: Date.now() - startTime, resumed: start > 0 },
              'Remux first segment ready'
            );
            if (resolveRemux) {
              res.set('Cache-Control', 'no-store').json({
                remux: true,
                duration: remux.duration ?? null,
                startOffset: remux.startOffset,
                ...(start > 0 && { requestedStart: start }),
                audioIndex: remux.audioIndex ?? null,
                audioTracks:
                  remux.probe?.streams
                    ?.filter(
                      (stream) =>
                        stream.codec_type === 'audio' &&
                        stream.index !== undefined
                    )
                    .map((stream) => ({
                      index: stream.index,
                      codec: stream.codec_name ?? null,
                      language: stream.tags?.language ?? null,
                      title: stream.tags?.title ?? null,
                    })) ?? [],
                playlistUrl: `${appConfig.bootstrap.baseUrl}${constants.BUILTIN_PROXY_PATH_PREFIX}remux/${remux.id}/${remux.generation}/playlist.m3u8`,
              });
              return;
            }
            res.redirect(
              302,
              `${appConfig.bootstrap.baseUrl}${constants.BUILTIN_PROXY_PATH_PREFIX}remux/${remux.id}/playlist.m3u8`
            );
            return;
          }
        } catch (error) {
          logger.warn(
            { stage, error: error instanceof Error ? error.name : 'unknown' },
            'Remux probe or startup failed; using normal proxy'
          );
          if (resolveRemux) {
            await remuxManager.remove(remux.id);
            res.set('Cache-Control', 'no-store').json({ remux: false });
            return;
          }
        }
        await remuxManager.remove(remux.id);
        if (resolveRemux) {
          res.set('Cache-Control', 'no-store').json({ remux: false });
          return;
        }
      }

      if (
        data.remuxOnly &&
        !isInternalRemux &&
        (req.method === 'GET' || req.method === 'HEAD')
      ) {
        res.set('Cache-Control', 'no-store').redirect(302, playbackUrl);
        return;
      }

      if (isGetRequest) {
        // Without probes, a viewer that vanishes without a FIN leaves the
        // response hanging on a socket nothing will ever close.
        req.socket.setKeepAlive(true, 60_000);
        // Seeks join the session already open for this (user, ip, target)
        // and skip admission.
        session = streamRegistry.open({
          transport: 'proxy',
          username: auth.username,
          clientIp,
          targetKey: proxyTargetKey(data.url),
          filename,
          displayUrl: makeUrlLogSafe(data.url),
          // Where this read starts, so a seek advances the progress bar
          // instead of restarting it.
          start: rangeStart(req.headers.range),
        });
        if (!session.ok) {
          logger.warn(`[${requestId}] Proxy stream refused`, {
            username: auth.username,
            clientIp,
            reason: session.verdict.reason,
          });
          res
            .status(302)
            .redirect(`/static/${StaticFiles.CONTENT_PROXY_LIMIT_REACHED}`);
          return;
        }
        // A full-buffered player never notices a clean FIN.
        session.handle.onKill(() => {
          if (isInternalRemux) {
            void remuxManager
              .remove(internalSession.id)
              .catch((error: unknown) =>
                logger.error({ err: error }, 'Failed to stop remux session')
              );
          }
          upstreamResponse?.body?.destroy();
          if (!req.socket.destroyed) req.socket.resetAndDestroy();
        });
      }

      const upstreamStartTime = Date.now();
      // Our playback route learns which client path this proxy URL served.
      // FFmpeg opens the same file repeatedly (including Range reads on seek).
      // Reuse only this session's owned playback redirect, not proxy headers.
      let handoff =
        isInternalRemux &&
        isGetRequest &&
        internalSession.playbackRedirect?.from === playbackUrl
          ? internalSession.playbackRedirect
          : undefined;
      let currentUrl = handoff?.to ?? playbackUrl;
      let resolvedPlaybackUrl: string | undefined;

      let redirectCount = 0;
      let method = req.method as Dispatcher.HttpMethod;
      // Set once a redirect rewrites the method to GET: the client body was
      // consumed on the first hop and must not be resent or described.
      let bodyDropped = false;

      while (true) {
        const grabContext = data.type === 'nzb' ? 'nzb_grabs' : undefined;
        const urlObj = rewriteRequestUrl(new URL(currentUrl));
        const { dispatcher, useProxy, proxyIndex } = resolveDispatcher(
          urlObj,
          grabContext
        );
        const headers = buildOutboundHeaders(
          clientHeaders,
          data.requestHeaders,
          urlObj,
          grabContext
        );
        if (bodyDropped) {
          for (const header of REQUEST_BODY_HEADERS) {
            delete headers[header];
          }
        }
        currentUrl = urlObj.toString();
        logger.debug(
          {
            requestId,
            username: auth.username,
            url: makeUrlLogSafe(currentUrl),
            method,
            tunneled: dispatcher ? `true (proxy index ${proxyIndex})` : 'false',
            ...(appConfig.logging.logSensitiveInfo
              ? {
                  headers,
                  dispatcher: useProxy
                    ? appConfig.http.addonProxy[proxyIndex]
                    : undefined,
                }
              : {}),
          },
          'Making upstream request'
        );

        try {
          upstreamResponse = await request(currentUrl, {
            method: method,
            headers: headers,
            dispatcher: dispatcher,
            body: isBodyRequest && !bodyDropped ? req : undefined,
            bodyTimeout: 0,
            headersTimeout: 0,
          });
        } catch (error) {
          if (!handoff || res.destroyed) throw error;
          if (internalSession?.playbackRedirect === handoff)
            internalSession.playbackRedirect = undefined;
          handoff = undefined;
          currentUrl = playbackUrl;
          redirectCount = 0;
          continue;
        }
        if (handoff && upstreamResponse.statusCode >= 400) {
          await upstreamResponse.body.dump();
          if (internalSession?.playbackRedirect === handoff)
            internalSession.playbackRedirect = undefined;
          handoff = undefined;
          currentUrl = playbackUrl;
          redirectCount = 0;
          continue;
        }

        const hop = getRedirectHop(
          upstreamResponse.statusCode,
          upstreamResponse.headers['location'],
          currentUrl,
          method
        );
        if (!hop || redirectCount >= MAX_REDIRECTS) {
          break;
        }
        if (
          !redirectCount &&
          isInternalRemux &&
          !handoff &&
          playbackUrl.startsWith(
            `${appConfig.bootstrap.baseUrl}${PLAYBACK_PATH_PREFIX}`
          ) &&
          /^https?:\/\//i.test(hop.location)
        )
          resolvedPlaybackUrl = hop.location;
        redirectCount++;
        // Release the pooled connection held by the intermediate response.
        await upstreamResponse.body.dump().catch(() => {});
        currentUrl = hop.location;
        method = hop.method as Dispatcher.HttpMethod;
        if (hop.methodChanged) {
          bodyDropped = true;
        }
      }

      if (!upstreamResponse) {
        logger.error(`[${requestId}] Upstream response not found`);
        if (!res.headersSent) {
          next(
            new APIError(
              constants.ErrorCode.INTERNAL_SERVER_ERROR,
              undefined,
              'Upstream response not found'
            )
          );
        }
        return;
      }
      const upstreamDuration = getTimeTakenSincePoint(upstreamStartTime);
      if (
        isInternalRemux &&
        resolvedPlaybackUrl &&
        [200, 206].includes(upstreamResponse.statusCode)
      ) {
        internalSession.playbackRedirect = {
          from: playbackUrl,
          to: resolvedPlaybackUrl,
        };
      }

      // forward upstream response to client
      res.set(sanitiseHeaders(upstreamResponse.headers));
      if (data.responseHeaders) {
        res.set(data.responseHeaders);
      }
      res.status(upstreamResponse.statusCode);

      logger.debug(`[${requestId}] Serving upstream response`, {
        username: auth.username,
        statusCode: upstreamResponse.statusCode,
        upstreamDuration,
        contentType: upstreamResponse.headers['content-type'],
        contentLength: upstreamResponse.headers['content-length'],
        contentRange: upstreamResponse.headers['content-range'],
        targetUrl: currentUrl,
      });

      // Only a token we encrypted can name the release it plays.
      if (
        encrypted &&
        data.mediaInfo &&
        req.method === 'GET' &&
        upstreamResponse.statusCode < 300 &&
        rangeStart(req.headers.range) === 0 &&
        !data.url.includes(PLAYBACK_PATH_PREFIX)
      ) {
        onProxiedPlay({
          path:
            req.query[constants.PLAY_PATH_MARKER] === 'jellyfin'
              ? 'jellyfin'
              : 'stremio',
          url: currentUrl,
          from: data.url,
          headers: data.requestHeaders,
          mediaInfo: data.mediaInfo,
          filename: data.filename,
        });
      }

      if (session?.ok) {
        // Content-Range carries the whole file; Content-Length only this range.
        const declared = Number(upstreamResponse.headers['content-length']);
        const total =
          totalFromContentRange(upstreamResponse.headers['content-range']) ||
          (Number.isFinite(declared) ? declared : 0);
        session.handle.setInfo({ size: total || undefined });
      }

      if (req.method === 'HEAD') {
        res.end();
      } else {
        // Check if streams are still writable before piping
        if (upstreamResponse.body.destroyed || res.destroyed) {
          logger.debug(
            `[${requestId}] Stream already destroyed, skipping pipe`,
            {
              upstreamDestroyed: upstreamResponse.body.destroyed,
              resDestroyed: res.destroyed,
            }
          );
        } else if (session?.ok) {
          const handle = session.handle;
          const counter = new Transform({
            transform(chunk, _enc, cb) {
              handle.addBytes(chunk.length);
              cb(null, chunk);
            },
          });
          await pipeline(upstreamResponse.body, counter, res);
        } else {
          await pipeline(upstreamResponse.body, res);
        }
      }

      logger.debug(`[${requestId}] Proxy connection closed`, {
        username: auth.username,
      });
    } catch (error) {
      if (error instanceof APIError) {
        if (!res.headersSent) {
          next(error);
        }
        return;
      }

      const totalDuration = Date.now() - startTime;

      if (upstreamResponse && !upstreamResponse.body.destroyed) {
        upstreamResponse.body.on('error', (err) => {
          logger.warn(
            `[${requestId}] Failed to destroy upstream response body`,
            {
              error: err instanceof Error ? err.message : String(err),
            }
          );
        });
        upstreamResponse.body.destroy();
      }

      const errorCode = (error as NodeJS.ErrnoException)?.code;
      const isClientDisconnect =
        errorCode === 'ERR_STREAM_PREMATURE_CLOSE' ||
        errorCode === 'ERR_STREAM_UNABLE_TO_PIPE' ||
        errorCode === 'ECONNRESET' ||
        errorCode === 'EPIPE' ||
        errorCode === 'ERR_STREAM_DESTROYED' ||
        (error as Error)?.message?.includes('aborted') ||
        (error as Error)?.message?.includes('destroyed');

      if (!isClientDisconnect) {
        logger.error(`[${requestId}] Proxy request failed`, {
          error: error instanceof Error ? error.message : String(error),
          errorCode,
          durationMs: totalDuration,
          contentLength: upstreamResponse?.headers['content-length'],
          upstreamStatusCode: upstreamResponse?.statusCode,
        });
        if (!res.headersSent) {
          next(
            new APIError(
              constants.ErrorCode.INTERNAL_SERVER_ERROR,
              undefined,
              'Proxy request failed'
            )
          );
        }
      } else {
        logger.debug(`[${requestId}] Client disconnected`, {
          errorCode,
          durationMs: totalDuration,
        });
      }
    } finally {
      // Ends this request only; the session idles out on its own.
      if (session?.ok) session.handle.close();
    }
  }
);
