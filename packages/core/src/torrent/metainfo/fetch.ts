import parseTorrent, { type Instance } from 'parse-torrent';
import pLimit from 'p-limit';
import { appConfig, makeRequest, makeUrlLogSafe } from '../../utils/index.js';
import {
  extractInfoHashFromMagnet,
  extractTrackersFromMagnet,
  validateInfoHash,
} from '../../parser/utils.js';
import type { DebridFile } from '../../debrid/base.js';

/** How to find a result's torrent: its hash, or the `.torrent` an indexer links to. */
export interface TorrentRef {
  hash?: string;
  downloadUrl?: string;
  guid?: string;
  indexer?: string;
}

export interface TorrentMeta {
  hash: string;
  /** Tracker URLs. */
  sources: string[];
  private?: boolean;
  files: DebridFile[];
}

export interface Fetched extends TorrentMeta {
  /** None when the link answered with a magnet. */
  file?: Buffer;
}

/** A link that won't give a torrent; `lasting` when asking again soon won't help. */
export class TorrentFetchError extends Error {
  constructor(
    message: string,
    readonly lasting: boolean
  ) {
    super(message);
    this.name = 'TorrentFetchError';
  }
}

const PER_HOST = 2;
const MAX_HOPS = 5;
const FETCH_TIMEOUT = 15_000;

let limit: ReturnType<typeof pLimit> | undefined;
const hosts = new Map<string, ReturnType<typeof pLimit>>();

export function refKey(ref: TorrentRef): string | undefined {
  return ref.guid && ref.indexer
    ? `${ref.indexer}:${ref.guid}`
    : ref.downloadUrl;
}

/** Fetches a `.torrent`, within the instance's and its host's limits. */
export function fetchTorrent(url: string): Promise<Fetched> {
  limit ??= pLimit(appConfig.builtins.torrent.fetchConcurrency);
  const host = new URL(url).host;
  let forHost = hosts.get(host);
  if (!forHost) {
    forHost = pLimit(PER_HOST);
    hosts.set(host, forHost);
  }
  return limit(() => forHost(() => download(url))).finally(() => {
    if (forHost.activeCount === 0 && forHost.pendingCount === 0) {
      hosts.delete(host);
    }
  });
}

async function download(url: string): Promise<Fetched> {
  let at = url;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const res = await makeRequest(at, {
      timeout: FETCH_TIMEOUT,
      context: 'torrent_grabs',
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      const location = res.headers.get('location');
      if (!location) {
        throw new TorrentFetchError('redirected nowhere', true);
      }
      if (location.startsWith('magnet:')) return fromMagnet(location);
      at = new URL(location, at).toString();
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new TorrentFetchError(
        `${makeUrlLogSafe(at)} answered ${res.status}`,
        true
      );
    }
    return parse(Buffer.from(await res.arrayBuffer()));
  }
  throw new TorrentFetchError('too many redirects', true);
}

function fromMagnet(magnet: string): Fetched {
  const hash = extractInfoHashFromMagnet(magnet);
  if (!hash) {
    throw new TorrentFetchError(
      'redirected to a magnet with no info hash',
      true
    );
  }
  return { hash, sources: extractTrackersFromMagnet(magnet), files: [] };
}

/** Reads a `.torrent`; throws when it isn't one. */
export async function parse(file: Buffer): Promise<Fetched> {
  let parsed: Instance;
  try {
    parsed = (await parseTorrent(new Uint8Array(file))) as Instance;
  } catch {
    throw new TorrentFetchError('not a .torrent', true);
  }
  const hash = validateInfoHash(parsed.infoHash);
  if (!hash) throw new TorrentFetchError('not a .torrent', true);
  return {
    hash,
    sources: [...new Set(parsed.announce ?? [])],
    private: !!parsed.info?.private,
    files: (parsed.files ?? []).map((f, id) => ({
      id,
      name: f.name,
      path: f.path,
      size: f.length,
    })),
    file,
  };
}
