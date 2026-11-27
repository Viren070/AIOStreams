import { posix } from 'node:path';
import {
  TorrentLibraryRepository,
  torrentLibraryBus,
  type TorrentLibraryEntry,
} from '../../db/index.js';
import {
  createLibraryShare,
  ShareError,
  type ShareJob,
  type ShareJobFile,
} from '../../shares/index.js';
import { appConfig } from '../../utils/index.js';
import { openTorrentStream } from './stream-session.js';
import { encodeTorrentStreamToken, type TorrentStreamToken } from './tokens.js';
import { qbittorrentCategories } from './arr-bridge.js';
import { retireTorrentDownload } from './downloads.js';

interface TorrentJob extends ShareJob {
  entry: TorrentLibraryEntry;
}

function asJob(entry: TorrentLibraryEntry): TorrentJob {
  return {
    id: entry.hash,
    name: entry.name,
    category: entry.category,
    client: entry.origin === 'qbittorrent',
    hidden: !!entry.hiddenAt,
    added: new Date(entry.addedAt),
    entry,
    files: entry.files.map((f) => ({
      index: f.index,
      path: f.path,
      name: posix.basename(f.path),
      size: f.size,
    })),
  };
}

function token(
  { entry }: TorrentJob,
  file: ShareJobFile,
  owner: string
): string {
  const decoded: TorrentStreamToken = {
    hash: entry.hash,
    fileIndex: file.index,
    filename: file.name,
    sources: entry.sources.length ? entry.sources : undefined,
    owner,
  };
  return encodeTorrentStreamToken(decoded);
}

/** The torrent library under `/torrents`; a torrent's own folders nest in `content/`. */
const share = createLibraryShare<TorrentJob>({
  root: 'torrents',
  jobs: async () => (await TorrentLibraryRepository.listForTree()).map(asJob),
  async job(id) {
    const entry = await TorrentLibraryRepository.get(id);
    return entry?.status === 'ready' ? asJob(entry) : undefined;
  },
  categories: qbittorrentCategories,
  read(job, file, ctx) {
    const minted = token(job, file, ctx.owner);
    return {
      etag: `"${job.id}-${file.index}"`,
      open: (range, signal) =>
        openTorrentStream({ token: minted, range, head: false, signal }).catch(
          (err) => {
            throw ShareError.from(err);
          }
        ),
    };
  },
  strmUrl: (job, file, owner) =>
    `${appConfig.bootstrap.baseUrl}/api/v1/torrent/stream/${token(job, file, owner)}/` +
    encodeURIComponent(file.name),
  async retire(id) {
    const outcome = await retireTorrentDownload(id, { deleteFiles: false });
    return outcome === 'missing' ? 'missing' : 'removed';
  },
  onChange: (listener) => torrentLibraryBus.on('change', listener),
});

/** The `completed/` folder the qBittorrent API reports a torrent under. */
export function torrentCompletedJobPath(
  entry: TorrentLibraryEntry
): Promise<{ category: string; job: string } | undefined> {
  return share.completedJobPath({ id: entry.hash, category: entry.category });
}
