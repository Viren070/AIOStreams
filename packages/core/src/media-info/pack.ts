import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { z } from 'zod';
import { RECORD_DICTIONARY } from '../db/repositories/media-info-codec.js';
import {
  MediaInfoRecordSchema,
  MediaTrackSchema,
  type MediaInfoRecord,
  type MediaTrack,
} from './record.js';

/** The same bytes as the community site's `FIELDS`. */
const PACK_FIELDS =
  '{"minors":[1],"names":["","records":[{"bitrate":,"chapters":false,"container":"matroska","duration":,"tracks":[{"codec":"","releaseFiles":1,"sizes":[],"sources":["probe","stremthru"],"title":"","versions":[1]';
const DICTIONARY = Buffer.concat([
  RECORD_DICTIONARY,
  Buffer.from(PACK_FIELDS),
]).subarray(-32768);
const PACKED = 2;
const MAX_INFLATED = 4 * 1024 * 1024;
const MAX_FILES = 5_000;

export type PackSource = 'probe' | 'stremthru';

export interface PackedFile {
  name: string;
  size: number | null;
  source: PackSource;
  version: number;
  minor: number;
  record: MediaInfoRecord;
}

/** A release's files, packed together the way the community site stores them. */
export interface PackedRelease {
  title?: string;
  releaseFiles: number;
  files: PackedFile[];
}

export function encodePack(release: PackedRelease): Buffer {
  const seen = new Map<string, number>();
  const records = release.files.map((file, i) => {
    const { size, tracks, ...rest } = file.record;
    const slim = tracks.map((track, position) => {
      if (track.index !== position) return track;
      const { index: _index, ...unindexed } = track;
      return unindexed;
    });
    const text = JSON.stringify(slim);
    const earlier = seen.get(text);
    if (earlier === undefined) seen.set(text, i);
    return {
      ...rest,
      ...(size !== undefined && size !== file.size ? { size } : {}),
      tracks: earlier ?? slim,
    };
  });
  const files = release.files;
  // Keys in the order the site writes them, which the dictionary ends with.
  const json = JSON.stringify({
    minors: files.map((f) => f.minor),
    names: files.map((f) => f.name),
    records,
    releaseFiles: release.releaseFiles,
    sizes: files.map((f) => f.size),
    sources: files.map((f) => f.source),
    title: release.title ?? null,
    versions: files.map((f) => f.version),
  });
  return Buffer.concat([
    Buffer.of(PACKED),
    deflateRawSync(json, { dictionary: DICTIONARY }),
  ]);
}

const RawPackSchema = z.object({
  title: z.string().max(1024).nullable().optional(),
  releaseFiles: z.number().int().nonnegative(),
  names: z.array(z.string().min(1).max(1024)).min(1).max(MAX_FILES),
  sizes: z.array(z.number().int().nonnegative().nullable()),
  sources: z.array(z.enum(['probe', 'stremthru'])),
  versions: z.array(z.number().int().nonnegative()),
  minors: z.array(z.number().int().nonnegative()),
  records: z.array(z.record(z.string(), z.unknown())),
});
type RawPack = z.infer<typeof RawPackSchema>;
const TracksSchema = z.array(MediaTrackSchema).max(256);

function inflate(bytes: Buffer): unknown {
  if (bytes[0] !== PACKED) throw new Error('not a pack');
  return JSON.parse(
    inflateRawSync(bytes.subarray(1), {
      dictionary: DICTIONARY,
      maxOutputLength: MAX_INFLATED,
    }).toString('utf8')
  );
}

function unpack(
  raw: RawPack,
  record: (
    raw: Record<string, unknown>,
    tracks: MediaTrack[],
    size: number | null
  ) => MediaInfoRecord,
  tracksOf: (raw: unknown) => MediaTrack[]
): PackedRelease {
  const files: PackedFile[] = [];
  for (const [i, name] of raw.names.entries()) {
    const fields = raw.records[i];
    const ref = fields.tracks;
    const tracks =
      typeof ref === 'number' && ref < i && Number.isInteger(ref)
        ? files[ref].record.tracks
        : tracksOf(ref);
    files.push({
      name,
      size: raw.sizes[i],
      source: raw.sources[i],
      version: raw.versions[i],
      minor: raw.minors[i],
      record: record(fields, tracks, raw.sizes[i]),
    });
  }
  return {
    title: raw.title ?? undefined,
    releaseFiles: raw.releaseFiles,
    files,
  };
}

const withPositions = (tracks: unknown): Record<string, unknown>[] =>
  Array.isArray(tracks)
    ? tracks.map((t, position) => ({ index: position, ...t }))
    : [];

/** A pack from the community site, checked before it is kept. */
export function checkPack(bytes: Buffer): PackedRelease | undefined {
  try {
    const raw = RawPackSchema.parse(inflate(bytes));
    const n = raw.names.length;
    if (
      [raw.sizes, raw.sources, raw.versions, raw.minors, raw.records].some(
        (column) => column.length !== n
      ) ||
      new Set(raw.names).size !== n
    ) {
      return undefined;
    }
    return unpack(
      raw,
      (fields, tracks, size) =>
        MediaInfoRecordSchema.parse({
          ...fields,
          size: fields.size ?? size ?? undefined,
          tracks,
        }),
      (ref) => TracksSchema.parse(withPositions(ref))
    );
  } catch {
    return undefined;
  }
}

/** A pack this instance already checked. */
export function readPack(bytes: Buffer): PackedRelease {
  return unpack(
    inflate(bytes) as RawPack,
    (fields, tracks, size) =>
      ({
        ...fields,
        size: fields.size ?? size ?? undefined,
        tracks,
      }) as MediaInfoRecord,
    (ref) => withPositions(ref) as MediaTrack[]
  );
}
