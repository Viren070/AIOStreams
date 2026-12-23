import type { PresetObject } from '../../db/schemas.js';
import { NEWZNAB_INDEXERS } from '../../presets/newznab.js';
import { BaseNabApi } from '../../builtins/base/nab/api.js';
import { createLogger } from '../../logging/logger.js';

const logger = createLogger('newznab-url');

// The host and release route both have to match before we use a saved key.
// IDs in API queries may be opaque; the website patterns capture only a
// single path component and never interpret query strings as part of the ID.
function parseUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url;
  } catch {
    // Leave unrelated and malformed URLs to the regular library importer.
  }
}

function isDogNzb(url: URL): boolean {
  return ['dognzb.cr', 'www.dognzb.cr', 'api.dognzb.cr'].includes(url.hostname);
}

function hasCredentials(url: URL): boolean {
  return (
    [...url.searchParams].some(
      ([name, value]) =>
        /^(apikey|api_key|r|token|api_token|passkey|authkey)$/i.test(name) &&
        !!value
    ) ||
    /&r=[^&]+/i.test(url.pathname) ||
    (isDogNzb(url) && /^\/fetch\/[^/]+\/[^/]+/.test(url.pathname))
  );
}

function knownOrigins(endpoint: URL): Set<string> {
  const origins = new Set([endpoint.origin]);
  const preset = NEWZNAB_INDEXERS.find(({ value }) => {
    const known = new URL(value);
    return known.origin === endpoint.origin && sameApiPath(known, endpoint);
  });
  if (preset?.apiKeyUrl) origins.add(new URL(preset.apiKeyUrl).origin);
  // Public presets commonly split the website and API onto www/api hosts.
  // Restrict these aliases to the known preset, never infer them for custom URLs.
  if (preset) {
    const host = endpoint.hostname.replace(/^(api|www)\./, '');
    origins.add(`https://${host}`);
    origins.add(`https://www.${host}`);
  }
  return origins;
}

const GETNZB_QUERY_PATH = /^\/(?:api\/v[12]\/)?getnzb\/?$/;
const DOG_FETCH_PATH = /^\/fetch\/([a-zA-Z0-9_-]+)(?:\/[^/]+)?\/?$/;
const WEBSITE_RELEASE_PATH =
  /^\/(?:details|release|(?:rss\/)?nzb|getnzb)\/([a-zA-Z0-9_-]+?)(?:\.nzb)?(?:&(?:i|r|del)=[^&]*)*\/?$/;

// NZB.life's signed-in website links include the release title as another
// path component. The title is optional for resolution; only the ID matters.
function nzbLifeWebsiteReleaseId(url: URL): string | undefined {
  if (!['nzb.life', 'www.nzb.life', 'api.nzb.life'].includes(url.hostname))
    return;
  return url.pathname.match(/^\/getnzb\/([a-zA-Z0-9_-]+)\/[^/]+\/?$/)?.[1];
}

/** Avoid opening configurations for normal URLs or links with credentials. */
export function mayResolveNewznabUrl(input: string): boolean {
  const url = parseUrl(input);
  return (
    !!url &&
    !hasCredentials(url) &&
    (/^(get|g|details|d)$/i.test(url.searchParams.get('t') ?? '') ||
      (url.hostname === 'nzbgeek.info' && url.pathname === '/geekseek.php') ||
      WEBSITE_RELEASE_PATH.test(url.pathname) ||
      !!nzbLifeWebsiteReleaseId(url) ||
      (GETNZB_QUERY_PATH.test(url.pathname) && url.searchParams.has('id')) ||
      (isDogNzb(url) && DOG_FETCH_PATH.test(url.pathname)))
  );
}

function sameApiPath(url: URL, endpoint: URL): boolean {
  return (
    url.pathname.replace(/\/$/, '') === endpoint.pathname.replace(/\/$/, '')
  );
}

function releaseId(url: URL, endpoint: URL): string | undefined {
  if (
    sameApiPath(url, endpoint) ||
    (url.hostname === 'api.nzbgeek.info' && url.pathname === '/cdn')
  ) {
    if (/^(get|g|details|d)$/i.test(url.searchParams.get('t') ?? '')) {
      return (
        url.searchParams.get('id') || url.searchParams.get('guid') || undefined
      );
    }
  }
  if (url.hostname === 'nzbgeek.info' && url.pathname === '/geekseek.php') {
    return url.searchParams.get('guid') || undefined;
  }
  if (GETNZB_QUERY_PATH.test(url.pathname)) {
    return url.searchParams.get('id') || undefined;
  }
  if (isDogNzb(url))
    return (
      url.pathname.match(DOG_FETCH_PATH)?.[1] ??
      url.pathname.match(WEBSITE_RELEASE_PATH)?.[1]
    );
  return (
    nzbLifeWebsiteReleaseId(url) ??
    url.pathname.match(WEBSITE_RELEASE_PATH)?.[1]
  );
}

interface Match {
  endpoint: URL;
  key: string;
  id: string;
  origins: Set<string>;
}

function matchPreset(url: URL, preset: PresetObject): Match | undefined {
  if (!preset.enabled || preset.type !== 'newznab') return;
  const { url: apiUrl, apiKey } = preset.options.api ?? {};
  if (typeof apiUrl !== 'string' || typeof apiKey !== 'string' || !apiKey)
    return;
  const endpoint = parseUrl(apiUrl);
  if (!endpoint) return;
  const origins = knownOrigins(endpoint);
  if (!origins.has(url.origin)) return;
  // Custom APIs may multiplex indexers via fixed query parameters. A pasted
  // URL must not override those values.
  if (
    [...endpoint.searchParams].some(
      ([name, value]) =>
        url.searchParams.has(name) && url.searchParams.get(name) !== value
    )
  )
    return;
  const id = releaseId(url, endpoint);
  if (!id || id.length > 256 || !/^[a-zA-Z0-9_-]+$/.test(id)) return;
  return { endpoint, key: apiKey, id, origins };
}

/** Resolve only the configured indexer's own recognised release URLs.
 * Returning undefined preserves the existing direct-import behavior.
 */
export async function resolveNewznabUrl(
  input: string,
  presets: PresetObject[]
): Promise<string | undefined> {
  const url = parseUrl(input);
  if (!url || !mayResolveNewznabUrl(input)) return;
  const matches = presets.flatMap((preset) => matchPreset(url, preset) ?? []);
  const distinct = new Map(
    matches.map((match) => [
      JSON.stringify([match.endpoint.href, match.key]),
      match,
    ])
  );
  if (distinct.size !== 1) return;
  const match = distinct.values().next().value!;

  // Keep the exact endpoint and query supplied for a direct API download,
  // including NZBGeek's /cdn. Never add keys to arbitrary website URLs.
  const directApiDownload =
    (sameApiPath(url, match.endpoint) ||
      (url.hostname === 'api.nzbgeek.info' && url.pathname === '/cdn')) &&
    /^(get|g)$/i.test(url.searchParams.get('t') ?? '');
  const finderDownload =
    url.hostname === 'nzbfinder.ws' && url.pathname === '/api/v1/getnzb';
  if (
    url.origin === match.endpoint.origin &&
    (directApiDownload || finderDownload)
  ) {
    for (const [name, value] of match.endpoint.searchParams) {
      url.searchParams.set(name, value);
    }
    if (!url.searchParams.get('id')) url.searchParams.set('id', match.id);
    url.searchParams.set('apikey', match.key);
    return url.href;
  }

  // DOGnzb's documented fetch route carries the key in a second path segment.
  if (
    isDogNzb(match.endpoint) &&
    isDogNzb(url) &&
    DOG_FETCH_PATH.test(url.pathname)
  ) {
    url.pathname = `/fetch/${match.id}/${encodeURIComponent(match.key)}`;
    return url.href;
  }

  const download = new URL(match.endpoint);
  download.searchParams.set('t', 'get');
  download.searchParams.set('id', match.id);
  download.searchParams.set('apikey', match.key);
  // NZBGeek supports t=get directly; other Newznab sites may need their
  // legacy getnzb URL containing both the account ID and API key. A details
  // request lets the indexer build that URL without guessing the account ID.
  if (match.endpoint.hostname === 'api.nzbgeek.info') return download.href;
  try {
    const api = new BaseNabApi(
      'newznab',
      logger,
      match.endpoint.href,
      match.key,
      ''
    );
    const details = await api.getDetails(match.id);
    for (const result of details.results) {
      for (const enclosure of result.enclosure) {
        const candidate = parseUrl(enclosure.url);
        if (
          candidate &&
          match.origins.has(candidate.origin) &&
          releaseId(candidate, match.endpoint) === match.id
        ) {
          return candidate.href;
        }
      }
    }
  } catch {
    // Some compliant indexers implement get but not details.
  }
  return download.href;
}
