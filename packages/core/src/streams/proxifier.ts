import { config as appConfig } from '../config/index.js';
import { ParsedStream, StreamProxyConfig, UserData } from '../db/schemas.js';
import { constants, createLogger } from '../utils/index.js';
import { takeBasicAuthFromUrl } from '../utils/http/index.js';
import { createProxy } from '../proxy/index.js';
import { PLAYBACK_PATH_PREFIX } from '../debrid/utils.js';
import { mediaInfoIdentity } from '../media-info/identity.js';
import { isTrustedAddon } from '../presets/trust.js';

const logger = createLogger('proxy');

export type ProxyStreamDecision = 'proxy' | 'mark-proxied' | 'skip';

/**
 * Make a proxy decision (see {@link ProxyStreamDecision}) for a single stream.
 *  - `proxy`        - generate a proxied URL for this stream
 *  - `mark-proxied` - the stream URL is already on the proxy host; treat as proxied
 *  - `skip`         - do not proxy
 */
export function evaluateProxyStream(
  stream: ParsedStream,
  proxy: StreamProxyConfig | undefined
): ProxyStreamDecision {
  const streamService = stream.service ? stream.service.id : 'none';
  if (!stream.url || !proxy?.enabled || !proxy.url) {
    return 'skip';
  }
  if (stream.proxied) {
    return 'skip';
  }
  // Served by this instance's engine, which no proxy should sit in front of.
  if (
    stream.service &&
    [constants.AIOSTREAMS_SERVICE, constants.QBITTORRENT_SERVICE].includes(
      stream.service.id
    )
  ) {
    return 'skip';
  }
  let streamUrl: URL;
  let proxyUrl: URL;
  try {
    streamUrl = new URL(stream.url);
    proxyUrl = new URL(proxy.url);
  } catch (error) {
    logger.error(
      {
        err: error instanceof Error ? (error as Error).message : String(error),
      },
      'failed to parse url for proxy check'
    );
    return 'skip';
  }
  // do not proxy the stream if it is a nzbdav/altmount stream from a built-in addon and the proxy is not the built-in proxy (i.e. only allow using built-in proxy for these)
  if (
    stream.service &&
    [constants.NZBDAV_SERVICE, constants.ALTMOUNT_SERVICE].includes(
      stream.service.id
    ) &&
    (streamUrl.host == new URL(appConfig.bootstrap.internalUrl).host ||
      streamUrl.host == new URL(appConfig.bootstrap.baseUrl).host) &&
    proxy.id !== 'builtin'
  ) {
    return 'skip';
  }
  if (
    streamUrl.host === proxyUrl.host &&
    // check for proxy endpoint for stremthru, not needed for mediaflow as all mediaflow links are proxied
    (proxy.id === 'mediaflow' || streamUrl.pathname.includes('/v0/proxy'))
  ) {
    return 'mark-proxied';
  }

  const proxyAddon =
    !proxy.proxiedAddons?.length ||
    proxy.proxiedAddons.includes(stream.addon.preset.id);
  const proxyService =
    !proxy.proxiedServices?.length ||
    proxy.proxiedServices.includes(streamService);

  if (proxy.enabled && proxyAddon && proxyService) {
    return 'proxy';
  }

  return 'skip';
}

/** Whether this stream (and any URL it ultimately resolves to) should be proxied. */
export function shouldProxyStream(
  stream: ParsedStream,
  proxy: StreamProxyConfig | undefined
): boolean {
  return evaluateProxyStream(stream, proxy) === 'proxy';
}

class Proxifier {
  private userData: UserData;

  constructor(userData: UserData) {
    this.userData = userData;
  }

  public async proxify(
    streams: ParsedStream[]
  ): Promise<{ streams: ParsedStream[]; error?: string }> {
    const configuredProxy = this.userData.proxy;
    const remuxOnly =
      !configuredProxy?.enabled &&
      configuredProxy?.remuxForSafari === true &&
      configuredProxy.sendRemuxedHlsToSafari !== false &&
      configuredProxy.id === constants.BUILTIN_SERVICE &&
      appConfig.bootstrap.enableBuiltInRemux;
    if (!configuredProxy?.enabled && !remuxOnly) {
      return { streams };
    }
    if (!configuredProxy) return { streams };
    const effectiveProxy = remuxOnly
      ? {
          ...configuredProxy,
          enabled: true,
          url: appConfig.bootstrap.baseUrl,
          proxiedAddons: undefined,
          proxiedServices: undefined,
        }
      : configuredProxy;

    const streamsToProxy: { stream: ParsedStream; index: number }[] = [];
    streams.forEach((stream, index) => {
      if (!stream.url) return;
      if (
        remuxOnly &&
        (Object.keys(stream.requestHeaders ?? {}).length > 0 ||
          Object.keys(stream.responseHeaders ?? {}).length > 0)
      ) {
        logger.warn(
          'Skipping Safari-only remux for a stream requiring proxy headers'
        );
        return;
      }
      if (remuxOnly) {
        try {
          const address = new URL(stream.url);
          if (address.username || address.password) {
            logger.warn(
              'Skipping Safari-only remux for a stream requiring URL credentials'
            );
            return;
          }
        } catch (error) {
          logger.warn({ err: error }, 'Invalid stream URL for Safari remux');
          return;
        }
      }
      const decision = evaluateProxyStream(stream, effectiveProxy);
      if (decision === 'mark-proxied') {
        stream.proxied = true;
      } else if (decision === 'proxy') {
        streamsToProxy.push({ stream, index });
      }
    });

    if (streamsToProxy.length === 0) {
      return { streams };
    }

    const normaliseHeaders = (
      headers: Record<string, string> | undefined
    ): Record<string, string> | undefined => {
      if (!headers) {
        return undefined;
      }
      const normalisedHeaders: Record<string, string> = {};
      for (const [key, value] of Object.entries(headers)) {
        normalisedHeaders[key.trim().toLowerCase()] = value.trim();
      }
      return normalisedHeaders;
    };
    logger.debug({ count: streamsToProxy.length }, 'proxying streams');

    const proxy = createProxy(configuredProxy);
    const ours = configuredProxy.id === constants.BUILTIN_SERVICE;

    const proxiedUrls = streamsToProxy.length
      ? await proxy.generateUrls(
          streamsToProxy.map(({ stream }) => {
            let url: string = stream.url!;
            let parsedUrl: URL | undefined;

            try {
              parsedUrl = new URL(url);
            } catch {}

            const headers = {
              response: normaliseHeaders(stream.responseHeaders),
              request: normaliseHeaders(stream.requestHeaders),
            };
            const basicAuth = parsedUrl
              ? takeBasicAuthFromUrl(parsedUrl)
              : undefined;
            if (parsedUrl && basicAuth) {
              headers.request = {
                ...headers.request,
                authorization: basicAuth,
              };
              url = parsedUrl.toString();
            }
            // Tag owned-playback URLs so the playback route can detect that a
            // request arrived through our proxy and avoid double-proxying a
            // failover-produced URL.
            const owned = url.includes(PLAYBACK_PATH_PREFIX);
            if (owned && !remuxOnly) {
              url += `${url.includes('?') ? '&' : '?'}${constants.INTERNAL_PROXY_MARKER}=1`;
            }
            // Our playback route probes owned URLs itself.
            const identity =
              ours && !owned && isTrustedAddon(stream.addon)
                ? mediaInfoIdentity(stream)
                : undefined;
            return {
              url,
              filename: stream.filename,
              headers,
              mediaInfo: identity?.releaseKeys.length
                ? {
                    keys: identity.releaseKeys.slice(0, 4),
                    file: identity.file,
                  }
                : undefined,
            };
          })
        )
      : [];

    logger.debug(
      {
        count:
          proxiedUrls && !('error' in proxiedUrls) ? proxiedUrls.length : 0,
      },
      'proxy url generation complete'
    );

    const removeIndexes = new Set<number>();

    streamsToProxy.forEach(({ stream, index }, i) => {
      if (proxiedUrls && !('error' in proxiedUrls)) {
        const proxiedUrl = proxiedUrls?.[i];
        stream.url = proxiedUrl;
        stream.proxied = true;
        // proxy will handle request headers, can be removed here
        stream.requestHeaders = undefined;
      } else {
        removeIndexes.add(index);
      }
    });

    if (removeIndexes.size > 0) {
      logger.warn(
        { count: removeIndexes.size },
        'failed to proxy streams, removing them'
      );
      streams = streams.filter((_, index) => !removeIndexes.has(index));
    }

    return {
      streams,
      error:
        proxiedUrls && 'error' in proxiedUrls ? proxiedUrls.error : undefined,
    };
  }
}

export default Proxifier;
