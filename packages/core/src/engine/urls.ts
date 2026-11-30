import { decryptString } from '../utils/index.js';
import type { TorrentStreamToken } from '../torrent/integration/tokens.js';
import type { UsenetStreamToken } from '../usenet/integration/tokens.js';
import type { QbittorrentStreamToken } from '../debrid/qbittorrent/tokens.js';

export type EngineStream =
  | { kind: 'usenet'; token: UsenetStreamToken }
  | { kind: 'torrent'; token: TorrentStreamToken }
  | { kind: 'qbittorrent'; token: QbittorrentStreamToken };

/** Where a stream token's file is served; `filename` names it for players. */
export function engineStreamPath(token: string, filename?: string): string {
  const name = filename ? `/${encodeURIComponent(filename)}` : '';
  return `/api/v1/engine/stream/${token}${name}`;
}

/** Usenet tokens minted before tokens carried their kind have none. */
export function decodeEngineStream(token: string): EngineStream | undefined {
  const dec = decryptString(token);
  if (!dec.success || dec.data == null) return undefined;
  try {
    const { kind, ...rest } = JSON.parse(dec.data);
    if (kind === 'torrent') return { kind, token: rest as TorrentStreamToken };
    if (kind === 'qbittorrent') {
      return { kind, token: rest as QbittorrentStreamToken };
    }
    return { kind: 'usenet', token: rest as UsenetStreamToken };
  } catch {
    return undefined;
  }
}

/** Also reads the `/api/v1/usenet/stream` links handed out before streams moved. */
export function decodeEngineStreamUrl(url: string): EngineStream | undefined {
  const [, route, token] =
    /\/api\/v1\/(engine|usenet)\/stream\/([^/?#]+)/.exec(url) ?? [];
  if (!token) return undefined;
  const stream = decodeEngineStream(token);
  return route === 'usenet' && stream?.kind !== 'usenet' ? undefined : stream;
}
