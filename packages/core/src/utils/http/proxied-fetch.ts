import { fetch as undiciFetch } from 'undici';
import { resolveDispatcher } from './dispatcher.js';
import { isRefusedUrl, PrivateAddressError } from './private-addresses.js';
import {
  CROSS_ORIGIN_SENSITIVE_HEADERS,
  getRedirectHop,
  MAX_REDIRECTS,
} from './redirects.js';
import { isBadPort, rewriteRequestUrl, takeBasicAuthFromUrl } from './url.js';

export interface ProxiedFetchOptions {
  method?: 'GET' | 'HEAD';
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function hasHeader(
  headers: Record<string, string>,
  lowerName: string
): boolean {
  return Object.keys(headers).some((k) => k.toLowerCase() === lowerName);
}

function deleteHeadersCaseInsensitive(
  headers: Record<string, string>,
  lowerNames: ReadonlySet<string>
): void {
  for (const key of Object.keys(headers)) {
    if (lowerNames.has(key.toLowerCase())) {
      delete headers[key];
    }
  }
}

const CROSS_ORIGIN_STRIP_HEADERS = new Set<string>([
  ...CROSS_ORIGIN_SENSITIVE_HEADERS.map((h) => h.toLowerCase()),
  'if-none-match',
]);

/**
 * Streaming Web `fetch` wrapper that honors `ADDON_PROXY` / `ADDON_PROXY_CONFIG`,
 * `REQUEST_URL_MAPPINGS`, blocked ports, and per-hop SSRF checks across redirects.
 */
export async function fetchProxied(
  rawUrl: string,
  options: ProxiedFetchOptions = {}
): Promise<globalThis.Response> {
  let currentUrl = rewriteRequestUrl(new URL(rawUrl));
  let method: string = options.method ?? 'GET';
  const currentHeaders: Record<string, string> = { ...options.headers };

  for (let redirects = 0; ; redirects++) {
    options.signal?.throwIfAborted();
    if (currentUrl.protocol !== 'http:' && currentUrl.protocol !== 'https:') {
      throw new Error(`Unsupported protocol: ${currentUrl.protocol}`);
    }
    if (isBadPort(currentUrl)) {
      throw new Error(`Requests to port ${currentUrl.port} are blocked`);
    }

    const basicAuth = takeBasicAuthFromUrl(currentUrl);
    if (basicAuth && !hasHeader(currentHeaders, 'authorization')) {
      currentHeaders['Authorization'] = basicAuth;
    }

    const { dispatcher } = resolveDispatcher(currentUrl);
    if (await isRefusedUrl(currentUrl.toString(), options.signal)) {
      throw new PrivateAddressError(currentUrl.hostname);
    }

    const response = await undiciFetch(currentUrl, {
      method,
      headers: currentHeaders,
      redirect: 'manual',
      signal: options.signal,
      ...(dispatcher ? { dispatcher } : {}),
    });

    const hop = getRedirectHop(
      response.status,
      response.headers.get('location'),
      currentUrl.toString(),
      method
    );
    if (!hop) {
      return response as unknown as globalThis.Response;
    }

    await response.body?.cancel().catch(() => {});

    if (redirects >= MAX_REDIRECTS) {
      throw new Error(`Exceeded ${MAX_REDIRECTS} redirects`);
    }

    const nextUrl = rewriteRequestUrl(new URL(hop.location));
    if (nextUrl.origin !== currentUrl.origin) {
      deleteHeadersCaseInsensitive(currentHeaders, CROSS_ORIGIN_STRIP_HEADERS);
    }
    method = hop.method;
    currentUrl = nextUrl;
  }
}
