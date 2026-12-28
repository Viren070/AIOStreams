import { lookup } from 'node:dns/promises';
import path from 'node:path';
import type { Socket } from 'node:net';
import { Readable } from 'node:stream';
import {
  engineProgram,
  fileReadHeaders,
  handOff,
  type EngineProgram,
} from '../../engine/index.js';
import { decodeEngineStream } from '../../engine/urls.js';
import { contentDisposition } from '../../utils/disposition.js';
import type { ByteRangeRequest, OpenedByteStream } from '../../shares/types.js';
import { createLogger } from '../../utils/index.js';
import { DebridError } from '../base.js';
import { torrentEngine } from '../../torrent/engine/host.js';
import { TorrentEngine } from '../../torrent/engine/client.js';
import type { TorrentFile } from '../../qbittorrent/api.js';
import {
  failure,
  parseQbittorrentCredential,
  QbittorrentClient,
} from './client.js';
import { allowedRoots, filePaths } from './paths.js';

/** Encrypted into a stream URL, so a client can neither read nor change it. */
export interface QbittorrentStreamToken {
  credential: string;
  hash: string;
  /** Its place in qBittorrent's file list. */
  fileIndex: number;
  filename: string;
  private?: boolean;
  /** Tracker URLs. */
  sources?: string[];
}

const logger = createLogger('debrid:qbittorrent');
const METADATA_WAIT = 20_000;
const LAST_MODIFIED = new Date(0);
/** Under the program's idle sweep of its file readers. */
const PLAN_FOR = 30_000;

interface Plan {
  program: EngineProgram;
  path: string;
}

const plans = new Map<string, { plan: Promise<Plan>; until: number }>();

/** A player's range requests share one plan rather than asking qBittorrent each time. */
function planFor(decoded: QbittorrentStreamToken): Promise<Plan> {
  const key = `${decoded.credential}|${decoded.hash}|${decoded.fileIndex}`;
  const now = Date.now();
  const known = plans.get(key);
  if (known && known.until > now) {
    known.until = now + PLAN_FOR;
    return known.plan;
  }
  if (plans.size >= 1_000) {
    for (const [k, v] of plans) if (v.until <= now) plans.delete(k);
  }
  const planned = plan(decoded);
  plans.set(key, { plan: planned, until: now + PLAN_FOR });
  planned.catch(() => plans.delete(key));
  return planned;
}

function decode(token: string): QbittorrentStreamToken {
  const stream = decodeEngineStream(token);
  if (stream?.kind !== 'qbittorrent') {
    throw failure(404, 'NOT_FOUND', 'invalid qBittorrent stream token');
  }
  return stream.token;
}

function slashed(name: string): string {
  return name.replace(/\\/g, '/');
}

/**
 * Where the engine serves the file from: qBittorrent's files on disk, checked
 * piece by piece; or, for a public torrent still downloading where the torrent
 * engine runs, its own stream of the swarm, with qBittorrent among the peers.
 */
async function plan(token: QbittorrentStreamToken): Promise<Plan> {
  const credential = parseQbittorrentCredential(token.credential);
  const client = new QbittorrentClient(credential);
  const [torrent] = await client.info({ hashes: [token.hash] });
  if (!torrent) {
    throw failure(404, 'NOT_FOUND', 'the torrent is no longer in qBittorrent');
  }
  const files = await client.files(token.hash);
  const file = files.find((f) => f.index === token.fileIndex);
  if (!file) throw failure(404, 'NOT_FOUND', 'no such file in the torrent');
  const isPrivate = torrent.private ?? token.private ?? false;
  const engine =
    file.progress < 1 && !isPrivate ? await torrentEngine() : undefined;
  if (engine) {
    try {
      return await fromSwarm(engine, client, token, file);
    } catch (err) {
      if (!(err instanceof DebridError) || err.code !== 'TIMEOUT') throw err;
      logger.info(
        { hash: token.hash },
        "the swarm sent no details in time; reading qBittorrent's files"
      );
    }
  }

  const program = await engineProgram();
  if (!program) {
    throw failure(
      503,
      'SERVICE_UNAVAILABLE',
      "the engine program isn't running"
    );
  }
  const roots = await allowedRoots();
  const { piece_size } = await client.properties(token.hash);
  const complete = file.progress >= 1;
  const hashes = complete
    ? []
    : await client.pieceHashes(token.hash).catch(() => []);
  // qBittorrent leaves padding files out, so a file starts at its first piece
  // where the files before it fall short.
  const listed: { paths: string[]; length: number; pad?: boolean }[] = [];
  let at = 0;
  let served = -1;
  for (const f of [...files].sort((a, b) => a.index - b.index)) {
    const start =
      f.piece_range && f.size > 0
        ? Math.max(at, f.piece_range[0] * piece_size)
        : at;
    if (start > at) listed.push({ paths: [], length: start - at, pad: true });
    if (f.index === file.index) served = listed.length;
    listed.push({
      paths: await filePaths(torrent, f, credential.pathMappings, roots),
      length: f.size,
    });
    at = start + f.size;
  }
  if (listed[served].paths.length === 0) {
    throw failure(
      403,
      'FORBIDDEN',
      "the file isn't in a folder this instance may read"
    );
  }
  const { id } = await program.json<{ id: string }>('POST', '/files', {
    body: JSON.stringify({
      files: listed,
      file: served,
      pieceLength: piece_size,
      hashes,
      complete,
    }),
    type: 'application/json',
  });
  return { program, path: `/files/${id}` };
}

async function fromSwarm(
  engine: TorrentEngine,
  client: QbittorrentClient,
  token: QbittorrentStreamToken,
  file: TorrentFile
): Promise<Plan> {
  const prefs = await client.preferences().catch(() => undefined);
  const port = prefs?.listen_port;
  // The engine takes addresses, not names.
  const host = new URL(client.base).hostname.replace(/^\[|\]$/g, '');
  const addresses = port
    ? await lookup(host, { all: true }).catch(() => [])
    : [];
  const peer = addresses.map(({ address, family }) =>
    family === 6 ? `peer:[${address}]:${port}` : `peer:${address}:${port}`
  );
  // With qBittorrent's copy of the details, the add below merges in the sources at once.
  const metainfo = await client.metainfo(token.hash).catch(() => undefined);
  if (metainfo) await engine.addFile(metainfo, 0).catch(() => undefined);
  const added = await engine.add(
    { source: token.hash, sources: [...(token.sources ?? []), ...peer] },
    METADATA_WAIT
  );
  if (!added.files) {
    throw failure(
      504,
      'TIMEOUT',
      "no peers sent the torrent's details in time"
    );
  }
  const wanted = slashed(file.name);
  const match =
    added.files.find((f) => slashed(f.path) === wanted) ??
    added.files.find(
      (f) =>
        f.length === file.size &&
        path.posix.basename(slashed(f.path)) === path.posix.basename(wanted)
    );
  if (!match) {
    throw failure(404, 'NOT_FOUND', "the engine's file list doesn't have it");
  }
  return {
    program: engine.program,
    path: TorrentEngine.filePath(token.hash, match.index),
  };
}

/**
 * Gives the engine the player's socket, so the bytes skip Node. False when the
 * socket can't go, for the caller to serve it with {@link openQbittorrentStream}.
 */
export async function handOffQbittorrentStream(
  token: string,
  player: {
    socket: Socket;
    method: string;
    headers: [string, string][];
    disposition: 'inline' | 'attachment';
  }
): Promise<boolean> {
  const decoded = decode(token);
  const { program, path: served } = await planFor(decoded);
  const id = handOff(player.socket, player, {
    program,
    path: served,
    extra: [
      ['ETag', `"${decoded.hash}-${decoded.fileIndex}"`],
      ['Last-Modified', LAST_MODIFIED.toUTCString()],
      [
        'Content-Disposition',
        contentDisposition(player.disposition, decoded.filename),
      ],
    ],
    closed: () => {},
  });
  return id !== undefined;
}

/** One range of the file, through Node. */
export async function openQbittorrentStream(opts: {
  token: string;
  range?: ByteRangeRequest;
  head: boolean;
  signal: AbortSignal;
}): Promise<OpenedByteStream> {
  const decoded = decode(opts.token);
  const { program, path: served } = await planFor(decoded);
  const range = opts.range
    ? opts.range.suffixLength !== undefined
      ? `bytes=-${opts.range.suffixLength}`
      : `bytes=${opts.range.start ?? 0}-${
          opts.range.endExclusive !== undefined
            ? opts.range.endExclusive - 1
            : ''
        }`
    : undefined;
  const res = await program.request(opts.head ? 'HEAD' : 'GET', served, {
    headers: fileReadHeaders({ range }),
    signal: opts.signal,
  });
  const opened = {
    filename: decoded.filename,
    etag: `"${decoded.hash}-${decoded.fileIndex}"`,
    lastModified: LAST_MODIFIED,
  };
  if (res.statusCode === 416) {
    await res.body.dump();
    const size = Number(
      /\/(\d+)$/.exec(String(res.headers['content-range']))?.[1] ?? 0
    );
    return {
      ...opened,
      stream: Readable.from([]),
      size,
      start: size,
      end: size,
    };
  }
  if (res.statusCode >= 400) {
    await res.body.dump();
    throw failure(502, 'BAD_GATEWAY', `the engine answered ${res.statusCode}`);
  }
  const length = Number(res.headers['content-length'] ?? 0);
  const part = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
    String(res.headers['content-range'])
  );
  const [start, end, size] = part
    ? [Number(part[1]), Number(part[2]) + 1, Number(part[3])]
    : [0, length, length];
  return { ...opened, stream: res.body, size, start, end };
}

export async function openQbittorrentFile(
  decoded: QbittorrentStreamToken
): Promise<{
  size: number;
  open(start: number, end: number, signal: AbortSignal): Promise<Readable>;
}> {
  const { program, path: served } = await planFor(decoded);
  const head = await program.request('HEAD', served, {
    headers: fileReadHeaders({ background: true }),
  });
  await head.body.dump();
  if (head.statusCode >= 400) {
    throw failure(502, 'BAD_GATEWAY', `the engine answered ${head.statusCode}`);
  }
  return {
    size: Number(head.headers['content-length'] ?? 0),
    open: async (start, end, signal) => {
      const res = await program.request('GET', served, {
        headers: fileReadHeaders({
          range: `bytes=${start}-${end - 1}`,
          background: true,
        }),
        signal,
      });
      if (res.statusCode >= 400) {
        await res.body.dump();
        throw failure(
          502,
          'BAD_GATEWAY',
          `the engine answered ${res.statusCode}`
        );
      }
      return res.body;
    },
  };
}
