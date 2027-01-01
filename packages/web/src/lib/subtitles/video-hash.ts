import { currentHost, type RangeRead } from '@/lib/hosts';

export interface VideoFile {
  hash: string;
  size: number;
}

const CHUNK = 64 * 1024;
const WAIT_MS = 10_000;
const MASK = (1n << 64n) - 1n;

const pageRead: RangeRead = async (url, headers, start, length) => {
  const fetchFile = currentHost().fetchFile ?? ((u, init) => fetch(u, init));
  const response = await fetchFile(url, {
    headers: { ...headers, Range: `bytes=${start}-${start + length - 1}` },
  });
  const size = Number(response.headers.get('content-range')?.split('/')[1]);
  if (response.status !== 206 || !size) {
    void response.body?.cancel();
    return null;
  }
  return { bytes: new Uint8Array(await response.arrayBuffer()), size };
};

function sumOfWords(bytes: Uint8Array): bigint {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0n;
  for (let at = 0; at + 8 <= view.byteLength; at += 8)
    sum += view.getBigUint64(at, true);
  return sum;
}

async function read(
  url: string,
  headers: Record<string, string>
): Promise<VideoFile | null> {
  const readRange = currentHost().readRange ?? pageRead;
  const head = await readRange(url, headers, 0, CHUNK);
  if (!head || head.size < 2 * CHUNK || head.bytes.length !== CHUNK)
    return null;
  const tail = await readRange(url, headers, head.size - CHUNK, CHUNK);
  if (tail?.bytes.length !== CHUNK) return null;
  const sum =
    BigInt(head.size) + sumOfWords(head.bytes) + sumOfWords(tail.bytes);
  return {
    hash: (sum & MASK).toString(16).padStart(16, '0'),
    size: head.size,
  };
}

export function videoHash(
  url: string,
  headers: Record<string, string> = {}
): Promise<VideoFile | null> {
  return Promise.race([
    read(url, headers).catch(() => null),
    new Promise<null>((done) => setTimeout(() => done(null), WAIT_MS)),
  ]);
}
