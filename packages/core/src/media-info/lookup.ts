import {
  MEDIA_INFO_SOURCES,
  type MediaInfoSource,
  type ParsedStream,
} from '../db/schemas.js';
import {
  LOCAL_ORIGIN,
  MediaInfoRepository,
  type MediaInfoRow,
  type StoredFile,
} from '../db/repositories/media-info.js';
import { UsenetLibraryRepository } from '../db/repositories/usenet-library.js';
import type { TitleMetadata } from '../debrid/base.js';
import {
  featureFiles,
  isEpisodeWrong,
  isSeasonWrong,
  parseFileNames,
  selectFileInTorrentOrNZB,
} from '../debrid/utils.js';
import { nzbContentKey } from '../release-blocklist/keys.js';
import type { StreamContext } from '../streams/context.js';
import { createLogger, hasTrackLists } from '../utils/index.js';
import { applyMediaInfo } from './apply.js';
import { mediaInfoIdentity, type MediaInfoIdentity } from './identity.js';
import type { MediaInfoRecord, MediaTrack } from './record.js';
import { REMOTE_ORIGIN_PREFIX, remoteRows } from './remote.js';
import { noteLookup, sourceOf } from './activity.js';

export { mediaInfoIdentity, type MediaInfoIdentity } from './identity.js';

const logger = createLogger('media-info');

const isMediaInfoSource = (s: string): s is MediaInfoSource =>
  (MEDIA_INFO_SOURCES as readonly string[]).includes(s);

const baseName = (path: string | undefined) => path?.split('/').pop() ?? '';

/** The episode a request is for, as the resolver's file selection reads it. */
export async function requestTitleMetadata(
  context: StreamContext
): Promise<TitleMetadata> {
  const metadata = await context.getMetadata();
  return {
    titles: metadata?.titles?.map((t) => t.title) ?? [],
    year: metadata?.year,
    seasonYear: metadata?.seasonYear,
    country: metadata?.country,
    season: Number(context.parsedId?.season) || undefined,
    episode: Number(context.parsedId?.episode) || undefined,
    absoluteEpisode: metadata?.absoluteEpisode,
    relativeAbsoluteEpisode: metadata?.relativeAbsoluteEpisode,
    originalLanguage: metadata?.originalLanguage,
  };
}

/**
 * Our own probe first, then StremThru's, then RemuxDB's and what a store
 * reported.
 */
function originRank(row: StoredFile): number {
  if (row.origin === LOCAL_ORIGIN) return 0;
  const origin = row.origin.startsWith(REMOTE_ORIGIN_PREFIX)
    ? row.origin.slice(REMOTE_ORIGIN_PREFIX.length)
    : row.origin;
  return origin === 'remuxdb' || row.info?.reportedBy === 'rd' ? 2 : 1;
}

/** One row per file, the most trustworthy origin first. */
function byFile<T extends StoredFile>(rows: T[]): T[] {
  const files = new Map<string, T>();
  for (const row of rows) {
    const held = files.get(row.file);
    if (!held || originRank(row) < originRank(held)) files.set(row.file, row);
  }
  return [...files.values()];
}

function layout(record: MediaInfoRecord): string {
  return JSON.stringify(
    record.tracks.map((t: MediaTrack) => [
      t.type,
      t.codec,
      t.language,
      t.title,
      t.default,
      t.forced,
      t.hearingImpaired,
      t.commentary,
      t.type === 'audio'
        ? [t.channels, t.channelLayout, t.sampleRate]
        : undefined,
      t.type === 'video'
        ? [t.width, t.height, t.dvProfile, t.hdr10Plus, t.colorTransfer, t.hdr]
        : undefined,
    ])
  );
}

/** What every episode of a pack shares: its tracks, not its length or size. */
function tracksOnly(record: MediaInfoRecord): MediaInfoRecord {
  return {
    container: record.container,
    chapters: record.chapters,
    reportedBy: record.reportedBy,
    tracks: record.tracks.map(({ bitrate: _bitrate, ...track }) => track),
  };
}

function namedRow(
  identity: MediaInfoIdentity,
  rows: StoredFile[]
): StoredFile | undefined {
  for (const named of [identity.file, identity.filename]) {
    if (!named) continue;
    const exact = rows.find((r) => r.file === named);
    if (exact) return exact;
    const name = baseName(named);
    const byName = rows.find((r) => name && baseName(r.file) === name);
    if (byName) return byName;
  }
  return undefined;
}

/** The file a stream plays, or a pack's files that may share one layout. */
type Pick = { file: StoredFile } | { siblings: StoredFile[] };

const largest = (rows: StoredFile[]) =>
  rows.reduce((a, b) => {
    const by = (b.size ?? 0) - (a.size ?? 0);
    return by > 0 || (by === 0 && originRank(b) < originRank(a)) ? b : a;
  });

/**
 * A file over half the release is its largest. Sizes in stream titles are
 * rounded, and GB may mean GiB.
 */
function mainFile(
  rows: StoredFile[],
  releaseSize: number | undefined
): StoredFile | undefined {
  if (!releaseSize) return undefined;
  const fits = rows.filter(
    (r) => r.size && r.size > releaseSize / 2 && r.size <= releaseSize * 1.1
  );
  return fits.length === 1 ? fits[0] : undefined;
}

async function pickFile(
  identity: MediaInfoIdentity,
  rows: StoredFile[],
  releaseFiles: number,
  metadata: () => Promise<TitleMetadata | undefined>
): Promise<Pick | undefined> {
  const named = namedRow(identity, rows);
  if (named) return { file: named };
  if (releaseFiles === 1) return { file: largest(rows) };

  const episode = await metadata();
  const isMovie = !episode?.season && !episode?.episode;
  if (!isMovie && (!episode?.season || !episode.episode)) return undefined;
  const main = isMovie ? mainFile(rows, identity.size) : undefined;
  if (isMovie && !main) return undefined;
  const features = featureFiles(
    rows.map((row, index) => ({
      name: baseName(row.file),
      size: row.size ?? 0,
      index,
    }))
  );
  if (features.length === 0) return undefined;

  const title = identity.title ?? '';
  const parsed = await parseFileNames([title, ...features.map((f) => f.name)]);
  const picked = await selectFileInTorrentOrNZB(
    { type: 'usenet', nzb: '', hash: '', title, size: 0 },
    { id: '', status: 'downloaded', files: features },
    parsed,
    episode
  );
  if (isMovie) {
    // In a collection the resolver picks by title, not by size.
    return picked?.index !== undefined && rows[picked.index] === main
      ? { file: main }
      : undefined;
  }
  if (!episode) return undefined;
  const pickedParse = picked?.name ? parsed.get(picked.name) : undefined;
  if (
    picked?.index !== undefined &&
    pickedParse?.episodes?.length &&
    !isEpisodeWrong(pickedParse, episode) &&
    !isSeasonWrong(pickedParse, episode)
  ) {
    return { file: rows[picked.index] };
  }
  return features.length >= 2
    ? { siblings: features.map((f) => rows[f.index]) }
    : undefined;
}

const fileId = (row: StoredFile) =>
  `${row.releaseKey}\0${row.file}\0${row.origin}`;

type InfoOf = (row: StoredFile) => MediaInfoRecord | undefined;

async function readInfos(rows: StoredFile[]): Promise<InfoOf> {
  const wanted = new Map(
    rows.filter((row) => !row.info).map((row) => [fileId(row), row])
  );
  const infos = await MediaInfoRepository.getInfos([...wanted.values()]);
  return (row) => row.info ?? infos.get(fileId(row));
}

/** Files read of each pack per round. */
const PACK_ROUNDS = [4, 32, Infinity];

const packId = (files: StoredFile[]) =>
  `${files.length}\0${fileId(files[0])}\0${fileId(files[files.length - 1])}`;

/** The first few spread over the pack, as neighbouring episodes are alike. */
function spread<T>(files: T[], count: number): T[] {
  const step = Math.max(1, Math.floor(files.length / count));
  const first = files.filter((_, i) => i % step === 0 && i / step < count);
  const taken = new Set(first);
  return [...first, ...files.filter((file) => !taken.has(file))];
}

/**
 * A record for each pack whose files all share one layout, by {@link packId}.
 * Most packs mix layouts and a few files show it, so those are read first.
 */
async function packRecords(
  packs: StoredFile[][]
): Promise<Map<string, MediaInfoRecord>> {
  const records = new Map<string, MediaInfoRecord>();
  let open: {
    id: string;
    files: StoredFile[];
    record?: MediaInfoRecord;
    layout?: string;
  }[] = Array.from(
    new Map(packs.map((p) => [packId(p), p])),
    ([id, files]) => ({
      id,
      files: spread(files, PACK_ROUNDS[0]),
    })
  );
  let read = 0;
  for (const limit of PACK_ROUNDS) {
    if (!open.length) break;
    const infoOf = await readInfos(
      open.flatMap(({ files }) => files.slice(read, limit))
    );
    const next: typeof open = [];
    for (const pack of open) {
      const infos = pack.files.slice(read, limit).map(infoOf);
      // A record gone since the files were listed says nothing of the rest.
      if (!infos.every((info) => info !== undefined)) continue;
      const record = (pack.record ??= infos[0]);
      const first = (pack.layout ??= layout(record));
      const same = infos.every((info) => layout(info) === first);
      if (!same) continue;
      if (pack.files.length > limit) next.push(pack);
      else records.set(pack.id, record);
    }
    open = next;
    read = limit;
  }
  return records;
}

interface Found {
  record: MediaInfoRecord;
  origin: string;
}

/**
 * Records are read only for the files streams play: a pack has many files, a
 * stream one.
 */
async function findRecords(
  identities: MediaInfoIdentity[],
  metadata: () => Promise<TitleMetadata | undefined>
): Promise<(Found | undefined)[]> {
  const aliases = await UsenetLibraryRepository.resolveAliases(
    identities.flatMap((i) => (i.nzbHash ? [i.nzbHash] : []))
  );
  const keys = identities.map((i) =>
    [
      ...i.releaseKeys,
      i.nzbHash ? nzbContentKey(aliases.get(i.nzbHash) ?? i.nzbHash) : null,
    ].filter((k): k is string => !!k)
  );
  const rowsByKey = new Map<string, StoredFile[]>();
  const add = (row: StoredFile) => {
    const list = rowsByKey.get(row.releaseKey) ?? [];
    list.push(row);
    rowsByKey.set(row.releaseKey, list);
  };
  for (const row of await MediaInfoRepository.getFilesByKeys(keys.flat())) {
    add(row);
  }
  const unknown = keys.filter((k) => !k.some((key) => rowsByKey.has(key)));
  for (const row of await remoteRows(unknown.flat())) add(row);

  const picks: (Pick | undefined)[] = [];
  for (const [index, identity] of identities.entries()) {
    const all = keys[index].flatMap((k) => rowsByKey.get(k) ?? []);
    // Any source that knows how many files the release has counts.
    const releaseFiles = Math.max(0, ...all.map((r) => r.releaseFiles));
    const rows = byFile(all);
    picks.push(
      rows.length
        ? await pickFile(identity, rows, releaseFiles, metadata)
        : undefined
    );
  }
  const [infoOf, packs] = await Promise.all([
    readInfos(
      picks.flatMap((pick) => (pick && 'file' in pick ? pick.file : []))
    ),
    packRecords(
      picks.flatMap((pick) =>
        pick && 'siblings' in pick ? [pick.siblings] : []
      )
    ),
  ]);
  return picks.map((pick): Found | undefined => {
    if (!pick) return undefined;
    if ('file' in pick) {
      const record = infoOf(pick.file);
      return record && { record, origin: pick.file.origin };
    }
    const record = packs.get(packId(pick.siblings));
    return (
      record && {
        record: tracksOnly(record),
        origin: pick.siblings[0].origin,
      }
    );
  });
}

export interface StoredInfo {
  info: MediaInfoRecord;
  source?: MediaInfoSource;
}

const sourceOfOrigin = (origin: string): MediaInfoSource | undefined => {
  const source = sourceOf(origin);
  return isMediaInfoSource(source) ? source : undefined;
};

/** Each listed post's probed files, by NZB content hash then file. */
export async function storedFilesByPost(
  contentHashes: string[]
): Promise<Map<string, Map<string, StoredInfo>>> {
  const byKey = new Map<string, MediaInfoRow[]>();
  const keys = contentHashes.flatMap((h) => nzbContentKey(h) ?? []);
  for (const row of await MediaInfoRepository.getByKeys(keys)) {
    const list = byKey.get(row.releaseKey) ?? [];
    list.push(row);
    byKey.set(row.releaseKey, list);
  }
  const posts = new Map<string, Map<string, StoredInfo>>();
  for (const [key, rows] of byKey) {
    posts.set(
      key.slice('nh1:'.length),
      new Map(
        byFile(rows).map((row) => [
          row.file,
          { info: row.info, source: sourceOfOrigin(row.origin) },
        ])
      )
    );
  }
  return posts;
}

/** A library file's probe: archive members are stored by path, others by name. */
export function storedFileInfo(
  files: Map<string, StoredInfo> | undefined,
  file: { name?: string; path?: string }
): StoredInfo | undefined {
  if (!files) return undefined;
  return (
    (file.path ? files.get(file.path) : undefined) ??
    (file.name ? files.get(file.name) : undefined)
  );
}

export async function storedMediaInfoFor(
  identity: MediaInfoIdentity,
  metadata: TitleMetadata | undefined
): Promise<MediaInfoRecord | undefined> {
  const [found] = await findRecords([identity], async () => metadata);
  return found?.record;
}

export async function resolveStoredMediaInfo(
  streams: ParsedStream[],
  context: StreamContext
): Promise<void> {
  const eligible: [ParsedStream, MediaInfoIdentity][] = [];
  for (const stream of streams) {
    if (hasTrackLists(stream.parsedFile)) continue;
    const identity = mediaInfoIdentity(stream);
    if (identity) eligible.push([stream, identity]);
  }
  if (eligible.length === 0) return;
  try {
    let metadata: Promise<TitleMetadata | undefined> | undefined;
    const found = await findRecords(
      eligible.map(([, identity]) => identity),
      () => (metadata ??= requestTitleMetadata(context))
    );
    const filledFrom: string[] = [];
    for (const [index, [stream]] of eligible.entries()) {
      const hit = found[index];
      if (!hit) continue;
      applyMediaInfo(stream, hit.record, sourceOfOrigin(hit.origin));
      filledFrom.push(hit.origin);
    }
    noteLookup(eligible.length, filledFrom);
    logger.debug(
      { matched: filledFrom.length, eligible: eligible.length },
      'filled streams from stored media info'
    );
  } catch (err) {
    logger.debug(
      { err: (err as Error)?.message },
      'stored media info lookup failed'
    );
  }
}
