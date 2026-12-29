import { z } from 'zod';
import { config as appConfig } from '../config/index.js';
import { createLogger } from '../logging/logger.js';
import { Cache } from '../utils/cache.js';
import { makeRequest } from '../utils/http/index.js';
import { RegexAccess } from '../utils/regex-access.js';
import { SelAccess } from '../utils/sel-access.js';
import { communityUrl } from './client.js';
import { communityMirrorCount, setCommunityMirrors } from './mirrors.js';

const logger = createLogger('community');

const ManifestSchema = z.object({
  patterns: z.array(z.string()),
  regexUrls: z.array(z.string()),
  selUrls: z.array(z.string()),
  /** Raw file URLs to the community copy reviewed from them. */
  mirrors: z.record(z.string(), z.string()),
});
type Manifest = z.infer<typeof ManifestSchema>;

const EMPTY: Manifest = {
  patterns: [],
  regexUrls: [],
  selUrls: [],
  mirrors: {},
};

// Kept across restarts, so a boot with the site down still trusts what it vouched for.
const store = () =>
  Cache.getInstance<string, { manifest: Manifest; etag?: string }>(
    'community:trust',
    1,
    appConfig.bootstrap.redisUri ? undefined : 'sql'
  );
const KEY = 'manifest';
const TTL = 30 * 24 * 60 * 60;

let loaded = false;

function apply(manifest: Manifest): void {
  RegexAccess.setSourcePatterns('vouched', manifest.patterns);
  RegexAccess.setSourceUrls('vouched', manifest.regexUrls);
  SelAccess.setSourceUrls('vouched', manifest.selUrls);
  setCommunityMirrors(manifest.mirrors);
}

export async function refreshCommunityTrust(): Promise<string> {
  const base = communityUrl();
  if (!base || !appConfig.community.trust) {
    apply(EMPTY);
    return 'off';
  }
  const cache = store();
  const stored = await cache.get(KEY);
  if (!loaded && stored) apply(stored.manifest);
  loaded = true;
  const response = await makeRequest(`${base}/v1/trust`, {
    method: 'GET',
    headers: stored?.etag ? { 'If-None-Match': stored.etag } : {},
    timeout: 10_000,
  });
  if (response.status === 304 && stored) return 'unchanged';
  if (!response.ok)
    throw new Error(`the community site answered ${response.status}`);
  const manifest = ManifestSchema.parse(await response.json());
  apply(manifest);
  await cache.set(
    KEY,
    { manifest, etag: response.headers.get('etag') ?? undefined },
    TTL,
    true
  );
  logger.info(
    {
      patterns: manifest.patterns.length,
      regexUrls: manifest.regexUrls.length,
      selUrls: manifest.selUrls.length,
      mirrors: communityMirrorCount(),
    },
    'loaded the community trust list'
  );
  return `${manifest.patterns.length} patterns, ${manifest.regexUrls.length + manifest.selUrls.length} lists`;
}
