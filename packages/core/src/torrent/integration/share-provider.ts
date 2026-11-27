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
import { probesOn, queueTorrentProbe } from '../../media-info/play.js';
import { torrentFiles } from './library.js';
import { openTorrentStream } from './stream-session.js';
import { encodeTorrentStreamToken, type TorrentStreamToken } from './tokens.js';
import { qbittorrentCategories } from './arr-bridge.js';
import { retireTorrentDownload } from './downloads.js';
import { engineStreamPath } from '../../engine/urls.js';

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
    files: torrentFiles(entry.files),
  };
}

function streamToken(
  { entry }: TorrentJob,
  file: ShareJobFile,
  owner: string
): TorrentStreamToken {
  return {
    hash: entry.hash,
    fileIndex: file.index,
    filename: file.name,
    sources: entry.sources.length ? entry.sources : undefined,
    owner,
  };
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
    const decoded = streamToken(job, file, ctx.owner);
    const minted = encodeTorrentStreamToken(decoded);
    return {
      etag: `"${job.id}-${file.index}"`,
      open: (range, signal) => {
        if (probesOn('shares')) void queueTorrentProbe(decoded, 'shares');
        return openTorrentStream({
          token: minted,
          range,
          head: false,
          signal,
        }).catch((err) => {
          throw ShareError.from(err);
        });
      },
    };
  },
  strmUrl: (job, file, owner) =>
    appConfig.bootstrap.baseUrl +
    engineStreamPath(
      encodeTorrentStreamToken(streamToken(job, file, owner)),
      file.name
    ),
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
