import { baseline } from './0001_baseline.js';
import { settings } from './0002_settings.js';
import { analytics } from './0003_analytics.js';
import { userIndexes } from './0004_user_indexes.js';
import { analyticsV2 } from './0005_analytics_v2.js';
import { analyticsIp } from './0006_analytics_ip.js';
import { usenet } from './0007_usenet.js';
import { usenetMetrics } from './0008_usenet_metrics.js';
import { usenetLibraryExt } from './0009_usenet_library_ext.js';
import { usenetLibraryPassword } from './0010_usenet_library_password.js';
import { usenetSpeed } from './0011_usenet_speed.js';
import { usenetLibraryAliases } from './0012_usenet_library_aliases.js';
import { releaseBlocklist } from './0013_release_blocklist.js';
import { releaseBlocklistPublish } from './0014_release_blocklist_publish.js';
import { usenetLatency } from './0015_usenet_latency.js';
import { usenetIndexerMetrics } from './0016_usenet_indexer_metrics.js';
import { streamSessions } from './0017_stream_sessions.js';
import { taskState } from './0018_task_state.js';
import { configProfiles } from './0019_config_profiles.js';
import { animeDatabase } from './0020_anime_database.js';
import { analyticsIndexes } from './0021_analytics_indexes.js';
import { animeBuildSources } from './0022_anime_build_sources.js';
import { linkedAccounts } from './0023_linked_accounts.js';
import { community } from './0024_community.js';
import { configSessions } from './0025_config_sessions.js';
import { usenetLibraryArr } from './0026_usenet_library_arr.js';
import { usenetUndecodable } from './0027_usenet_undecodable.js';
import { watchState } from './0028_watch_state.js';
import { playbackHandoff } from './0029_playback_handoff.js';
import { watchStateRebuild } from './0030_watch_state_rebuild.js';
import { watchStateScale } from './0031_watch_state_scale.js';
import { watchStateMatchKey } from './0032_watch_state_match_key.js';
import { watchDeliveryLanes } from './0033_watch_delivery_lanes.js';
import { watchSinkLane } from './0034_watch_sink_lane.js';
import { watchStateWatchlist } from './0035_watch_state_watchlist.js';
import { watchSessionDevice } from './0036_watch_session_device.js';
import { watchSinkRetired } from './0037_watch_sink_retired.js';
import { watchSessionUser } from './0038_watch_session_user.js';
import { watchStateDropped } from './0039_watch_state_dropped.js';
import { watchStateRating } from './0040_watch_state_rating.js';
import { indexTrim } from './0041_index_trim.js';
import { watchAirTimes } from './0042_watch_air_times.js';
import { mediaInfo } from './0043_media_info.js';
import { mediaInfoProbes } from './0044_media_info_probes.js';
import { mediaInfoSources } from './0045_media_info_sources.js';
import { jellyfinUserAddresses } from './0046_jellyfin_user_addresses.js';
import { appReports } from './0047_app_reports.js';
import { watchSessionTracks } from './0048_watch_session_tracks.js';
import { jellyfinPlaylists } from './0049_jellyfin_playlists.js';
import { watchSessionLive } from './0050_watch_session_live.js';
import { torrentLibrary } from './0051_torrent_library.js';
import { torrentLibraryDownloads } from './0053_torrent_library_downloads.js';
import { usenetLibraryEpochMs } from './0054_usenet_library_epoch_ms.js';
import { torrentMetrics } from './0055_torrent_metrics.js';
import { libraryProtected } from './0056_library_protected.js';
import { usenetLibraryRebuilds } from './0057_usenet_library_rebuilds.js';
import { dropCommunity } from './0058_drop_community.js';
import { mediaInfoProbed } from './0059_media_info_probed.js';
import { watchSessionActiveAt } from './0060_watch_session_active_at.js';
import type { Migration } from './types.js';

export const MIGRATIONS: readonly Migration[] = [
  baseline,
  settings,
  analytics,
  userIndexes,
  analyticsV2,
  analyticsIp,
  usenet,
  usenetMetrics,
  usenetLibraryExt,
  usenetLibraryPassword,
  usenetSpeed,
  usenetLibraryAliases,
  releaseBlocklist,
  releaseBlocklistPublish,
  usenetLatency,
  usenetIndexerMetrics,
  streamSessions,
  taskState,
  configProfiles,
  animeDatabase,
  analyticsIndexes,
  animeBuildSources,
  linkedAccounts,
  community,
  configSessions,
  usenetLibraryArr,
  usenetUndecodable,
  watchState,
  playbackHandoff,
  watchStateRebuild,
  watchStateScale,
  watchStateMatchKey,
  watchDeliveryLanes,
  watchSinkLane,
  watchStateWatchlist,
  watchSessionDevice,
  watchSinkRetired,
  watchSessionUser,
  watchStateDropped,
  watchStateRating,
  indexTrim,
  watchAirTimes,
  mediaInfo,
  mediaInfoProbes,
  mediaInfoSources,
  jellyfinUserAddresses,
  appReports,
  watchSessionTracks,
  jellyfinPlaylists,
  watchSessionLive,
  torrentLibrary,
  torrentLibraryDownloads,
  usenetLibraryEpochMs,
  torrentMetrics,
  libraryProtected,
  usenetLibraryRebuilds,
  dropCommunity,
  mediaInfoProbed,
  watchSessionActiveAt,
];

export type { Migration } from './types.js';
