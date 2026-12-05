import type { ParsedFile } from '../db/schemas.js';
import type { TitleMetadata } from '../debrid/base.js';
import type { MediaInfoIdentity } from '../media-info/lookup.js';

/**
 * What a Jellyfin item id stands for. `t` is always the Stremio type used
 * for meta requests; `i` the meta id; `v` the exact video id for episodes.
 */
export type JellyfinDescriptor =
  | { k: 'view'; t: string; c: string }
  | { k: 'genre'; t: string; c: string; g: string }
  | { k: 'movie'; t: string; i: string; p?: string }
  | { k: 'series'; t: string; i: string }
  | { k: 'boxset'; t: string; i: string }
  /** One source of a collection, or without `c` its listed titles. */
  | { k: 'part'; t: string; i: string; st?: string; c?: string; g?: string }
  | { k: 'season'; t: string; i: string; s: number }
  | { k: 'episode'; t: string; i: string; s: number; e: number; v: string }
  | { k: 'person'; n: string; i?: string }
  | { k: 'source'; h: string }
  | { k: 'livetv' }
  /** A channel's programme by its start, in epoch milliseconds. */
  | { k: 'program'; t: string; i: string; at: number };

export type ProgramDescriptor = Extract<JellyfinDescriptor, { k: 'program' }>;

export type PersonDescriptor = Extract<JellyfinDescriptor, { k: 'person' }>;

export type ContentDescriptor = Extract<
  JellyfinDescriptor,
  { k: 'movie' | 'series' | 'boxset' | 'season' | 'episode' }
>;

export interface SubtitleTrack {
  id: string;
  url: string;
  lang: string;
  source: 'stream' | 'addon';
  title?: string;
  forced?: boolean;
  hearingImpaired?: boolean;
}

/** Additive extension object for AIOStreams-aware clients. */
export interface AiostreamsSourceExtension {
  name: string;
  description: string;
  addon: string;
  service?: string;
  /** Opaque, and the same from every addon that lists the file. */
  release?: string;
  cached?: boolean;
  proxied?: boolean;
  resolution?: string;
  quality?: string;
  encode?: string;
  visualTags: string[];
  audioTags: string[];
  audioChannels: string[];
  languages: string[];
  size?: number;
  seeders?: number;
  age?: number;
  releaseGroup?: string;
  indexer?: string;
  mediaInfoQuality?: string;
  filename?: string;
  folderName?: string;
  editions?: string[];
  /** The expressions and regexes it matched, named as the formatter names them. */
  seMatched?: string;
  rseMatched?: string[];
  regexMatched?: string;
  rankedRegexMatched?: string[];
  seadex?: 'best' | 'alt';
  externalUrl?: string;
  /** A YouTube video, which the client opens itself. */
  ytId?: string;
  /** A torrent, which the client streams itself. */
  torrent?: { infoHash: string; fileIdx?: number; sources?: string[] };
  /** A usenet release, which the client streams itself from these servers. */
  usenet?: { nzbUrl: string; servers: string[] };
  type: string;
  /** Stremio's: the next episode's version with the same group plays on. */
  bingeGroup?: string;
  /** The version's own id, as the first version's `Id` is the item's. Set when sent. */
  id?: string;
  /** Its place in the stream list, as notices are sent last. */
  index?: number;
}

export interface MediaSourceRecord {
  msid: string;
  url: string;
  requestHeaders?: Record<string, string>;
  filename?: string;
  container: string;
  /** `container` is a fallback for clients, as nothing named one. */
  containerGuessed?: boolean;
  size?: number;
  bitrate?: number;
  durationMs?: number;
  label: string;
  parsedFile?: ParsedFile;
  subtitles: SubtitleTrack[];
  subtitlesEnriched?: boolean;
  mediaInfo?: MediaInfoIdentity;
  videoHash?: string;
  live: boolean;
  /** Carries text only: an addon notice, a pipeline error or a statistic. */
  notice?: boolean;
  /** Offered only to clients that support it. */
  needs?: keyof PlaySupport;
  extension: AiostreamsSourceExtension;
}

/** What a client can play beyond a plain URL, as it says in PlaybackInfo. */
export interface PlaySupport {
  /** Sends a version's `RequiredHttpHeaders`. */
  headers?: boolean;
  youtube?: boolean;
  torrent?: boolean;
  usenet?: boolean;
}

export interface PlaybackMemo {
  uuid: string;
  encryptedPassword: string;
  itemId: string;
  descriptor: ContentDescriptor;
  /** Stremio type and id used for the stream request. */
  type: string;
  videoId: string;
  psid: string;
  sources: MediaSourceRecord[];
  /** How many versions past the version limit the run found. */
  more?: number;
  addonSubtitles: SubtitleTrack[];
  /** The requested title, for its original language and a pack's probed files. */
  titleMetadata?: TitleMetadata;
  runtimeMs?: number;
  createdAt: number;
}

export interface MemoPointer {
  uuid: string;
  encryptedPassword: string;
  itemId: string;
  profile?: string;
  /** Only on the pointers to a play session. */
  scope?: string;
  /** The version that session's device profile put first. */
  msid?: string;
}

export type ImageKind = 'Primary' | 'Backdrop' | 'Logo' | 'Thumb';
export type ItemImages = Partial<Record<ImageKind, string>>;

export interface UserItemDataDto {
  PlaybackPositionTicks: number;
  PlayCount: number;
  IsFavorite: boolean;
  Likes?: boolean;
  /** 0 to 10. */
  Rating?: number;
  Played: boolean;
  LastPlayedDate?: string;
  PlayedPercentage?: number;
  UnplayedItemCount?: number;
  Key: string;
  ItemId: string;
}

export interface QueryResult<T> {
  Items: T[];
  TotalRecordCount: number;
  StartIndex: number;
}

/** Only the fields we populate; everything else stays absent. */
export interface JellyfinItem {
  Id: string;
  Name: string;
  ServerId: string;
  Type: string;
  IsFolder: boolean;
  [key: string]: unknown;
}

export interface JellyfinMediaStream {
  Index: number;
  Type: 'Video' | 'Audio' | 'Subtitle';
  [key: string]: unknown;
}

export interface JellyfinMediaSource {
  Id: string;
  Name: string;
  Path: string;
  Protocol: string;
  MediaStreams: JellyfinMediaStream[];
  [key: string]: unknown;
}

export interface DirectPlayProfile {
  Type?: string;
  Container?: string;
  VideoCodec?: string;
  AudioCodec?: string;
}

export interface DeviceProfile {
  DirectPlayProfiles?: DirectPlayProfile[];
  SubtitleProfiles?: { Format?: string; Method?: string }[];
  [key: string]: unknown;
}
