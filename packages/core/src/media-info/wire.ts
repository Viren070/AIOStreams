import type { MediaInfo } from '../utils/media-info.js';
import type {
  AudioTrack,
  MediaInfoRecord,
  SubtitleTrack,
  VideoTrack,
} from './record.js';

const DV_BASE_LAYER: Record<number, string> = {
  1: 'hdr10',
  2: 'sdr',
  4: 'hlg',
  6: 'hdr10',
};

function hdrTags(track: VideoTrack): string[] {
  if (track.hdr) return track.hdr.map((tag) => tag.toLowerCase());
  const tags = (track.dvProfile ?? 0) > 0 ? ['dv'] : [];
  // profile 5 has no base layer a player without Dolby Vision can show
  if (track.dvProfile === 5) return tags;
  const base =
    tags.length && track.dvCompatibilityId !== undefined
      ? DV_BASE_LAYER[track.dvCompatibilityId]
      : undefined;
  if (track.hdr10Plus) tags.push('hdr10+');
  else if (base) tags.push(base);
  else if (track.colorTransfer === 'smpte2084') tags.push('hdr10');
  else if (track.colorTransfer === 'arib-std-b67') tags.push('hlg');
  return tags;
}

/** The shape `parseMediaInfo` reads. */
export function toWireMediaInfo(record: MediaInfoRecord): MediaInfo {
  const tracks = [...record.tracks].sort((a, b) => a.index - b.index);
  const video = tracks.find((t): t is VideoTrack => t.type === 'video');
  const audio = tracks.filter((t): t is AudioTrack => t.type === 'audio');
  const subtitles = tracks.filter(
    (t): t is SubtitleTrack => t.type === 'subtitle'
  );
  return {
    video: video
      ? {
          index: video.index,
          codec: video.codec,
          w: video.width,
          h: video.height,
          hdr: hdrTags(video),
          bit_depth: video.bitDepth,
          dv_profile: video.dvProfile,
          dv_compatibility_id: video.dvCompatibilityId,
          dv_level: video.dvLevel,
        }
      : undefined,
    audio: audio.map((t) => ({
      index: t.index,
      codec: t.codec,
      profile: t.profile,
      lang: t.language,
      title: t.title,
      ch_layout: t.channelLayout,
      ch: t.channels,
      br: t.bitrate,
      sample_rate: t.sampleRate,
      default: t.default,
      commentary: t.commentary,
      dub: t.dub,
      original: t.original,
      hearing_impaired: t.hearingImpaired,
      visual_impaired: t.visualImpaired,
    })),
    subtitle: subtitles.map((t) => ({
      index: t.index,
      codec: t.codec,
      lang: t.language,
      title: t.title,
      default: t.default,
      forced: t.forced,
      hearing_impaired: t.hearingImpaired,
    })),
    format: {
      n: record.container ?? '',
      dur: (record.duration ?? 0) * 1_000_000_000,
      s: record.size ?? 0,
      br: record.bitrate ?? 0,
    },
    has_chapters: record.chapters,
  };
}
