/**
 * Native NNTP players fetch NZBs from this instance instead of the indexer. A
 * grab is checked the way an engine play is: known-dead releases are refused,
 * a new one is inspected and added to the library before the player gets it.
 * Enabled with the `usenet.serveClientNzbs` setting.
 */
import { config as appConfig } from '../../config/index.js';
import {
  ReleaseBlocklistRepository,
  UsenetLibraryRepository,
} from '../../db/index.js';
import { DebridError } from '../../debrid/base.js';
import { hashNzbUrl } from '../../debrid/utils.js';
import { decryptString, encryptString } from '../../utils/index.js';
import { usenetEngineConfig } from '../engine/index.js';
import { shouldSkipDegraded } from './damage-policy.js';
import {
  exportUsenetLibraryNzb,
  fetchNzb,
  identifyNzb,
  resolveFileList,
  toDebridFiles,
} from './library.js';
import { indexerLabelFor } from './grab-metrics.js';

interface ClientNzbToken {
  url: string;
  name?: string;
  releaseKey?: string;
  indexer?: string;
}

/** Whether native players are sent through this instance for their NZBs. */
export function servesClientNzbs(): boolean {
  const { enabled, serveClientNzbs } = appConfig.usenet;
  return enabled && serveClientNzbs;
}

/** The URL a player gets instead of `url`; `url` unchanged when disabled. */
export function clientNzbUrl(
  url: string,
  details: Omit<ClientNzbToken, 'url'> = {}
): string {
  const base = appConfig.bootstrap.baseUrl;
  if (!servesClientNzbs() || !base) return url;
  const token = encryptString(JSON.stringify({ url, ...details }));
  if (!token.success || !token.data) return url;
  return `${base}/api/v1/engine/nzb/${token.data}/release.nzb`;
}

export function decodeClientNzbToken(
  token: string
): ClientNzbToken | undefined {
  const dec = decryptString(token);
  if (!dec.success || !dec.data) return undefined;
  try {
    const parsed = JSON.parse(dec.data);
    return typeof parsed?.url === 'string' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function refuse(message: string): never {
  throw new DebridError(message, {
    statusCode: 404,
    statusText: 'Not Found',
    code: 'NOT_FOUND',
    headers: {},
    body: null,
    type: 'api_error',
  });
}

/** Parallel requests for one NZB share a single grab and check. */
const inFlight = new Map<string, Promise<Buffer>>();

async function load(token: ClientNzbToken): Promise<Buffer> {
  const { url, name, releaseKey, indexer } = token;
  const urlHash = hashNzbUrl(url);
  // Without a provider nothing can be checked or added: just pass it on.
  if (usenetEngineConfig().providers.length === 0) return fetchNzb(url);

  const resolved = await UsenetLibraryRepository.getResolved(urlHash).catch(
    () => undefined
  );
  const existing = resolved?.entry;
  const policy = appConfig.usenet.damagePolicy;
  if (existing?.status === 'failed') refuse('nzb previously failed');
  if (shouldSkipDegraded(existing?.status, policy)) {
    refuse('release is degraded and damage policy is strict');
  }
  if (
    releaseKey &&
    (await ReleaseBlocklistRepository.isLocallyBlocked(releaseKey).catch(
      () => false
    ))
  ) {
    refuse('release is blocklisted by this instance');
  }

  const kept = existing
    ? await exportUsenetLibraryNzb(urlHash).catch(() => undefined)
    : undefined;
  const xml = kept?.xml ?? (await fetchNzb(url));

  const { nzbHash, status } = await resolveFileList(
    {
      type: 'usenet',
      hash: urlHash,
      nzb: url,
      filename: name,
      releaseKey,
      indexer,
    },
    resolved?.contentHash ?? urlHash,
    undefined,
    existing?.files.length ? toDebridFiles(existing.files) : undefined,
    undefined,
    xml
  );
  if (shouldSkipDegraded(status, policy)) {
    refuse('release is degraded and damage policy is strict');
  }
  UsenetLibraryRepository.touch(nzbHash).catch(() => {});
  // Keep the file so the next play does not ask the indexer again.
  if (!kept) {
    await identifyNzb(xml, indexerLabelFor(indexer, url), true).catch(() => {});
  }
  return xml;
}

export function loadClientNzb(token: ClientNzbToken): Promise<Buffer> {
  let pending = inFlight.get(token.url);
  if (!pending) {
    pending = load(token).finally(() => inFlight.delete(token.url));
    inFlight.set(token.url, pending);
  }
  return pending;
}
