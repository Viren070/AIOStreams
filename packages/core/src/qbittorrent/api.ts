/**
 * qBittorrent's Web API (v2) as both sides here speak it: the client for a
 * user's own qBittorrent, and the API the arrs use AIOStreams through.
 *
 * Reference: https://github.com/qbittorrent/qBittorrent/wiki/WebUI-API-(qBittorrent-5.0)
 */

export type TorrentState =
  | 'error'
  | 'missingFiles'
  | 'uploading'
  | 'pausedUP'
  | 'stoppedUP'
  | 'queuedUP'
  | 'stalledUP'
  | 'checkingUP'
  | 'forcedUP'
  | 'allocating'
  | 'downloading'
  | 'metaDL'
  | 'forcedMetaDL'
  | 'pausedDL'
  | 'stoppedDL'
  | 'queuedDL'
  | 'stalledDL'
  | 'checkingDL'
  | 'forcedDL'
  | 'checkingResumeData'
  | 'moving'
  | 'unknown';

/** An entry of `torrents/info`. */
export interface TorrentInfo {
  hash: string;
  infohash_v1: string;
  infohash_v2: string;
  name: string;
  magnet_uri: string;
  size: number;
  total_size: number;
  progress: number;
  completed: number;
  amount_left: number;
  downloaded: number;
  uploaded: number;
  ratio: number;
  dlspeed: number;
  upspeed: number;
  eta: number;
  state: TorrentState;
  category: string;
  /** Comma-separated. */
  tags: string;
  save_path: string;
  content_path: string;
  /** Where an incomplete torrent's files are while one is set. */
  download_path: string;
  added_on: number;
  completion_on: number;
  last_activity: number;
  seeding_time: number;
  time_active: number;
  ratio_limit: number;
  seeding_time_limit: number;
  inactive_seeding_time_limit: number;
  max_ratio: number;
  max_seeding_time: number;
  num_seeds: number;
  num_leechs: number;
  /** Seeds in the swarm, as its trackers last said. */
  num_complete: number;
  num_incomplete: number;
  availability: number;
  /** From API 2.11. */
  private?: boolean;
  priority: number;
  dl_limit: number;
  up_limit: number;
  seq_dl: boolean;
  f_l_piece_prio: boolean;
  force_start: boolean;
  super_seeding: boolean;
  auto_tmm: boolean;
  tracker: string;
}

/** 0 skips a file. */
export type FilePriority = 0 | 1 | 6 | 7;

/** An entry of `torrents/files`; padding files are left out from 4.4. */
export interface TorrentFile {
  index: number;
  /** Relative to the torrent's save path, its folder included. */
  name: string;
  size: number;
  progress: number;
  priority: FilePriority;
  is_seed?: boolean;
  /** The first and last piece it touches. */
  piece_range?: [number, number];
  availability: number;
}

/** `torrents/properties`. */
export interface TorrentProperties {
  save_path: string;
  piece_size: number;
  pieces_num: number;
  pieces_have: number;
  total_size: number;
  is_private?: boolean;
}

/** `torrents/add`'s answer on newer versions; older ones say `Ok.` or `Fails.`. */
export interface AddResult {
  success_count: number;
  failure_count: number;
  pending_count: number;
  added_torrent_ids: string[];
}

/** The parts of `app/preferences` read here. */
export interface Preferences {
  save_path: string;
  listen_port?: number;
  temp_path_enabled?: boolean;
  temp_path?: string;
}

/** API versions from which `torrents/stop` and `torrents/start` replace pause and resume. */
export const STOP_START_FROM = [2, 11] as const;
