import { encryptString } from '../../utils/index.js';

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

export function encodeQbittorrentStreamToken(
  token: QbittorrentStreamToken
): string {
  const enc = encryptString(JSON.stringify({ kind: 'qbittorrent', ...token }));
  if (!enc.success) {
    throw new Error('failed to encrypt qBittorrent stream token');
  }
  return enc.data;
}
