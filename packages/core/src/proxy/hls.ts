import zlib from 'node:zlib';

/** Largest playlist buffered for rewriting; larger ones pass through. */
export const MAX_PLAYLIST_BYTES = 4 * 1024 * 1024;

/** Longest rewritten playlist: a short URI can grow into a URL of a few KB. */
const MAX_REWRITTEN_LENGTH = 16 * 1024 * 1024;

const PLAYLIST_PATH = /\.m3u8?$/i;

/**
 * Whether a response may be an HLS playlist: an mpegurl content type, or a
 * `.m3u8`/`.m3u` path served with a generic one.
 */
export function isPlaylistCandidate(
  url: string,
  contentType?: string
): boolean {
  if (contentType && /mpegurl/i.test(contentType)) return true;
  if (!PLAYLIST_PATH.test(URL.parse(url)?.pathname ?? '')) return false;
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
  return (
    type === '' ||
    type.startsWith('text/') ||
    type === 'application/octet-stream' ||
    type === 'binary/octet-stream'
  );
}

/**
 * Undo `Content-Encoding` on a buffered playlist. Returns `null` for an
 * unknown encoding or a body that inflates past {@link MAX_PLAYLIST_BYTES}.
 */
export function decodePlaylistBody(
  body: Buffer,
  contentEncoding: string | undefined
): Buffer | null {
  const encodings = (contentEncoding ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e && e !== 'identity');
  const opts = { maxOutputLength: MAX_PLAYLIST_BYTES };
  try {
    // Encodings are listed in the order they were applied.
    for (const encoding of encodings.reverse()) {
      switch (encoding) {
        case 'gzip':
        case 'x-gzip':
          body = zlib.gunzipSync(body, opts);
          break;
        case 'deflate':
          body = zlib.inflateSync(body, opts);
          break;
        case 'br':
          body = zlib.brotliDecompressSync(body, opts);
          break;
        case 'zstd':
          body = zlib.zstdDecompressSync(body, opts);
          break;
        default:
          return null;
      }
    }
  } catch {
    return null;
  }
  return body;
}

/**
 * Whether a decoded body is an HLS playlist {@link rewritePlaylist} can handle.
 * Plain M3U channel lists (no `#EXT-X-` tags) and playlists using
 * EXT-X-DEFINE variables are left alone.
 */
export function isRewritablePlaylist(text: string): boolean {
  return (
    /^\s*#EXTM3U/.test(text) &&
    /^#EXT-X-/m.test(text) &&
    !text.includes('#EXT-X-DEFINE')
  );
}

const URI_ATTRIBUTE = /(?<=[:,]\s*URI=")[^"]*(?=")/;

/**
 * Rewrite every HTTP(S) URI in an HLS playlist through `wrap`: URI lines and
 * the `URI="…"` attribute of any tag. Relative URIs resolve against `baseUrl`;
 * non-HTTP URIs (`skd://`, `data:`, …) are left alone. Returns `null` once the
 * result passes {@link MAX_REWRITTEN_LENGTH}.
 */
export function rewritePlaylist(
  text: string,
  baseUrl: string,
  wrap: (absoluteUrl: string) => string
): string | null {
  const rewrite = (uri: string): string => {
    const resolved = uri.trim() ? URL.parse(uri, baseUrl) : null;
    return resolved && /^https?:$/.test(resolved.protocol)
      ? wrap(resolved.href)
      : uri;
  };

  const rewriteLine = (line: string): string => {
    const content = line.trimStart();
    if (!content) return line;
    if (!content.startsWith('#')) return rewrite(line);
    return content.startsWith('#EXT')
      ? line.replace(URI_ATTRIBUTE, rewrite)
      : line;
  };

  let result = '';
  for (const line of text.split(/(\r?\n)/)) {
    result += rewriteLine(line);
    if (result.length > MAX_REWRITTEN_LENGTH) return null;
  }
  return result;
}
