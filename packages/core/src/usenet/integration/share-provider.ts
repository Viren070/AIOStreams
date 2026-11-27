import {
  UsenetLibraryRepository,
  usenetLibraryBus,
  type UsenetLibraryEntry,
  type UsenetLibraryFile,
  type UsenetLibraryStatus,
} from '../../db/index.js';
import {
  createLibraryShare,
  ShareError,
  SHARE_EPOCH,
  type ShareJob,
  type ShareJobFile,
} from '../../shares/index.js';
import { appConfig } from '../../utils/index.js';
import { openUsenetStream, usenetStreamEtag } from './stream-session.js';
import { probesOn, queueUsenetProbe } from '../../media-info/play.js';
import { libraryFileToken, libraryFileName, removeForArr } from './library.js';
import { encodeUsenetStreamToken } from './tokens.js';
import { stripNzbExt } from './naming.js';
import { advertisedCategories } from './arr-bridge.js';

const TREE_STATUSES: UsenetLibraryStatus[] = ['available', 'degraded'];

interface UsenetJob extends ShareJob {
  entry: UsenetLibraryEntry;
  files: (ShareJobFile & { file: UsenetLibraryFile })[];
}

function asJob(entry: UsenetLibraryEntry): UsenetJob {
  const added = new Date(entry.addedAt);
  return {
    id: entry.nzbHash,
    name: stripNzbExt(entry.name ?? entry.nzbHash),
    category: entry.category,
    client: entry.origin === 'sabnzbd',
    hidden: !!entry.hiddenAt,
    added: Number.isNaN(added.getTime()) ? SHARE_EPOCH : added,
    entry,
    files: entry.files
      .filter((f) => f.streamable !== false && f.index !== undefined)
      .map((file) => ({
        index: file.index!,
        path: file.path,
        name: libraryFileName(entry, file),
        size: file.size,
        file,
      })),
  };
}

/** Rows a stream can be minted for: playable, with the NZB still reachable. */
function listed(entry: UsenetLibraryEntry | undefined): boolean {
  return !!entry?.nzbUrl && TREE_STATUSES.includes(entry.status);
}

/** The usenet library under `/usenet`; archive members nest in `content/`. */
const share = createLibraryShare<UsenetJob>({
  root: 'usenet',
  async jobs() {
    const rows = await UsenetLibraryRepository.listForTree({
      statuses: TREE_STATUSES,
    });
    return rows.filter(listed).map(asJob);
  },
  async job(id) {
    const entry = await UsenetLibraryRepository.get(id);
    return entry && listed(entry) ? asJob(entry) : undefined;
  },
  categories: advertisedCategories,
  read(job, { file }, ctx) {
    const token = libraryFileToken(job.entry, file, ctx.owner);
    return {
      etag: usenetStreamEtag(token, file.size),
      open: (range, signal) => {
        // Repeat reads are deduped by the prober before they reach the db.
        if (probesOn('shares')) void queueUsenetProbe(token, 'shares');
        return openUsenetStream(token, {
          start: range?.start,
          end: range?.endExclusive,
          suffixLength: range?.suffixLength,
          signal,
          clientIp: ctx.clientIp,
          share: true,
        }).catch((err) => {
          throw ShareError.from(err);
        });
      },
    };
  },
  strmUrl(job, { file, name }, owner) {
    const token = encodeUsenetStreamToken(
      libraryFileToken(job.entry, file, owner)
    );
    return (
      `${appConfig.bootstrap.baseUrl}/api/v1/usenet/stream/${token}/` +
      encodeURIComponent(name)
    );
  },
  async retire(id) {
    const outcome = await removeForArr(id, { deleteFiles: false });
    return outcome === 'missing' ? 'missing' : 'removed';
  },
  onChange: (listener) => usenetLibraryBus.on('change', listener),
});

/** The `completed/` folder SABnzbd reports a job under. */
export function completedJobPath(
  entry: UsenetLibraryEntry
): Promise<{ category: string; job: string } | undefined> {
  return share.completedJobPath({
    id: entry.nzbHash,
    category: entry.category,
  });
}
