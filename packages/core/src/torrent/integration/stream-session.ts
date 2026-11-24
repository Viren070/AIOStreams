import { Readable } from 'node:stream';
import { TorrentLibraryRepository } from '../../db/index.js';
import { DebridError } from '../../debrid/base.js';
import type { ByteRangeRequest, OpenedByteStream } from '../../shares/types.js';
import { torrentEngine } from '../engine/host.js';
import type { TorrentEngine } from '../engine/client.js';
import { decodeTorrentStreamToken, type TorrentStreamToken } from './tokens.js';

/** A torrent's bytes never change, so nothing about the file dates it. */
const LAST_MODIFIED = new Date(0);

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

function rangeHeader(range?: ByteRangeRequest): string | undefined {
  if (!range) return undefined;
  if (range.suffixLength !== undefined) return `bytes=-${range.suffixLength}`;
  const end = range.endExclusive !== undefined ? range.endExclusive - 1 : '';
  return `bytes=${range.start ?? 0}-${end}`;
}

/** The program forgets torrents when it starts again, and the library remembers them. */
async function addBack(
  engine: TorrentEngine,
  token: TorrentStreamToken
): Promise<void> {
  const entry = await TorrentLibraryRepository.get(token.hash);
  if (entry?.torrentFile) {
    await engine.addFile(Buffer.from(entry.torrentFile, 'base64'), 0);
  } else {
    const sources = token.sources ?? entry?.sources;
    await engine.add({ source: token.hash, sources }, 0);
  }
}

/** One range of a torrent's file, from the engine's shared stream of it. */
export async function openTorrentStream(opts: {
  token: string;
  range?: ByteRangeRequest;
  head: boolean;
  signal: AbortSignal;
}): Promise<OpenedByteStream> {
  const token = decodeTorrentStreamToken(opts.token);
  if (!token) throw failure('invalid torrent stream token', 404, 'NOT_FOUND');
  const engine = await torrentEngine();
  if (!engine) {
    throw failure(
      'the torrent engine is not running',
      503,
      'SERVICE_UNAVAILABLE'
    );
  }
  const range = rangeHeader(opts.range);
  const open = () =>
    engine.file(token.hash, token.fileIndex, range, opts.head, opts.signal);
  let res = await open();
  if (res.statusCode === 404) {
    await res.body.dump();
    await addBack(engine, token);
    res = await open();
  }
  const opened = {
    filename: token.filename,
    etag: `"${token.hash}-${token.fileIndex}"`,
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
    const data = (await res.body.json().catch(() => ({}))) as {
      error?: string;
    };
    throw res.statusCode === 504
      ? failure("no peers sent the torrent's details in time", 504, 'TIMEOUT')
      : failure(
          data.error ?? `torrent engine answered ${res.statusCode}`,
          502,
          'BAD_GATEWAY'
        );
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
