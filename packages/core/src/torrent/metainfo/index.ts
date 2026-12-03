import { DebridError } from '../../debrid/base.js';
import type { Torrent } from '../../debrid/utils.js';
import { appConfig, createLogger, makeUrlLogSafe } from '../../utils/index.js';
import {
  fetchTorrent,
  refKey,
  TorrentFetchError,
  type Fetched,
  type TorrentMeta,
  type TorrentRef,
} from './fetch.js';
import {
  failedLately,
  knownMeta,
  rememberFailure,
  rememberMeta,
  storedFile,
  storeFile,
} from './store.js';

export {
  parse as readTorrentFile,
  refKey,
  type TorrentMeta,
  type TorrentRef,
} from './fetch.js';

const logger = createLogger('torrent');

/** When results without a hash have their `.torrent` fetched. */
export type TorrentLookup = 'search' | 'background' | 'play';

const running = new Map<string, Promise<TorrentMeta>>();

function metaOf({ file: _file, ...meta }: Fetched): TorrentMeta {
  return meta;
}

function withMeta(torrent: Torrent, meta: TorrentMeta): Torrent {
  return {
    ...torrent,
    hash: meta.hash,
    sources: [...new Set([...meta.sources, ...torrent.sources])],
    files: meta.files.length ? meta.files : torrent.files,
    private: meta.private ?? torrent.private,
  };
}

/** Fetches the result's `.torrent` once however many ask, and remembers what it held. */
export function lookUpTorrent(ref: TorrentRef): Promise<TorrentMeta> {
  const key = refKey(ref);
  const url = ref.downloadUrl;
  if (!key || !url) {
    return Promise.reject(new TorrentFetchError('no .torrent link', true));
  }
  let lookup = running.get(key);
  if (!lookup) {
    lookup = (async () => {
      if (await failedLately(key)) {
        throw new TorrentFetchError('its link failed lately', true);
      }
      try {
        const fetched = await fetchTorrent(url);
        await rememberMeta(key, metaOf(fetched));
        if (fetched.file) {
          storeFile(fetched.hash, fetched.file, !!fetched.private);
        }
        return metaOf(fetched);
      } catch (err) {
        const lasting = err instanceof TorrentFetchError && err.lasting;
        await rememberFailure(key, lasting).catch(() => {});
        logger.debug(
          { url: makeUrlLogSafe(url), err: (err as Error).message },
          '.torrent fetch failed'
        );
        throw err;
      }
    })().finally(() => running.delete(key));
    running.set(key, lookup);
  }
  return lookup;
}

/**
 * Gives results without a hash what earlier fetches learned, and fetches the
 * rest as `lookup` says, `search` waiting until `within` has passed. Results
 * whose link failed lately are dropped; private ones are fetched only when
 * played, and only those `worth` allows are fetched at all.
 */
export async function findHashes(
  torrents: Torrent[],
  opts: {
    lookup: TorrentLookup;
    within: number;
    worth: (torrent: Torrent) => boolean;
  }
): Promise<Torrent[]> {
  const until = Date.now() + opts.within;
  const keys = torrents.map((t) => (t.hash ? undefined : refKey(t)));
  const wanted = keys.filter((k): k is string => !!k);
  const metas = await knownMeta(wanted).catch(() => []);
  const known = new Map(wanted.map((k, i) => [k, metas[i]]));
  const found = await Promise.all(
    torrents.map(async (torrent, i): Promise<Torrent | undefined> => {
      if (torrent.hash) return torrent;
      const key = keys[i];
      if (!key) return undefined;
      const meta = known.get(key);
      if (meta) return withMeta(torrent, meta);
      if (await failedLately(key).catch(() => false)) return undefined;
      if (opts.lookup === 'play' || torrent.private || !opts.worth(torrent)) {
        return torrent;
      }
      const looking = lookUpTorrent(torrent);
      if (opts.lookup === 'background') {
        looking.catch(() => {});
        return torrent;
      }
      const looked = await Promise.race([
        looking.then(
          (m) => ({ meta: m }),
          () => ({ failed: true as const })
        ),
        new Promise<{ late: true }>((r) =>
          setTimeout(() => r({ late: true }), Math.max(0, until - Date.now()))
        ),
      ]);
      if ('meta' in looked) return withMeta(torrent, looked.meta);
      return 'failed' in looked ? undefined : torrent;
    })
  );
  return found.filter((t): t is Torrent => !!t);
}

function unfetchable(message: string): DebridError {
  return new DebridError(message, {
    statusCode: 502,
    statusText: message,
    code: 'BAD_GATEWAY',
    headers: {},
    body: null,
    type: 'api_error',
  });
}

export async function torrentForPlay(ref: TorrentRef): Promise<TorrentMeta> {
  const key = refKey(ref);
  const [meta] = key ? await knownMeta([key]) : [];
  if (meta) return meta;
  return lookUpTorrent(ref).catch((err) => {
    throw unfetchable(`its .torrent couldn't be fetched: ${err.message}`);
  });
}

/**
 * The `.torrent` to give a service for a torrent, or none to add it by magnet:
 * never when the service already holds the torrent, as it answers at play, so
 * a passkey never reaches it; always for a private one; otherwise when it was
 * fetched already, or the instance prefers files and the indexer said whether
 * it's private. A public torrent whose file can't be had goes by magnet.
 */
export async function fileToAdd(
  info: TorrentRef & { hash: string; private?: boolean },
  held: boolean
): Promise<Buffer | undefined> {
  if (held || !info.downloadUrl) return undefined;
  const kept = await storedFile(info.hash);
  if (kept) return kept;
  const wanted =
    info.private === true ||
    (appConfig.builtins.torrent.preferFiles && info.private !== undefined);
  if (!wanted) return undefined;
  const key = refKey(info);
  const [known] = key ? await knownMeta([key]).catch(() => []) : [];
  // Its link gave a magnet, which lists no files.
  if (known && known.files.length === 0) return undefined;
  try {
    await lookUpTorrent(info);
  } catch (err) {
    if (!info.private) return undefined;
    throw unfetchable(
      `its .torrent couldn't be fetched: ${(err as Error).message}`
    );
  }
  return storedFile(info.hash);
}
