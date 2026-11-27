import {
  TorrentLibraryRepository,
  type TorrentLibraryEntry,
} from '../../db/index.js';
import { featureFiles } from '../../debrid/utils.js';
import {
  probeLibraryFiles,
  probesOn,
  queueTorrentProbe,
} from '../../media-info/play.js';
import { torrentFiles } from './library.js';

export async function queueTorrentProbes(
  entry: TorrentLibraryEntry
): Promise<void> {
  if (!probesOn('library')) return;
  await probeLibraryFiles(
    featureFiles(torrentFiles(entry.files)),
    (file) =>
      queueTorrentProbe(
        {
          hash: entry.hash,
          fileIndex: file.index,
          filename: file.name,
          sources: entry.sources.length ? entry.sources : undefined,
        },
        'library'
      ),
    async () =>
      (await TorrentLibraryRepository.get(entry.hash).catch(() => undefined))
        ?.status === 'ready'
  );
}
