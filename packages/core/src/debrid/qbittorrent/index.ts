import { DebridError } from '../base.js';
import { toUrlSafeBase64 } from '../../utils/index.js';
import { QbittorrentClient, QBITTORRENT_TAG } from './client.js';

export { QbittorrentService } from './service.js';
export { handOffQbittorrentStream, openQbittorrentStream } from './stream.js';

export function encodeQbittorrentCredential(
  creds: Record<string, string | boolean | undefined>
): string {
  return toUrlSafeBase64(
    JSON.stringify({
      url: creds.url,
      username: creds.username,
      password: creds.password ?? '',
      pathMappings: creds.pathMappings || undefined,
      category: creds.category || undefined,
      skipOtherFiles:
        creds.skipOtherFiles === true || creds.skipOtherFiles === 'true',
    })
  );
}

export type QbittorrentTest =
  | { ok: true; version: string; torrents: number }
  | { ok: false; error: string };

export async function testQbittorrent(input: {
  url: string;
  username: string;
  password: string;
}): Promise<QbittorrentTest> {
  try {
    const client = new QbittorrentClient({
      url: input.url,
      username: input.username,
      password: input.password,
    });
    const version = await client.version();
    const torrents = (await client.info({ tag: QBITTORRENT_TAG })).length;
    return { ok: true, version, torrents };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof DebridError
          ? err.message
          : "Couldn't reach qBittorrent's WebUI at that address",
    };
  }
}
