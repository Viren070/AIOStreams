import { t } from '@lingui/core/macro';
import { currentHost } from '@/lib/hosts';
import { settings } from '@/lib/settings';
import type { TorrentRef } from '@/lib/streams';
import { youTubeId } from './trailers';

/** Something to play on its own, outside any title, as pasted into search. */
export type PlayLink =
  | { kind: 'url'; url: string; name: string }
  | { kind: 'youtube'; id: string; name: string }
  | { kind: 'torrent'; torrent: TorrentRef; name: string }
  | { kind: 'nzb'; url: string; name: string }
  | { kind: 'file'; path: string; name: string };

const HEX_HASH = /^[0-9a-f]{40}$/i;
const BASE32_HASH = /^[a-z2-7]{32}$/i;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function hexHash(hash: string): string | null {
  if (HEX_HASH.test(hash)) return hash.toLowerCase();
  if (!BASE32_HASH.test(hash)) return null;
  const bits = [...hash.toUpperCase()]
    .map((c) => BASE32.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  return bits
    .match(/.{4}/g)!
    .map((nibble) => parseInt(nibble, 2).toString(16))
    .join('');
}

function magnetLink(text: string): PlayLink | null {
  const params = new URLSearchParams(text.slice(text.indexOf('?') + 1));
  const hash = params
    .getAll('xt')
    .map((xt) => /^urn:btih:(\w+)$/i.exec(xt)?.[1])
    .find(Boolean);
  const infoHash = hash ? hexHash(hash) : null;
  if (!infoHash) return null;
  const sources = [
    ...params.getAll('tr').map((url) => `tracker:${url}`),
    ...params.getAll('x.pe').map((peer) => `peer:${peer}`),
  ];
  return {
    kind: 'torrent',
    torrent: { infoHash, sources },
    name: params.get('dn') || t`Torrent`,
  };
}

/** The file the address names, else its site. */
function nameOf(url: URL): string {
  const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
  let file = last;
  try {
    file = decodeURIComponent(last);
  } catch {
    // Kept as written.
  }
  return file.includes('.') ? file : url.hostname;
}

/** A file's absolute path, quoted as a file manager copies it, or its `file:` address. */
function filePath(text: string): string | null {
  let path = text.replace(/^"(.+)"$/, '$1');
  if (/^file:/i.test(path)) {
    try {
      const url = new URL(path);
      if (url.host) return null;
      path = decodeURIComponent(url.pathname).replace(/^\/(?=[a-z]:\/)/i, '');
    } catch {
      return null;
    }
  }
  return /^([a-z]:[\\/]|\/)/i.test(path) && /\.\w+$/.test(path) ? path : null;
}

/** Indexers serve NZBs from a `.nzb` path, `/getnzb`, or a newznab `t=get` call. */
const isNzb = (url: URL) =>
  /\.nzb$|\/getnzb\b/i.test(url.pathname) ||
  url.searchParams.get('t') === 'get';

/** A stream address, magnet, info hash, NZB address or file path; null for anything else. */
export function parseLink(text: string): PlayLink | null {
  const value = text.trim();
  if (HEX_HASH.test(value))
    return {
      kind: 'torrent',
      torrent: { infoHash: value.toLowerCase(), sources: [] },
      name: t`Torrent`,
    };
  if (/^magnet:\?/i.test(value)) return magnetLink(value);
  const path = filePath(value);
  if (path)
    return { kind: 'file', path, name: path.split(/[\\/]/).pop() || path };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!['http:', 'https:', 'content:'].includes(url.protocol)) return null;
  const id = youTubeId(value);
  if (id) return { kind: 'youtube', id, name: t`YouTube video` };
  const name = nameOf(url);
  return isNzb(url)
    ? { kind: 'nzb', url: value, name }
    : { kind: 'url', url: value, name };
}

export interface LinkProblem {
  reason: string;
  /** A setting on this device would let it play. */
  inSettings?: boolean;
}

/** Why this device can't play the link, from what its player and engines play; null when it can. */
export function linkProblem(link: PlayLink | null): LinkProblem | null {
  const host = currentHost();
  switch (link?.kind) {
    case 'url':
      return null;
    case 'youtube':
      return host.resolveYouTube
        ? null
        : { reason: t`This device can't play YouTube links.` };
    case 'torrent':
      if (!host.streams?.torrent)
        return { reason: t`This device can't play torrents.` };
      return settings.p2p.enabled.read()
        ? null
        : {
            reason: t`Turn on Play torrent versions in settings to play torrents.`,
            inSettings: true,
          };
    case 'nzb':
      return { reason: t`NZB links can't play in the app yet.` };
    case 'file':
      return host.playsFiles
        ? null
        : { reason: t`This device can't play files by their path.` };
    default:
      return { reason: t`This isn't a link the app can play.` };
  }
}
