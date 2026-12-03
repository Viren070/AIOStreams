/** What a release's files are, as Node needs to know for its rows. */

const VIDEO_EXT = new Set([
  'mkv',
  'mp4',
  'm4v',
  'avi',
  'wmv',
  'mov',
  'ts',
  'm2ts',
  'flv',
  'webm',
  'mpg',
  'mpeg',
  'vob',
  'ogv',
  'mka',
]);
const AUDIO_EXT = new Set([
  'mp3',
  'm4a',
  'm4b',
  'flac',
  'ogg',
  'oga',
  'opus',
  'aac',
  'wma',
  'wav',
  'aiff',
  'aif',
]);
const FORMAT_EXT: Record<string, string> = {
  matroska: 'mkv',
  mpegts: 'ts',
  iso: 'iso',
};

/** Share of the whole release below which a sample-named video is ineligible. */
const SAMPLE_MAX_SHARE = 0.05;

export function isMediaCategory(category: string | undefined): boolean {
  return category === 'video' || category === 'audio';
}

/** Conventional extension for a detected container format. */
export function extensionForFormat(format?: string): string | undefined {
  if (!format) return undefined;
  const mapped = FORMAT_EXT[format];
  if (mapped) return mapped;
  return VIDEO_EXT.has(format) || AUDIO_EXT.has(format) ? format : undefined;
}

/** Whether a video's name/path marks it as a sample/preview/proof clip. */
function isSampleName(name: string | undefined): boolean {
  if (!name) return false;
  return /(^|[\\/._\-\s])(sample|proof)([\\/._\-\s]|$)/i.test(name);
}

/**
 * A sample file may stand in as the playback target only when it is of
 * meaningful size relative to the WHOLE release (at least
 * {@link SAMPLE_MAX_SHARE} of the summed file sizes); otherwise selecting it
 * would "successfully" play a 30-second clip in place of a missing/broken main
 * feature. The denominator is deliberately the release total, not the largest
 * single file: split releases (one ~1GB part per file) make any sample look
 * large next to one part.
 */
export function isEligibleTarget(
  name: string | undefined,
  size: number,
  releaseSize: number
): boolean {
  if (!isSampleName(name)) return true;
  return releaseSize > 0 && size >= releaseSize * SAMPLE_MAX_SHARE;
}
