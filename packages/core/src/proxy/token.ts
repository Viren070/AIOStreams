import { z } from 'zod';
import {
  decryptString,
  fromUrlSafeBase64,
  openString,
  sealString,
} from '../utils/index.js';

export const ProxyDataSchema = z.object({
  url: z.url(),
  filename: z.string().optional(),
  type: z.enum(['nzb', 'stream']).optional(),
  // These are optional, as we'll be forwarding client headers
  requestHeaders: z.record(z.string(), z.string()).optional(),
  responseHeaders: z.record(z.string(), z.string()).optional(),
  /** The release a proxied stream plays, so its play can be probed. */
  mediaInfo: z
    .object({
      keys: z.array(z.string().max(80)).min(1).max(4),
      file: z.string().max(1024).optional(),
    })
    .optional(),
});
export type ProxyData = z.infer<typeof ProxyDataSchema>;

/**
 * Token modes: `e.<auth>.<data>` (or legacy `<auth>.<data>`), each part
 * AES-encrypted with a random IV; `s.<sealed>`, auth and data sealed together
 * by {@link sealString} so the URL stays the same for the same stream.
 * The former unsigned base64 `u` mode is refused: anyone holding such a URL
 * could read the credentials in it and forge a token to any URL. Only
 * {@link unwrapNzbSource} still reads it.
 */
export function decodeProxyToken(
  token: string
): { rawAuth: string; rawData: string; encrypted: boolean } | null {
  const parts = token.split('.');
  if (parts[0] === 's') {
    const opened = parts.length === 2 ? openString(parts[1]) : null;
    if (!opened) return null;
    try {
      const { a, d } = JSON.parse(opened);
      return typeof a === 'string' && typeof d === 'string'
        ? { rawAuth: a, rawData: d, encrypted: true }
        : null;
    } catch {
      return null;
    }
  }

  let encodedAuth: string;
  let encodedData: string;
  if (parts.length === 2) {
    [encodedAuth, encodedData] = parts;
  } else if (parts.length === 3 && parts[0] === 'e') {
    [, encodedAuth, encodedData] = parts;
  } else {
    return null;
  }

  const rawAuth = decryptString(encodedAuth).data;
  const rawData = decryptString(encodedData).data;
  return rawAuth && rawData ? { rawAuth, rawData, encrypted: true } : null;
}

/** The `s` mode token for this auth and data JSON. */
export function sealProxyToken(rawAuth: string, rawData: string): string {
  return `s.${sealString(JSON.stringify({ a: rawAuth, d: rawData }))}`;
}

/** The upstream URL behind one of our proxy URLs, or the URL itself. */
export function unwrapProxyUrl(url: string): string {
  return unwrapWith(url, (token) => decodeProxyToken(token)?.rawData);
}

/**
 * {@link unwrapProxyUrl} for the source of an NZB, which the library can have
 * saved as a link of the former `u` mode. Anyone can forge one, so use the
 * result only to fetch or hash that NZB, as if given the URL in it directly.
 */
export function unwrapNzbSource(url: string): string {
  return unwrapWith(url, (token) => {
    const [mode, , data, ...rest] = token.split('.');
    return mode === 'u' && data && !rest.length
      ? fromUrlSafeBase64(data)
      : decodeProxyToken(token)?.rawData;
  });
}

function unwrapWith(
  url: string,
  readData: (token: string) => string | undefined
): string {
  if (!url.includes('/proxy/')) return url;
  try {
    const segments = new URL(url).pathname.split('/');
    const token = segments[segments.indexOf('proxy') + 1];
    const rawData = token && readData(token);
    if (!rawData) return url;
    const data = ProxyDataSchema.safeParse(JSON.parse(rawData));
    return data.success ? data.data.url : url;
  } catch {
    return url;
  }
}
