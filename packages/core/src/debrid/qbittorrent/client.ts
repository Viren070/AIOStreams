import { z } from 'zod';
// makeRequest encodes bodies with this package's classes, not Node's own.
import { FormData } from 'undici';
import { DebridError } from '../base.js';
import {
  fromUrlSafeBase64,
  getSimpleTextHash,
  makeRequest,
} from '../../utils/index.js';
import {
  STOP_START_FROM,
  type AddResult,
  type FilePriority,
  type Preferences,
  type TorrentFile,
  type TorrentInfo,
  type TorrentProperties,
} from '../../qbittorrent/api.js';

export const QBITTORRENT_TAG = 'aiostreams';

const CredentialSchema = z.object({
  url: z.url(),
  username: z.string().min(1),
  password: z.string(),
  skipOtherFiles: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .optional(),
  /** `qBittorrent's path=AIOStreams' path` pairs, `;`-separated. */
  pathMappings: z.string().optional(),
  category: z.string().optional(),
});

export type QbittorrentCredential = z.infer<typeof CredentialSchema>;

export function parseQbittorrentCredential(
  token: string
): QbittorrentCredential {
  try {
    return CredentialSchema.parse(JSON.parse(fromUrlSafeBase64(token)));
  } catch {
    throw failure(
      400,
      'BAD_REQUEST',
      'the qBittorrent credential needs a URL, username and password'
    );
  }
}

export function failure(
  statusCode: number,
  code: DebridError['code'],
  message: string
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

function reach(request: Promise<Response>): Promise<Response> {
  return request.catch((err) => {
    throw err instanceof DebridError
      ? err
      : failure(502, 'BAD_GATEWAY', "Couldn't reach qBittorrent's WebUI");
  });
}

export function isOurs(torrent: Pick<TorrentInfo, 'tags'>): boolean {
  return torrent.tags
    .split(',')
    .map((t) => t.trim())
    .includes(QBITTORRENT_TAG);
}

interface Session {
  /** None when qBittorrent lets this address in without signing in. */
  cookie?: string;
  until: number;
}

const SESSION_FOR = 30 * 60_000;
/** qBittorrent bans an address after a few refused sign-ins. */
const REFUSED_FOR = 60_000;
const TIMEOUT = 30_000;
const HASHES_PER_CALL = 100;

const sessions = new Map<string, Session>();
const signingIn = new Map<string, Promise<Session>>();
const refusedUntil = new Map<string, number>();

/** A user's qBittorrent over its WebUI API, signed in once for every caller. */
export class QbittorrentClient {
  readonly key: string;
  readonly base: string;

  constructor(readonly credential: QbittorrentCredential) {
    this.base = credential.url.replace(/\/+$/, '');
    this.key = getSimpleTextHash(
      `${this.base}|${credential.username}|${credential.password}`
    );
  }

  private signIn(): Promise<Session> {
    if ((refusedUntil.get(this.key) ?? 0) > Date.now()) {
      return Promise.reject(
        failure(401, 'UNAUTHORIZED', 'qBittorrent refused the sign-in lately')
      );
    }
    let pending = signingIn.get(this.key);
    if (!pending) {
      pending = this.attemptSignIn().finally(() => signingIn.delete(this.key));
      signingIn.set(this.key, pending);
    }
    return pending;
  }

  private async attemptSignIn(): Promise<Session> {
    const res = await reach(
      makeRequest(`${this.base}/api/v2/auth/login`, {
        method: 'POST',
        timeout: TIMEOUT,
        ignoreRecursion: true,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: `${this.base}/`,
        },
        body: new URLSearchParams({
          username: this.credential.username,
          password: this.credential.password,
        }).toString(),
      })
    );
    const text = await res.text();
    // 5.x refuses with 401, 4.x with 200 "Fails.", a banned address gets 403.
    if (res.status === 401 || res.status === 403 || text.includes('Fails.')) {
      refusedUntil.set(this.key, Date.now() + REFUSED_FOR);
      throw failure(
        401,
        'UNAUTHORIZED',
        res.status === 403
          ? 'qBittorrent refused the sign-in, and may have banned this address'
          : "qBittorrent didn't accept the username and password"
      );
    }
    if (!res.ok) {
      throw failure(502, 'BAD_GATEWAY', `qBittorrent answered ${res.status}`);
    }
    // 5.x names the cookie for its port (QBT_SID_8080).
    const cookie = res.headers
      .getSetCookie()
      .map((c) => /^([A-Za-z0-9_]*SID[A-Za-z0-9_]*=[^;]+)/.exec(c)?.[1])
      .find(Boolean);
    const session = { cookie, until: Date.now() + SESSION_FOR };
    sessions.set(this.key, session);
    refusedUntil.delete(this.key);
    return session;
  }

  private async call(
    path: string,
    body?: URLSearchParams | FormData
  ): Promise<Response> {
    const send = (session: Session) =>
      reach(
        makeRequest(`${this.base}/api/v2/${path}`, {
          method: body ? 'POST' : 'GET',
          timeout: TIMEOUT,
          ignoreRecursion: true,
          headers: {
            Referer: `${this.base}/`,
            ...(session.cookie ? { Cookie: session.cookie } : {}),
          },
          body,
        })
      );
    let session = sessions.get(this.key);
    if (!session || session.until < Date.now()) session = await this.signIn();
    let res = await send(session);
    // A session qBittorrent has forgotten answers 401, or 403 on 4.x.
    if (res.status === 401 || res.status === 403) {
      await res.body?.cancel().catch(() => {});
      sessions.delete(this.key);
      res = await send(await this.signIn());
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw res.status === 404
        ? failure(404, 'NOT_FOUND', `qBittorrent has no ${path}`)
        : failure(
            502,
            'BAD_GATEWAY',
            `qBittorrent answered ${res.status} to ${path}`
          );
    }
    return res;
  }

  private async json<T>(path: string, body?: URLSearchParams): Promise<T> {
    return (await this.call(path, body)).json() as Promise<T>;
  }

  private async send(path: string, fields: Record<string, string>) {
    await (await this.call(path, new URLSearchParams(fields))).text();
  }

  async apiVersion(): Promise<[number, number]> {
    const text = await (await this.call('app/webapiVersion')).text();
    const [major = 0, minor = 0] = text.trim().split('.').map(Number);
    return [major, minor];
  }

  async version(): Promise<string> {
    return (await (await this.call('app/version')).text()).trim();
  }

  async info(filter: {
    hashes?: string[];
    tag?: string;
  }): Promise<TorrentInfo[]> {
    if (filter.hashes) {
      const out: TorrentInfo[] = [];
      for (let i = 0; i < filter.hashes.length; i += HASHES_PER_CALL) {
        const hashes = filter.hashes.slice(i, i + HASHES_PER_CALL).join('|');
        out.push(
          ...(await this.json<TorrentInfo[]>(
            `torrents/info?hashes=${encodeURIComponent(hashes)}`
          ))
        );
      }
      return out;
    }
    const query = filter.tag ? `?tag=${encodeURIComponent(filter.tag)}` : '';
    return this.json<TorrentInfo[]>(`torrents/info${query}`);
  }

  files(hash: string): Promise<TorrentFile[]> {
    return this.json(`torrents/files?hash=${hash}`);
  }

  properties(hash: string): Promise<TorrentProperties> {
    return this.json(`torrents/properties?hash=${hash}`);
  }

  pieceHashes(hash: string): Promise<string[]> {
    return this.json(`torrents/pieceHashes?hash=${hash}`);
  }

  /** The torrent's `.torrent`, from qBittorrent 4.5 on. */
  async metainfo(hash: string): Promise<Buffer> {
    const res = await this.call(
      'torrents/export',
      new URLSearchParams({ hash })
    );
    return Buffer.from(await res.arrayBuffer());
  }

  preferences(): Promise<Preferences> {
    return this.json('app/preferences');
  }

  async add(source: { file: Buffer; name: string } | { magnet: string }) {
    const form = new FormData();
    if ('file' in source) {
      form.append(
        'torrents',
        new Blob([new Uint8Array(source.file)], {
          type: 'application/x-bittorrent',
        }),
        source.name
      );
    } else {
      form.append('urls', source.magnet);
    }
    form.append('tags', QBITTORRENT_TAG);
    if (this.credential.category) {
      form.append('category', this.credential.category);
    }
    form.append('sequentialDownload', 'true');
    form.append('firstLastPiecePrio', 'true');
    form.append('stopped', 'false');
    form.append('paused', 'false');
    const text = (await (await this.call('torrents/add', form)).text()).trim();
    const refused = text.startsWith('{')
      ? (JSON.parse(text) as AddResult).failure_count > 0
      : text.includes('Fails.');
    if (refused) {
      throw failure(
        400,
        'STORE_MAGNET_INVALID',
        "qBittorrent wouldn't add the torrent"
      );
    }
  }

  setFilePriority(hash: string, ids: number[], priority: FilePriority) {
    return this.send('torrents/filePrio', {
      hash,
      id: ids.join('|'),
      priority: String(priority),
    });
  }

  /**
   * Sets each file's first and last pieces above it again. qBittorrent does so
   * as file priorities change, but libtorrent 2 then resets the pieces to the
   * file priorities once its disk job returns, so call this after that.
   */
  async refreshFirstLastPiecePriority(hash: string) {
    // The API only toggles it.
    await this.send('torrents/toggleFirstLastPiecePrio', { hashes: hash });
    await this.send('torrents/toggleFirstLastPiecePrio', { hashes: hash });
  }

  forceStart(hash: string) {
    return this.send('torrents/setForceStart', { hashes: hash, value: 'true' });
  }

  async start(hash: string) {
    const [major, minor] = await this.apiVersion();
    const [fromMajor, fromMinor] = STOP_START_FROM;
    const renamed =
      major > fromMajor || (major === fromMajor && minor >= fromMinor);
    return this.send(renamed ? 'torrents/start' : 'torrents/resume', {
      hashes: hash,
    });
  }

  reannounce(hash: string) {
    return this.send('torrents/reannounce', { hashes: hash });
  }
}
