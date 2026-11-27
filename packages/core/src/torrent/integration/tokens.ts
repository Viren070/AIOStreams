import { encryptString, decryptString } from '../../utils/index.js';

/** Encrypted into a stream URL, so a client can neither read nor change it. */
export interface TorrentStreamToken {
  hash: string;
  /** Its place in the torrent's file list. */
  fileIndex: number;
  filename: string;
  sources?: string[];
  /** The username the stream is attributed to. */
  owner?: string;
}

export function encodeTorrentStreamToken(token: TorrentStreamToken): string {
  const enc = encryptString(JSON.stringify(token));
  if (!enc.success) {
    throw new Error('failed to encrypt torrent stream token');
  }
  return enc.data;
}

export function decodeTorrentStreamUrl(
  url: string
): TorrentStreamToken | undefined {
  const token = /\/api\/v1\/torrent\/stream\/([^/?#]+)/.exec(url)?.[1];
  return token ? decodeTorrentStreamToken(token) : undefined;
}

export function decodeTorrentStreamToken(
  token: string
): TorrentStreamToken | undefined {
  const dec = decryptString(token);
  if (!dec.success || dec.data == null) return undefined;
  try {
    return JSON.parse(dec.data) as TorrentStreamToken;
  } catch {
    return undefined;
  }
}
