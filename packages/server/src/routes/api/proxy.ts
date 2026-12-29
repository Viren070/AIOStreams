import { NextFunction, Request, Response, Router } from 'express';
import {
  APIError,
  constants,
  createLogger,
  decodeProxyToken,
  ProxyDataSchema,
  type ProxyData,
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
  encodeProxyToken,
  urlFilename,
  isPlaylistCandidate,
  decodePlaylistBody,
  isRewritablePlaylist,
  rewritePlaylist,
  MAX_PLAYLIST_BYTES,
  CROSS_ORIGIN_SENSITIVE_HEADERS,
  getSimpleTextHash,
} from '@aiostreams/core';
import { z } from 'zod';
import { request, Dispatcher } from 'undici';
import { pipeline } from 'stream/promises';
import { Readable, Transform } from 'stream';
import { requireAdmin } from '../../middlewares/auth.js';
import { corsMiddleware } from '../../middlewares/cors.js';
import { StaticFiles } from '../../utils/static-errors.js';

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

function headerValue(
  header: string | string[] | undefined
): string | undefined {
  return Array.isArray(header) ? header[0] : header;
}

/**
 * Total size of the resource from a `Content-Range: bytes a-b/total` header.
 * `Content-Length` is the length of the returned range on a 206, so using it
 * would shrink the reported file size on every seek.
 */
function totalFromContentRange(header: string | string[] | undefined): number {
  const match = /\/(\d+)\s*$/.exec(headerValue(header) ?? '');
  return match ? Number(match[1]) : 0;
}

/**
 * Whether an upstream response holds the whole resource: a 200, or a 206 whose
 * range spans every byte (players like ffmpeg ask for `bytes=0-`).
 */
function isWholeBody(
  statusCode: number,
  contentRange: string | string[] | undefined
): boolean {
  if (statusCode === 200) return true;
  if (statusCode !== 206) return false;
  const match = /^bytes 0-(\d+)\/(\d+)\s*$/.exec(
    headerValue(contentRange) ?? ''
  );
  return !!match && Number(match[1]) + 1 === Number(match[2]);
}

/**
 * Buffer a likely playlist and rewrite it. Anything that turns out not to be
 * one, or is too large, comes back as a stream of its raw bytes.
 */
async function rewritePlaylistBody(
  body: Readable,
  contentEncoding: string | undefined,
  rewrite: (text: string) => string | null
): Promise<{ playlist?: Buffer; passthrough?: Readable }> {
  const chunks: Buffer[] = [];
  let size = 0;
  const it = body[Symbol.asyncIterator]();
  for (let next = await it.next(); !next.done; next = await it.next()) {
    chunks.push(next.value);
    size += next.value.length;
    if (size > MAX_PLAYLIST_BYTES) {
      const rest = { [Symbol.asyncIterator]: () => it };
      const replay = async function* () {
        yield* chunks;
        yield* rest;
      };
      return { passthrough: Readable.from(replay(), { objectMode: false }) };
    }
  }
  const data = Buffer.concat(chunks);
  const text = decodePlaylistBody(data, contentEncoding)?.toString('utf8');
  if (text !== undefined && isRewritablePlaylist(text)) {
    const rewritten = rewrite(text);
    if (rewritten !== null) return { playlist: Buffer.from(rewritten) };
  }
  return { passthrough: Readable.from([data], { objectMode: false }) };
}

/** Low-latency HLS delivery directives a player adds to playlist reloads. */
const HLS_DIRECTIVES = ['_HLS_msn', '_HLS_part', '_HLS_skip'];

/**
 * `url` with the client's delivery directives set. Other query pairs stay byte
 * for byte, since signed URLs may depend on them.
 */
function withHlsDirectives(url: string, query: Request['query']): string {
  const supplied = HLS_DIRECTIVES.filter(
    (name) => typeof query[name] === 'string'
  );
  if (!supplied.length) return url;
  const target = new URL(url);
  const pairs = target.search ? target.search.slice(1).split('&') : [];
  const kept = pairs.filter((pair) => !supplied.includes(pair.split('=')[0]));
  const directives = supplied.map(
    (name) => `${name}=${encodeURIComponent(query[name] as string)}`
  );
  target.search = [...kept, ...directives].join('&');
  return target.toString();
}

/** Headers fit for another origin than the one they were given for. */
function withoutCredentials<T>(headers: Record<string, T>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) => !CROSS_ORIGIN_SENSITIVE_HEADERS.includes(name.toLowerCase())
    )
  );
}

/**
 * Child URLs already minted. Encryption is randomised, so without this every
 * live refresh would rename every URI.
 */
const childUrlCache = new Map<string, string>();
const CHILD_URL_CACHE_SIZE = 10_000;
/** Longer ones aren't cached, which bounds the cache's memory. */
const MAX_CACHED_CHILD_URL_LENGTH = 4096;

/**
 * Maps a playlist URI to an encrypted proxy URL that joins the playlist's
 * session. Credentials only go to the origin of `source`, the URL they came
 * with. The result is relative, so it works on any host or path prefix.
 */
function playlistChildUrls(
  auth: z.infer<typeof ProxyAuthSchema>,
  requestHeaders: ProxyData['requestHeaders'],
  source: URL,
  parent: string,
  playlistPath: string
): (url: string) => string {
  const foreignHeaders = requestHeaders && withoutCredentials(requestHeaders);
  // Children sit beside the token: one `../` per path segment after it.
  const prefix = '../'.repeat(playlistPath.split('/').length - 2);
  return (resolved) => {
    const target = new URL(resolved);
    const own = target.origin === source.origin;
    if (own && !target.username && !target.password) {
      target.username = source.username;
      target.password = source.password;
    }
    const url = target.toString();
    const headers = own ? requestHeaders : foreignHeaders;
    const key = getSimpleTextHash(JSON.stringify([auth, parent, headers, url]));
    let child = childUrlCache.get(key);
    // Re-inserted on every use, so the oldest entry is the least recently used.
    if (child !== undefined) {
      childUrlCache.delete(key);
    } else {
      child = `${encodeProxyToken(
        auth,
        { url, type: 'stream', requestHeaders: headers, parent },
        true
      )}/${encodeURIComponent(urlFilename(url))}`;
      if (child.length > MAX_CACHED_CHILD_URL_LENGTH) return prefix + child;
      if (childUrlCache.size >= CHILD_URL_CACHE_SIZE) {
        childUrlCache.delete(childUrlCache.keys().next().value!);
      }
    }
    childUrlCache.set(key, child);
    return prefix + child;
  };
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

/**
 * Decode the `{mode}.{auth}.{data}` path segment, then authenticate and
 * authorise the caller. Throws {@link APIError} (mapped to the right status by
 * the route's catch) on any malformed / unauthenticated / unauthorised request.
 */
function decodeAndAuthorizeRequest(
  encryptedAuthAndData: string,
  requestId: string
): {
  auth: z.infer<typeof ProxyAuthSchema>;
  data: z.infer<typeof ProxyDataSchema>;
  encrypted: boolean;
} {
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
  withCredentials: boolean,
  context?: 'nzb_grabs'
): Record<string, string | string[] | undefined> {
  const merged = { ...clientHeaders, ...requestHeaders };
  const headers = Object.fromEntries(
    Object.entries(withCredentials ? merged : withoutCredentials(merged)).map(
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
  data: z.infer<typeof ProxyDataSchema>,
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

      if (
        data.type === 'nzb' &&
        (req.method === 'GET' || req.method === 'HEAD')
      ) {
        await serveCachedNzb(req.method, res, data, requestId, auth.username);
        return;
      }

      const parent = encrypted ? data.parent : undefined;
      // Playlist children share their playlist's session.
      const targetKey = parent ?? proxyTargetKey(data.url);

      // Track the connection
      clientIp = req.requestIp || req.ip || req.socket.remoteAddress;

      // prepare and execute upstream request
      const clientHeaders = copyHeaders(req.headers);
      // Children take credentials only from their token, which scopes them.
      if (parent) delete clientHeaders.authorization;
      // A partial playlist can't be rewritten, so always fetch it whole.
      if (req.method === 'GET' && isPlaylistCandidate(data.url)) {
        delete clientHeaders.range;
      }

      const isBodyRequest =
        req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH';
      const isGetRequest = req.method === 'GET';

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
          targetKey,
          child: !!parent,
          filename,
          displayUrl: makeUrlLogSafe(data.url),
          // Where this read starts, so a seek advances the progress bar
          // instead of restarting it.
          start: parent ? 0 : rangeStart(req.headers.range),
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
          upstreamResponse?.body?.destroy();
          if (!req.socket.destroyed) req.socket.resetAndDestroy();
        });
      }

      const upstreamStartTime = Date.now();
      // Our playback route learns which client path this proxy URL served.
      let currentUrl =
        req.query[constants.PLAY_PATH_MARKER] === 'jellyfin' &&
        data.url.includes(PLAYBACK_PATH_PREFIX)
          ? withPlayPath(data.url, 'jellyfin')
          : data.url;
      currentUrl = withHlsDirectives(currentUrl, req.query);

      let redirectCount = 0;
      let method = req.method as Dispatcher.HttpMethod;
      // Set once a redirect rewrites the method to GET: the client body was
      // consumed on the first hop and must not be resent or described.
      let bodyDropped = false;
      // This hop's URL before mapping: what redirects and playlist URIs
      // resolve against.
      let publicUrl: string;
      const sourceOrigin = rewriteRequestUrl(new URL(data.url)).origin;

      while (true) {
        const grabContext = data.type === 'nzb' ? 'nzb_grabs' : undefined;
        publicUrl = currentUrl;
        const urlObj = rewriteRequestUrl(new URL(currentUrl));
        const { dispatcher, useProxy, proxyIndex } = resolveDispatcher(
          urlObj,
          grabContext
        );
        const headers = buildOutboundHeaders(
          clientHeaders,
          data.requestHeaders,
          urlObj,
          // Like a browser, keep credentials off redirects to other origins.
          urlObj.origin === sourceOrigin,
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

        upstreamResponse = await request(currentUrl, {
          method: method,
          headers: headers,
          dispatcher: dispatcher,
          body: isBodyRequest && !bodyDropped ? req : undefined,
          bodyTimeout: 0,
          headersTimeout: 0,
        });

        const hop = getRedirectHop(
          upstreamResponse.statusCode,
          upstreamResponse.headers['location'],
          publicUrl,
          method
        );
        if (!hop || redirectCount >= MAX_REDIRECTS) {
          break;
        }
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

      // Rewrite HLS playlists so every URI in them comes back through here.
      let playlist: Buffer | undefined;
      let passthrough: Readable | undefined;
      if (
        req.method === 'GET' &&
        isPlaylistCandidate(
          currentUrl,
          headerValue(upstreamResponse.headers['content-type'])
        ) &&
        isWholeBody(
          upstreamResponse.statusCode,
          upstreamResponse.headers['content-range']
        )
      ) {
        // A stalled upstream would hold the response after the client left.
        const abort = () => upstreamResponse?.body.destroy();
        res.once('close', abort);
        if (res.destroyed) abort();
        const toChildUrl = playlistChildUrls(
          auth,
          data.requestHeaders,
          new URL(data.url),
          targetKey,
          req.path
        );
        ({ playlist, passthrough } = await rewritePlaylistBody(
          upstreamResponse.body,
          headerValue(upstreamResponse.headers['content-encoding']),
          (text) => rewritePlaylist(text, publicUrl, toChildUrl)
        ));
      }

      // forward upstream response to client
      res.set(sanitiseHeaders(upstreamResponse.headers));
      if (data.responseHeaders) {
        res.set(data.responseHeaders);
      }
      if (playlist) {
        // These describe upstream's bytes, not the rewritten body.
        res.removeHeader('content-encoding');
        res.removeHeader('content-range');
        res.removeHeader('accept-ranges');
        res.removeHeader('etag');
        res.set('Content-Length', String(playlist.length));
        res.set('Content-Type', 'application/vnd.apple.mpegurl');
      }
      res.status(playlist ? 200 : upstreamResponse.statusCode);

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
        !playlist &&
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
        if (playlist || parent) {
          // Played as many short requests, whose sizes aren't the stream's.
          session.handle.setInfo({ segmented: true });
        } else {
          // Content-Range carries the whole file; Content-Length only this range.
          const declared = Number(upstreamResponse.headers['content-length']);
          const total =
            totalFromContentRange(upstreamResponse.headers['content-range']) ||
            (Number.isFinite(declared) ? declared : 0);
          session.handle.setInfo({ size: total || undefined });
        }
      }

      if (playlist) {
        logger.debug(`[${requestId}] Rewrote playlist`, {
          username: auth.username,
          bytes: playlist.length,
        });
        if (session?.ok) session.handle.addBytes(playlist.length);
        res.end(playlist);
      } else if (req.method === 'HEAD') {
        res.end();
      } else {
        const body = passthrough ?? upstreamResponse.body;
        // Check if streams are still writable before piping
        if (body.destroyed || res.destroyed) {
          logger.debug(
            `[${requestId}] Stream already destroyed, skipping pipe`,
            {
              upstreamDestroyed: body.destroyed,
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
          await pipeline(body, counter, res);
        } else {
          await pipeline(body, res);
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
        // Upstream resets look the same; answer if we still can.
        if (!res.headersSent && !res.destroyed) {
          next(
            new APIError(
              constants.ErrorCode.INTERNAL_SERVER_ERROR,
              502,
              'Upstream connection failed'
            )
          );
        }
      }
    } finally {
      // Ends this request only; the session idles out on its own.
      if (session?.ok) session.handle.close();
    }
  }
);
