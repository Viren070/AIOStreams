import type { TorrentLibraryEntry } from '../../db/index.js';
import { featureFiles } from '../../debrid/utils.js';
import { probesOn, queueTorrentProbe } from '../../media-info/play.js';
import { torrentFiles } from './library.js';

export async function queueTorrentProbes(
  entry: TorrentLibraryEntry
): Promise<void> {
  if (!probesOn('library')) return;
  for (const file of featureFiles(torrentFiles(entry.files))) {
    await queueTorrentProbe(
      {
        hash: entry.hash,
        fileIndex: file.index,
        filename: file.name,
        sources: entry.sources.length ? entry.sources : undefined,
      },
      'library'
    );
  }
}
