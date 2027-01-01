import type { MediaTrack, ParsedFile, ParsedStream } from '../db/schemas.js';
import { constants, getSimpleTextHash, hasTrackLists } from '../utils/index.js';
import type { TitleMetadata } from '../debrid/base.js';
import { withPlayPath } from '../debrid/utils.js';
import { unwrapProxyUrl } from '../proxy/token.js';
import { applyMediaInfo } from '../media-info/apply.js';
import { mediaInfoIdentity, storedMediaInfoFor } from '../media-info/lookup.js';
import { nzbUrlKey } from '../media-info/identity.js';
import { streamReleaseKey } from '../release-blocklist/stream-keys.js';
import { probeBeforePlay } from '../media-info/play.js';
import type { ContributionIds } from '../media-info/contribute.js';
import { languageToIso6392, tagLanguage } from '../utils/languages.js';
import { subtitleLanguage } from './enrichment.js';
import {
  defaultTrackIndexes,
  type TrackPreferences,
} from './track-defaults.js';
import { mediaSourceId } from './ids.js';
import {
  mergeSubtitleTracks,
  subtitleCodecFor,
  subtitleExtensionOf,
  type SubtitleFormat,
} from './subtitles.js';
import type {
  AiostreamsSourceExtension,
  JellyfinMediaSource,
  JellyfinMediaStream,
  MediaSourceRecord,
  PlaySupport,
  SubtitleTrack,
} from './types.js';

export const TICKS_PER_MS = 10_000;

/** Clients read ticks as 64-bit integers, so a fraction fails to decode. */
export function msToTicks(ms: number): number {
  return Math.round(ms * TICKS_PER_MS);
}

type Encode = (typeof constants.ENCODES)[number];
type AudioTag = (typeof constants.AUDIO_TAGS)[number];
type AudioChannels = (typeof constants.AUDIO_CHANNELS)[number];
type Resolution = (typeof constants.RESOLUTIONS)[number];
type VisualTag = (typeof constants.VISUAL_TAGS)[number];

/* ffmpeg codec names, what Jellyfin clients compare their device profiles against */
const ENCODE_CODEC = {
  AV1: 'av1',
  HEVC: 'hevc',
  AVC: 'h264',
  'VC-1': 'vc1',
  XviD: 'mpeg4',
  DivX: 'mpeg4',
  'MPEG-4': 'mpeg4',
  Unknown: undefined,
} satisfies Record<Encode, string | undefined>;

const AUDIO_CODEC = {
  Atmos: 'truehd',
  TrueHD: 'truehd',
  'DTS:X': 'dts',
  'DTS-HD MA': 'dts',
  'DTS-HD': 'dts',
  'DTS-ES': 'dts',
  DTS: 'dts',
  'DD+': 'eac3',
  DD: 'ac3',
  PCM: 'pcm_s16le',
  OPUS: 'opus',
  FLAC: 'flac',
  AAC: 'aac',
  Unknown: undefined,
} satisfies Record<AudioTag, string | undefined>;

const CHANNEL_COUNT = {
  '2.0': 2,
  '5.1': 6,
  '6.1': 7,
  '7.1': 8,
  Unknown: undefined,
} satisfies Record<AudioChannels, number | undefined>;

const CHANNEL_LAYOUT = {
  '2.0': 'stereo',
  '5.1': '5.1',
  '6.1': '6.1',
  '7.1': '7.1',
  Unknown: undefined,
} satisfies Record<AudioChannels, string | undefined>;

const RESOLUTION_SIZE = {
  '2160p': [3840, 2160],
  '1440p': [2560, 1440],
  '1080p': [1920, 1080],
  '720p': [1280, 720],
  '576p': [720, 576],
  '480p': [640, 480],
  '360p': [480, 360],
  '240p': [320, 240],
  '144p': [256, 144],
  Unknown: undefined,
} satisfies Record<Resolution, [number, number] | undefined>;

/* Jellyfin VideoRangeType per tag; composites resolve to their strongest member. */
const VIDEO_RANGE_TYPE = {
  'HDR10+': 'HDR10Plus',
  HDR10: 'HDR10',
  DV: 'DOVI',
  HDR: 'HDR10',
  HLG: 'HLG',
  'HDR+DV': 'DOVI',
  'DV Only': 'DOVI',
  'HDR Only': 'HDR10',
  '10bit': undefined,
  '3D': undefined,
  IMAX: undefined,
  AI: undefined,
  Upscaled: undefined,
  SDR: 'SDR',
  'H-OU': undefined,
  'H-SBS': undefined,
  Unknown: undefined,
} satisfies Record<VisualTag, string | undefined>;

const BASE_RANGE_PRIORITY = ['HDR10Plus', 'HDR10', 'HLG', 'SDR'];

const DOVI_WITH: Record<string, string> = {
  HDR10Plus: 'DOVIWithHDR10Plus',
  HDR10: 'DOVIWithHDR10',
  HLG: 'DOVIWithHLG',
  SDR: 'DOVIWithSDR',
};

function videoRangeTypeOf(tags: string[], dvProfile?: number): string {
  const found = tags
    .map((t) => VIDEO_RANGE_TYPE[t as VisualTag])
    .filter((v): v is string => !!v);
  const base = BASE_RANGE_PRIORITY.find((r) => found.includes(r));
  if (!found.includes('DOVI')) return base ?? 'SDR';
  if (dvProfile === 7) {
    return base === 'HDR10Plus' ? 'DOVIWithELHDR10Plus' : 'DOVIWithEL';
  }
  return base ? DOVI_WITH[base] : 'DOVI';
}

export function containerOf(stream: ParsedStream): string {
  const ext =
    stream.parsedFile?.container ||
    stream.parsedFile?.extension ||
    stream.filename?.split('.').pop() ||
    (stream.url ? stream.url.split('?')[0].split('.').pop() : undefined);
  const c = (ext || '').toLowerCase().replace(/^\./, '');
  if (/^(mkv|mp4|avi|mov|m4v|ts|webm|wmv|flv|m2ts|mpg|mpeg)$/.test(c)) return c;
  if (stream.type === 'live') return 'ts';
  return 'mkv';
}

function fileExtension(pf: ParsedFile | undefined) {
  return {
    resolution: pf?.resolution,
    quality: pf?.quality,
    encode: pf?.encode,
    visualTags: pf?.visualTags ?? [],
    audioTags: pf?.audioTags ?? [],
    audioChannels: pf?.audioChannels ?? [],
    languages: pf?.languages ?? [],
    releaseGroup: pf?.releaseGroup,
    mediaInfoQuality: pf?.mediaInfoQuality,
  };
}

const names = (list: (string | undefined)[] | undefined) => {
  const found = list?.filter((name): name is string => !!name);
  return found?.length ? found : undefined;
};

type SourceExtras = Pick<
  AiostreamsSourceExtension,
  'bingeGroup' | 'index' | 'episodes'
>;

export function extensionFor(
  stream: ParsedStream,
  formatted: { name: string; description: string },
  extra: SourceExtras = {}
): AiostreamsSourceExtension {
  return {
    name: formatted.name,
    description: formatted.description,
    addon: stream.addon?.name ?? '',
    service: stream.service?.id,
    release: releaseOf(stream),
    cached: stream.service?.cached,
    proxied: stream.proxied,
    ...fileExtension(stream.parsedFile),
    size: stream.size,
    seeders: stream.torrent?.seeders,
    age: stream.age,
    indexer: stream.indexer,
    filename: stream.filename,
    folderName: stream.folderName,
    editions: names(stream.parsedFile?.editions),
    seMatched: stream.streamExpressionMatched?.name,
    rseMatched: names(stream.rankedStreamExpressionsMatched),
    regexMatched: stream.regexMatched?.name,
    rankedRegexMatched: names(stream.rankedRegexesMatched),
    seadex: stream.seadex?.isBest
      ? 'best'
      : stream.seadex?.isSeadex
        ? 'alt'
        : undefined,
    ytId: stream.url ? undefined : stream.ytId,
    torrent: torrentOf(stream),
    usenet: usenetOf(stream),
    type: stream.type,
    ...extra,
  };
}

/**
 * Fill a version from a file probed after it was listed. `waitMs` probes the
 * file now when nothing is stored and reading it is safe.
 */
export async function applyStoredMediaInfo(
  record: MediaSourceRecord,
  metadata: TitleMetadata | undefined,
  opts: { waitMs?: number; clientIp?: string; ids?: ContributionIds } = {}
): Promise<boolean> {
  if (record.notice || hasTrackLists(record.parsedFile)) return false;
  const stored = () =>
    record.mediaInfo
      ? storedMediaInfoFor(record.mediaInfo, metadata)
      : Promise.resolve(undefined);
  let info = await stored();
  // The prober can't send headers or open a YouTube video.
  if (!info && opts.waitMs && !record.needs) {
    info =
      (await probeBeforePlay(
        {
          url: record.url,
          mediaInfo: record.mediaInfo,
          service: record.extension.service,
          proxied: record.extension.proxied,
        },
        { timeoutMs: opts.waitMs, clientIp: opts.clientIp, ids: opts.ids }
      )) ?? (await stored());
  }
  if (!info) return false;
  const target = {
    parsedFile: record.parsedFile,
    duration: record.durationMs,
    bitrate: record.bitrate,
  };
  applyMediaInfo(target, info);
  record.parsedFile = target.parsedFile;
  record.durationMs = target.duration;
  record.bitrate = target.bitrate;
  record.extension = {
    ...record.extension,
    ...fileExtension(record.parsedFile),
  };
  return true;
}

export const FULL_SUPPORT: PlaySupport = {
  headers: true,
  youtube: true,
  torrent: true,
  usenet: true,
};

/** Not a private torrent, which can't be started from its hash. */
function torrentOf(
  stream: ParsedStream
): AiostreamsSourceExtension['torrent'] | undefined {
  const torrent = stream.torrent;
  if (stream.url || stream.ytId || !torrent?.infoHash || torrent.private)
    return undefined;
  return {
    infoHash: torrent.infoHash.toLowerCase(),
    fileIdx: torrent.fileIdx,
    sources: torrent.sources,
  };
}

function usenetOf(
  stream: ParsedStream
): AiostreamsSourceExtension['usenet'] | undefined {
  if (stream.url || !stream.nzbUrl || !stream.servers?.length) return undefined;
  return { nzbUrl: stream.nzbUrl, servers: stream.servers };
}

/** What playing a stream takes beyond fetching its URL; null when nothing plays it. */
function needOf(stream: ParsedStream): keyof PlaySupport | undefined | null {
  if (!stream.url)
    return stream.ytId
      ? 'youtube'
      : torrentOf(stream)
        ? 'torrent'
        : usenetOf(stream)
          ? 'usenet'
          : null;
  if (stream.proxied) return undefined;
  const headers =
    (stream.requestHeaders && Object.keys(stream.requestHeaders).length > 0) ||
    (stream.responseHeaders && Object.keys(stream.responseHeaders).length > 0);
  return headers ? 'headers' : undefined;
}

/** A stream any client plays from its URL alone, or one `support` covers. */
export function isPlayable(
  stream: ParsedStream,
  support: PlaySupport = {}
): boolean {
  const need = needOf(stream);
  return need === undefined || (need !== null && !!support[need]);
}

export function offeredSources(
  sources: MediaSourceRecord[],
  support: PlaySupport,
  max: number
): MediaSourceRecord[] {
  const playable = sources
    .filter((s) => !s.notice && (!s.needs || support[s.needs]))
    .slice(0, max);
  return [...playable, ...sources.filter((s) => s.notice)];
}

function fileKey(stream: ParsedStream): string {
  const file = stream.filename ?? String(stream.size ?? '');
  const infoHash = stream.torrent?.infoHash?.toLowerCase();
  if (infoHash) return `btih:${infoHash}|${stream.torrent?.fileIdx ?? file}`;
  if (stream.releaseKey)
    return `release:${stream.releaseKey}|${stream.indexer ?? ''}|${file}`;
  if (stream.nzbUrl) return `nzb:${stream.nzbUrl}|${file}`;
  if (stream.ytId) return `yt:${stream.ytId}`;
  if (stream.externalUrl) return `external:${stream.externalUrl}`;
  if (stream.filename) return `file:${stream.filename}|${stream.size ?? ''}`;
  // Our proxy URLs are encrypted afresh on each run; key on the upstream URL.
  return `url:${unwrapProxyUrl(stream.url ?? '')}`;
}

/** Its release key, else its file, hashed as URLs can carry credentials. */
function releaseOf(stream: ParsedStream): string {
  const key =
    streamReleaseKey(stream) ?? nzbUrlKey(stream.nzbUrl) ?? fileKey(stream);
  return getSimpleTextHash(key).slice(0, 32);
}

/**
 * What each version is, whatever its place in the list: its item, addon,
 * service and file. Versions alike in all of it are numbered in order, as
 * nothing else tells them apart.
 */
export function sourceIdentities(
  itemId: string,
  streams: ParsedStream[]
): string[] {
  const seen = new Map<string, number>();
  return streams.map((stream) => {
    const key = [
      itemId,
      stream.addon.instanceId,
      stream.service?.id ?? '',
      fileKey(stream),
    ].join('|');
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    return count ? `${key}|${count}` : key;
  });
}

/**
 * The episodes a file named for several holds, numbered as `episode` is, from
 * whichever of `numbers` (its own, then any absolute ones) its name used.
 */
export function coveredEpisodes(
  stream: ParsedStream,
  episode: number,
  numbers: (number | undefined)[]
): number[] | undefined {
  const parsed = stream.parsedFile;
  const held = parsed?.episodes;
  if (!held || held.length < 2 || parsed.seasonPack) return undefined;
  const named = numbers.find((n) => n !== undefined && held.includes(n));
  return named === undefined ? undefined : held.map((n) => episode + n - named);
}

export function sourceRecordFrom(
  uuid: string,
  identity: string,
  stream: ParsedStream,
  formatted: { name: string; description: string },
  label: string,
  addonSubtitles: SubtitleTrack[],
  extra: SourceExtras = {}
): MediaSourceRecord {
  return {
    msid: mediaSourceId(uuid, identity),
    url: stream.url
      ? withPlayPath(stream.url, 'jellyfin')
      : stream.ytId
        ? `https://www.youtube.com/watch?v=${stream.ytId}`
        : (usenetOf(stream)?.nzbUrl ??
          `magnet:?xt=urn:btih:${torrentOf(stream)?.infoHash}`),
    requestHeaders: stream.proxied ? undefined : stream.requestHeaders,
    needs: needOf(stream) ?? undefined,
    filename: stream.filename,
    container: containerOf(stream),
    size: stream.size,
    bitrate: stream.bitrate,
    durationMs: stream.duration,
    label,
    parsedFile: stream.parsedFile,
    subtitles: mergeSubtitleTracks(stream, addonSubtitles),
    mediaInfo: mediaInfoIdentity(stream),
    videoHash: stream.videoHash,
    live: stream.type === 'live',
    extension: extensionFor(stream, formatted, extra),
  };
}

export function noticeRecordFrom(
  uuid: string,
  identity: string,
  label: string,
  extension: Pick<
    AiostreamsSourceExtension,
    'name' | 'description' | 'addon' | 'type' | 'externalUrl' | 'index'
  >
): MediaSourceRecord {
  return {
    msid: mediaSourceId(uuid, identity),
    url: '',
    container: 'mp4',
    label,
    subtitles: [],
    live: false,
    notice: true,
    extension: {
      ...extension,
      visualTags: [],
      audioTags: [],
      audioChannels: [],
      languages: [],
    },
  };
}

export function playableSources(
  sources: MediaSourceRecord[]
): MediaSourceRecord[] {
  return sources.filter((source) => !source.notice);
}

const STREAM_FLAGS = {
  IsForced: false,
  IsExternal: false,
  IsInterlaced: false,
  IsHearingImpaired: false,
  IsOriginal: false,
  SupportsExternalStream: false,
};

/* Jellyfin has no field for commentary, dubs or audio description, so the title carries them. */
function trackFlagLabels(track: MediaTrack): string[] {
  const title = track.title?.toLowerCase() ?? '';
  return [
    track.forced && 'Forced',
    track.hearingImpaired && 'Hearing Impaired',
    track.original && 'Original',
    track.dub && 'Dub',
    track.commentary && 'Commentary',
    track.visualImpaired && 'Audio Description',
  ].filter(
    (label): label is string => !!label && !title.includes(label.toLowerCase())
  );
}

function videoStream(
  pf: ParsedFile | undefined,
  bitrate: number | undefined
): JellyfinMediaStream {
  const resolution = pf?.resolution as Resolution | undefined;
  const size = resolution ? RESOLUTION_SIZE[resolution] : undefined;
  const encode = pf?.encode as Encode | undefined;
  const codec = encode ? ENCODE_CODEC[encode] : undefined;
  const tags = pf?.visualTags ?? [];
  const rangeType = videoRangeTypeOf(tags, pf?.dvProfile);
  const tenBit = rangeType !== 'SDR' || tags.includes('10bit');
  return {
    Type: 'Video',
    Index: 0,
    ...STREAM_FLAGS,
    Codec: codec,
    Width: size?.[0],
    Height: size?.[1],
    AspectRatio: size ? (size[0] / size[1] >= 1.7 ? '16:9' : '4:3') : undefined,
    IsDefault: true,
    IsTextSubtitleStream: false,
    VideoRange:
      rangeType === 'SDR' || rangeType === 'DOVIWithSDR' ? 'SDR' : 'HDR',
    VideoRangeType: rangeType,
    DvProfile: pf?.dvProfile,
    DvBlSignalCompatibilityId: pf?.dvCompatibilityId,
    BitDepth: tenBit ? 10 : 8,
    BitRate: bitrate,
    DisplayTitle:
      [
        resolution !== 'Unknown' ? resolution : undefined,
        encode !== 'Unknown' ? encode : undefined,
        rangeType !== 'SDR'
          ? rangeType
              .replace('DOVIWith', 'DOVI ')
              .replace('ELHDR10Plus', 'EL HDR10Plus')
          : undefined,
      ]
        .filter(Boolean)
        .join(' ') || 'Video',
  };
}

const NOT_A_TRACK = new Set([
  'Unknown',
  'Dual Audio',
  'Dubbed',
  'Multi',
  'Original',
]);

/**
 * Clients pick tracks by position: one unnamed track per confirmed language, as
 * a deduplicated list is never longer than the file's but its order is unknown.
 */
function placeholderLanguages(pf: ParsedFile | undefined, list?: string[]) {
  if (!pf?.mediaInfoQuality) return [];
  return (list ?? []).filter((l) => l && !NOT_A_TRACK.has(l));
}

function audioStreams(pf: ParsedFile | undefined): JellyfinMediaStream[] {
  if (pf?.audioTracks?.length) {
    return pf.audioTracks.map((track, i) => {
      const tags = track.tags ?? [];
      const format = tags[0] as AudioTag | undefined;
      const channelTag = track.channels as AudioChannels | undefined;
      return {
        Type: 'Audio',
        Index: i,
        ...STREAM_FLAGS,
        Codec: track.codec ?? (format ? AUDIO_CODEC[format] : undefined),
        Language: track.lang ? languageToIso6392(track.lang) : undefined,
        DisplayTitle:
          [
            track.lang,
            track.title,
            ...tags,
            channelTag,
            ...trackFlagLabels(track),
          ]
            .filter(Boolean)
            .join(' ') || 'Audio',
        Title: track.title,
        Channels: channelTag ? CHANNEL_COUNT[channelTag] : undefined,
        ChannelLayout: channelTag ? CHANNEL_LAYOUT[channelTag] : undefined,
        IsDefault: track.default ?? i === 0,
        IsHearingImpaired: track.hearingImpaired ?? false,
        IsOriginal: track.original ?? false,
        IsTextSubtitleStream: false,
      };
    });
  }

  const placeholders = placeholderLanguages(pf, pf?.languages);
  if (placeholders.length > 1) {
    return placeholders.map((_, i) => ({
      Type: 'Audio',
      Index: i,
      ...STREAM_FLAGS,
      DisplayTitle: `Audio ${i + 1}`,
      IsDefault: i === 0,
      IsTextSubtitleStream: false,
    }));
  }
  const languages = (pf?.languages ?? []).filter((l) => l && l !== 'Unknown');
  const audioTag = (pf?.audioTags ?? []).find((t) => t !== 'Unknown') as
    AudioTag | undefined;
  const codec = audioTag ? AUDIO_CODEC[audioTag] : undefined;
  const channelTag = (pf?.audioChannels ?? []).find((c) => c !== 'Unknown') as
    AudioChannels | undefined;
  const channels = channelTag ? CHANNEL_COUNT[channelTag] : undefined;
  const layout = channelTag ? CHANNEL_LAYOUT[channelTag] : undefined;
  return [
    {
      Type: 'Audio',
      Index: 0,
      ...STREAM_FLAGS,
      Codec: codec,
      Language:
        languages.length === 1 ? languageToIso6392(languages[0]) : undefined,
      DisplayTitle:
        [languages.join(', '), audioTag, channelTag]
          .filter(Boolean)
          .join(' ') || 'Audio',
      Channels: channels,
      ChannelLayout: layout,
      IsDefault: true,
      IsTextSubtitleStream: false,
    },
  ];
}

const IMAGE_SUBTITLE_CODEC = /pgs|dvd_?sub|dvb_?sub|vobsub|xsub/i;

function embeddedSubtitleStreams(
  pf: ParsedFile | undefined
): JellyfinMediaStream[] {
  const tracks =
    pf?.mediaInfoQuality === 'probe' ? (pf.subtitleTracks ?? []) : [];
  if (!tracks.length) {
    const languages = placeholderLanguages(pf, pf?.subtitles);
    const only = languages.length === 1 ? languages[0] : undefined;
    return languages.map((_, i) => ({
      Type: 'Subtitle',
      Index: i,
      ...STREAM_FLAGS,
      Language: only ? languageToIso6392(only) : undefined,
      DisplayTitle: only ?? `Subtitle ${i + 1}`,
      IsDefault: false,
      IsTextSubtitleStream: true,
      DeliveryMethod: 'Embed',
    }));
  }
  return tracks.map((track, i) => ({
    Type: 'Subtitle',
    Index: i,
    ...STREAM_FLAGS,
    Codec: track.codec,
    Language: track.lang ? languageToIso6392(track.lang) : undefined,
    DisplayTitle:
      [track.lang, track.title, ...trackFlagLabels(track)]
        .filter(Boolean)
        .join(' - ') || 'Subtitle',
    Title: track.title,
    IsDefault: track.default ?? false,
    IsForced: track.forced ?? false,
    IsHearingImpaired: track.hearingImpaired ?? false,
    IsTextSubtitleStream: !IMAGE_SUBTITLE_CODEC.test(track.codec ?? ''),
    DeliveryMethod: 'Embed',
  }));
}

/** Each row's stream index in the file, when a probe gave every one of them. */
function fileIndexes(
  pf: ParsedFile | undefined,
  audioRows: number,
  subtitleRows: number
): number[] | undefined {
  const audio = pf?.audioTracks ?? [];
  const subtitles =
    pf?.mediaInfoQuality === 'probe' ? (pf.subtitleTracks ?? []) : [];
  if (audio.length !== audioRows || subtitles.length !== subtitleRows) {
    return undefined;
  }
  const indexes = [
    pf?.videoIndex,
    ...[...audio, ...subtitles].map((t) => t.index),
  ];
  if (indexes.some((i) => i === undefined)) return undefined;
  return new Set(indexes).size === indexes.length
    ? (indexes as number[])
    : undefined;
}

/**
 * The file's own streams in its order, numbered by position: players match a
 * row to their track by its number or by its position among all of them.
 */
function embeddedStreams(
  pf: ParsedFile | undefined,
  bitrate: number | undefined
): JellyfinMediaStream[] {
  const audio = audioStreams(pf);
  const subtitles = embeddedSubtitleStreams(pf);
  const rows = [videoStream(pf, bitrate), ...audio, ...subtitles];
  const indexes = fileIndexes(pf, audio.length, subtitles.length);
  const ordered = indexes
    ? rows
        .map((row, i) => ({ row, at: indexes[i] }))
        .sort((a, b) => a.at - b.at)
        .map(({ row }) => row)
    : rows;
  return ordered.map((row, i) => ({ ...row, Index: i }));
}

function externalSubtitleTitle(
  sub: SubtitleTrack,
  language: string | undefined
): string {
  const { title } = sub;
  const named =
    !!language && !!title?.toLowerCase().includes(language.toLowerCase());
  return [
    named ? undefined : (language ?? (title ? undefined : 'Unknown')),
    title ?? 'External',
    ...trackFlagLabels(sub),
  ]
    .filter(Boolean)
    .join(' - ');
}

export interface MediaSourceBuildOptions {
  /** Id to emit; the first source of an item uses the item id. */
  id: string;
  /** Delivery format for one track, given the format it is served in upstream. */
  subtitleFormat: (sourceExtension: string) => SubtitleFormat;
  /** Server-relative delivery URL; {@link externalSubtitleFor} reads `index` back. */
  subtitleUrl: (index: number, format: SubtitleFormat) => string;
  /** The client's own token, as players fetch subtitles without its headers. */
  subtitleToken?: string;
  playSessionId?: string;
  /** `File` sends the client through the server's stream route, not `Path`. */
  protocol?: 'Http' | 'File';
  runtimeMs?: number;
  includeExtension: boolean;
  hasSegments?: boolean;
  /** Where a notice source points, having nothing of its own. */
  noticePath?: string;
  /** The user's choices, which pick the tracks a version starts with. */
  tracks?: TrackPreferences;
  /** The user's subtitle languages, for a client that reads a region's tag. */
  subtitleLanguages?: string[];
  originalLanguage?: string;
  /** Only these top-level fields, lowercased; every field when absent. */
  fields?: ReadonlySet<string>;
}

function onlyFields<T extends object>(
  source: T,
  fields?: ReadonlySet<string>
): T {
  if (!fields) return source;
  return Object.fromEntries(
    Object.entries(source).filter(([key]) => fields.has(key.toLowerCase()))
  ) as T;
}

/**
 * Subtitle URLs name an external track by its position among them, past any
 * stream index, so a URL from an earlier list still names the same track once
 * a probe adds embedded ones. Lower indexes are MediaStream indexes.
 */
const EXTERNAL_SUBTITLE_URL_BASE = 1000;

export function externalSubtitleFor(
  record: MediaSourceRecord,
  urlIndex: number
): SubtitleTrack | undefined {
  const position =
    urlIndex >= EXTERNAL_SUBTITLE_URL_BASE
      ? urlIndex - EXTERNAL_SUBTITLE_URL_BASE
      : urlIndex - embeddedStreams(record.parsedFile, record.bitrate).length;
  return record.subtitles[position];
}

/**
 * The tag the user lists a region under, such as `pt-BR`: ISO 639-2 has one code
 * for it and its language, which would pass for the language they list apart.
 */
function regionTag(
  name: string | undefined,
  listed: string[] | undefined
): string | undefined {
  if (!name) return undefined;
  return listed?.find((l) => {
    const [language, region] = l.split('-');
    // Most regions are read as their language, so they name none apart.
    return region && tagLanguage(l) === name && tagLanguage(language) !== name;
  });
}

export function buildMediaStreams(
  record: MediaSourceRecord,
  opts: Pick<
    MediaSourceBuildOptions,
    | 'subtitleFormat'
    | 'subtitleUrl'
    | 'subtitleToken'
    | 'playSessionId'
    | 'subtitleLanguages'
  >
): JellyfinMediaStream[] {
  const query = [
    opts.subtitleToken && `ApiKey=${encodeURIComponent(opts.subtitleToken)}`,
    opts.playSessionId && `PlaySessionId=${opts.playSessionId}`,
  ]
    .filter(Boolean)
    .join('&');
  const streams = embeddedStreams(record.parsedFile, record.bitrate);
  const externalStart = streams.length;
  record.subtitles.forEach((sub, i) => {
    const index = externalStart + i;
    const format = opts.subtitleFormat(subtitleExtensionOf(sub.url));
    const url = opts.subtitleUrl(EXTERNAL_SUBTITLE_URL_BASE + i, format);
    const language = subtitleLanguage(sub.lang);
    streams.push({
      Type: 'Subtitle',
      Index: index,
      ...STREAM_FLAGS,
      IsExternal: true,
      SupportsExternalStream: true,
      Codec: subtitleCodecFor(format),
      Language:
        regionTag(language.name, opts.subtitleLanguages) ?? language.code,
      DisplayTitle: externalSubtitleTitle(sub, language.name),
      Title: sub.title,
      IsDefault: false,
      IsForced: sub.forced ?? false,
      IsHearingImpaired: sub.hearingImpaired ?? false,
      IsTextSubtitleStream: true,
      DeliveryMethod: 'External',
      DeliveryUrl: query ? `${url}?${query}` : url,
      IsExternalUrl: false,
      // No token here: clients read the format off its end.
      Path: url,
    });
  });
  return streams;
}

const SOURCE_FLAGS = {
  ReadAtNativeFramerate: false,
  IgnoreDts: false,
  IgnoreIndex: false,
  GenPtsInput: false,
  SupportsTranscoding: false,
  SupportsDirectStream: false,
  SupportsDirectPlay: true,
  UseMostCompatibleTranscodingProfile: false,
  RequiresOpening: false,
  RequiresClosing: false,
  RequiresLooping: false,
  SupportsProbing: false,
  VideoType: 'VideoFile',
  MediaAttachments: [] as never[],
  Formats: [] as never[],
  RequiredHttpHeaders: {},
  TranscodingSubProtocol: 'http',
  DefaultSubtitleStreamIndex: -1,
  HasSegments: false,
};

export function buildMediaSource(
  record: MediaSourceRecord,
  opts: MediaSourceBuildOptions
): JellyfinMediaSource {
  if (record.notice) {
    const notice = placeholderMediaSource(
      opts.id,
      record.label,
      opts.noticePath ?? ''
    );
    if (opts.includeExtension) notice.aiostreams = record.extension;
    return onlyFields(notice, opts.fields);
  }
  const wants = (field: string) => !opts.fields || opts.fields.has(field);
  const mediaStreams =
    wants('mediastreams') ||
    wants('defaultaudiostreamindex') ||
    wants('defaultsubtitlestreamindex')
      ? buildMediaStreams(record, opts)
      : [];
  const audioIndex = mediaStreams.findIndex((s) => s.Type === 'Audio');
  const defaults = opts.tracks
    ? defaultTrackIndexes(mediaStreams, opts.tracks, opts.originalLanguage)
    : { audio: audioIndex >= 0 ? audioIndex : undefined, subtitle: -1 };
  const durationMs = record.live
    ? undefined
    : record.durationMs || opts.runtimeMs;
  const source: JellyfinMediaSource = {
    Protocol: opts.protocol ?? 'Http',
    Id: opts.id,
    Path: record.url,
    Type: 'Default',
    Container: record.container,
    Size: record.size,
    Name: record.label,
    IsRemote: true,
    ETag: record.msid,
    RunTimeTicks: durationMs ? msToTicks(durationMs) : undefined,
    IsInfiniteStream: record.live,
    ...SOURCE_FLAGS,
    RequiredHttpHeaders: record.requestHeaders ?? {},
    HasSegments: opts.hasSegments ?? false,
    MediaStreams: mediaStreams,
    Bitrate: record.bitrate,
    DefaultAudioStreamIndex: defaults.audio,
    DefaultSubtitleStreamIndex: defaults.subtitle,
  };
  if (opts.includeExtension)
    source.aiostreams = { ...record.extension, id: record.msid };
  return onlyFields(source, opts.fields);
}

/** A list row carrying one source offers no version picker; detail replaces these with the resolved list. */
export function listPlaceholderSources(
  itemId: string,
  markerId: string,
  name: string,
  path: string
): JellyfinMediaSource[] {
  const stub = (id: string, label: string): JellyfinMediaSource => ({
    Protocol: 'Http',
    Id: id,
    ETag: id,
    Path: path,
    Type: 'Placeholder',
    Name: label,
    IsRemote: true,
    IsInfiniteStream: false,
    SupportsDirectPlay: true,
    SupportsDirectStream: false,
    SupportsTranscoding: false,
    MediaStreams: [],
    Formats: [],
  });
  return [stub(itemId, name), stub(markerId, 'Load versions')];
}

/** Shown when nothing is playable, so clients never see an empty list. */
export function placeholderMediaSource(
  id: string,
  name: string,
  path: string
): JellyfinMediaSource {
  return {
    Protocol: 'Http',
    Id: id,
    Path: path,
    Type: 'Placeholder',
    Container: 'mp4',
    Name: name,
    IsRemote: true,
    ETag: id,
    IsInfiniteStream: false,
    ...SOURCE_FLAGS,
    MediaStreams: [
      {
        Type: 'Video',
        Index: 0,
        ...STREAM_FLAGS,
        Codec: 'h264',
        IsDefault: true,
        IsTextSubtitleStream: false,
        DisplayTitle: name,
      },
    ],
  };
}
