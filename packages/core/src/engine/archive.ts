import type { Socket } from 'node:net';
import { Readable } from 'node:stream';
import type { Dispatcher } from 'undici';
import {
  TorrentLibraryRepository,
  UsenetLibraryRepository,
} from '../db/index.js';
import { DebridError } from '../debrid/base.js';
import type { ByteRangeRequest, OpenedByteStream } from '../shares/types.js';
import { torrentEngine } from '../torrent/engine/host.js';
import { addToEngine as addTorrent } from '../torrent/integration/library.js';
import { usenetEngine } from '../usenet/engine/index.js';
import { addToEngine as addRelease } from '../usenet/integration/stream-session.js';
import { contentDisposition } from '../utils/disposition.js';
import { decryptString, encryptString } from '../utils/index.js';
import type { EngineProgram } from './client.js';
import { handOff } from './handoff.js';
import { engineNotRunning } from './program.js';
import type { EngineLibraryKind } from './library.js';

/** Encrypted into an archive URL, so a client can neither read nor change it. */
interface ArchiveToken {
  kind: EngineLibraryKind;
  hash: string;
  /** The archive's and its folder's name. */
  name: string;
  /** What its files are dated, in epoch seconds. */
  time: number;
}

function failure(
  message: string,
  statusCode: number,
  code: DebridError['code']
): DebridError {
  return new DebridError(message, {
    statusCode,
    statusText: message,
    code,
    headers: {},
    body: null,
    type: 'api_error',
  });
}

/** A download URL for every file of a library item, as one `.tar`. */
export async function engineArchiveUrl(
  kind: EngineLibraryKind,
  hash: string
): Promise<{ url: string; filename: string } | undefined> {
  const entry =
    kind === 'usenet'
      ? await UsenetLibraryRepository.get(hash)
      : await TorrentLibraryRepository.get(hash);
  if (!entry) return undefined;
  const name = (entry.name ?? hash).replace(/[\\/]/g, '_');
  const token: ArchiveToken = {
    kind,
    hash,
    name,
    time: Math.floor(entry.addedAt / 1000),
  };
  const enc = encryptString(JSON.stringify(token));
  if (!enc.success) throw new Error('failed to encrypt an archive token');
  const filename = `${name}.tar`;
  return {
    url: `/api/v1/engine/archive/${enc.data}/${encodeURIComponent(filename)}?download=1`,
    filename,
  };
}

function decode(token: string): ArchiveToken {
  const dec = decryptString(token);
  if (dec.success && dec.data != null) {
    try {
      return JSON.parse(dec.data) as ArchiveToken;
    } catch {
      // Answered as not found below.
    }
  }
  throw failure('invalid archive token', 404, 'NOT_FOUND');
}

function archivePath(token: ArchiveToken): string {
  const root = token.kind === 'usenet' ? 'usenet/releases' : 'torrent/torrents';
  const query = `name=${encodeURIComponent(token.name)}&time=${token.time}`;
  return `/${root}/${token.hash}/archive?${query}`;
}

/** The engine's answer, after adding the item back when the engine forgot it. */
async function request(
  token: ArchiveToken,
  range: string | undefined,
  head: boolean,
  signal?: AbortSignal
): Promise<{ program: EngineProgram; res: Dispatcher.ResponseData }> {
  const usenet = token.kind === 'usenet' ? await usenetEngine() : undefined;
  const torrent = token.kind === 'torrent' ? await torrentEngine() : undefined;
  const program = (usenet ?? torrent)?.program;
  if (!program) {
    throw failure(engineNotRunning(token.kind), 503, 'SERVICE_UNAVAILABLE');
  }
  const ask = () =>
    program.request(head ? 'HEAD' : 'GET', archivePath(token), {
      headers: range ? { range } : undefined,
      signal,
    });
  let res = await ask();
  if (res.statusCode === 404) {
    await res.body.dump();
    if (usenet && !(await usenet.get(token.hash))) {
      const entry = await UsenetLibraryRepository.get(token.hash);
      if (!entry?.nzbUrl) {
        throw failure('this release has no NZB to add again', 404, 'NOT_FOUND');
      }
      await addRelease(usenet, {
        hash: token.hash,
        nzb: entry.nzbUrl,
        filename: entry.name ?? token.name,
      });
    } else if (torrent) {
      const entry = await TorrentLibraryRepository.get(token.hash);
      if (!entry) throw failure('no such torrent', 404, 'NOT_FOUND');
      await addTorrent(torrent, entry, 0);
    }
    res = await ask();
  }
  if (res.statusCode >= 400 && res.statusCode !== 416) {
    const data = (await res.body.json().catch(() => ({}))) as {
      error?: string;
    };
    const message = data.error ?? `the engine answered ${res.statusCode}`;
    throw res.statusCode === 504
      ? failure(message, 504, 'TIMEOUT')
      : failure(message, res.statusCode === 404 ? 404 : 502, 'BAD_GATEWAY');
  }
  return { program, res };
}

function headers(token: ArchiveToken): [string, string][] {
  return [
    ['ETag', `"a-${token.hash}-${token.time}"`],
    ['Last-Modified', new Date(token.time * 1000).toUTCString()],
  ];
}

/**
 * Gives the engine the client's socket to answer this request, so the bytes
 * skip Node. False when the socket can't go, for the caller to serve it with
 * {@link openEngineArchive}.
 */
export async function handOffEngineArchive(
  encoded: string,
  client: {
    socket: Socket;
    method: string;
    headers: [string, string][];
    disposition: 'inline' | 'attachment';
  }
): Promise<boolean> {
  const token = decode(encoded);
  // Asked first so an item the engine forgot is added back, and a failure
  // still gets this route's answer.
  const { program, res } = await request(token, undefined, true);
  await res.body.dump();
  const id = handOff(client.socket, client, {
    program,
    path: archivePath(token),
    extra: [
      ...headers(token),
      [
        'Content-Disposition',
        contentDisposition(client.disposition, `${token.name}.tar`),
      ],
    ],
    closed: () => {},
  });
  return id !== undefined;
}

function rangeHeader(range?: ByteRangeRequest): string | undefined {
  if (!range) return undefined;
  if (range.suffixLength !== undefined) return `bytes=-${range.suffixLength}`;
  const end = range.endExclusive !== undefined ? range.endExclusive - 1 : '';
  return `bytes=${range.start ?? 0}-${end}`;
}

export async function openEngineArchive(opts: {
  token: string;
  range?: ByteRangeRequest;
  head: boolean;
  signal: AbortSignal;
}): Promise<OpenedByteStream> {
  const token = decode(opts.token);
  const { res } = await request(
    token,
    rangeHeader(opts.range),
    opts.head,
    opts.signal
  );
  const [etag, lastModified] = headers(token).map(([, v]) => v);
  const opened = {
    filename: `${token.name}.tar`,
    etag,
    lastModified: new Date(lastModified),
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
  const length = Number(res.headers['content-length'] ?? 0);
  const part = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
    String(res.headers['content-range'])
  );
  const [start, end, size] = part
    ? [Number(part[1]), Number(part[2]) + 1, Number(part[3])]
    : [0, length, length];
  return { ...opened, stream: res.body, size, start, end };
}
