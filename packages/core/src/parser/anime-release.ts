import type { ParsedResult } from '@aiostreams/release-parser';
import { decodeReleaseName } from './title.js';
import { aliasKey, releaseTitleMatcher } from './recovery-title.js';
import { technicalReleaseTag } from './release-tags.js';

/** Metadata is used to identify the title, never to invent an episode number. */
export interface AnimeReleaseMetadata {
  isAnime?: boolean;
  titles?: string[];
  episode?: number;
  absoluteEpisode?: number;
  relativeAbsoluteEpisode?: number;
}

const animeTechnicalTag = `${technicalReleaseTag}|Chap(?:ters?)?`;
const technicalBlock = String.raw`\((?:${animeTechnicalTag})(?:[ ._]+(?:${animeTechnicalTag}))*\)`;
const suffix = String.raw`(?:(?:[ ._]+|(?<=\]|\)))(?:\[?(?:360|480|540|576|720|1080|1440|2160)p\]?|\[[a-fA-F0-9]{8}\]|${technicalBlock}))*`;

/**
 * Recover a bare absolute episode after an exact anime title. This deliberately
 * accepts only a small release grammar, not arbitrary text before/after a title.
 * Bracketed groups are generic; unbracketed groups must use a Subs/Raw(s) label.
 * Never modify the shared parser cache or override conflicting numbering/date data.
 */
export function recoverAnimeRelease(
  name: string,
  parsed: ParsedResult,
  metadata?: AnimeReleaseMetadata
): ParsedResult {
  if (
    !metadata?.isAnime ||
    !metadata.titles?.length ||
    !(metadata.episode || metadata.absoluteEpisode) ||
    parsed.seasons?.length ||
    parsed.volumes?.length ||
    parsed.year ||
    parsed.date
  )
    return parsed;

  const basename = decodeReleaseName(name.split(/[\\/]/).pop() ?? name);
  // A non-video extension, range, movie label, volume or subtitle cannot match.
  const stem = basename.replace(/\.(?:mkv|mp4|avi|webm|m4v|ogm)$/i, '');
  const prefix =
    '(?:\\[([A-Za-z][A-Za-z0-9_-]{0,39})\\][ ._]*|([A-Za-z][A-Za-z0-9_-]{1,35}(?:Subs|Raws?))[ ._]+)?';
  const matchTitle = releaseTitleMatcher(
    stem,
    prefix,
    String.raw`[ ._]+(?:-[ ._]+)?(\d{1,4})(?:v[1-9]\d?)?${suffix}`
  );
  const candidates: ParsedResult[] = [];
  for (const title of new Set(metadata.titles)) {
    const match = matchTitle(title);
    if (!match) continue;
    // A complete known title outranks an alias followed by a bare number.
    const numberedTitle = aliasKey(`${title} ${match.episode}`);
    if (metadata.titles.some((alias) => aliasKey(alias) === numberedTitle)) {
      return parsed;
    }
    const episode = Number(match.episode);
    if (
      parsed.episodes?.length &&
      (parsed.episodes.length !== 1 || parsed.episodes[0] !== episode)
    )
      continue;
    // Year-shaped numbers remain ambiguous even when the base parser missed one.
    if (episode < 1 || (episode >= 1900 && episode <= 2099)) continue;
    candidates.push({
      ...parsed,
      title,
      episodes: [episode],
      group: match.group || parsed.group,
    });
  }
  if (!candidates.length) return parsed;
  const first = candidates[0];
  if (
    candidates.some(
      (candidate) =>
        aliasKey(candidate.title) !== aliasKey(first.title) ||
        candidate.episodes?.[0] !== first.episodes?.[0]
    )
  )
    return parsed;
  return first;
}

/** Bare recovered numbers are absolute/entry-relative, not TV season-relative. */
export function isRecoveredAnimeEpisodeWrong(
  parsed: ParsedResult,
  metadata: AnimeReleaseMetadata
): boolean {
  const absolute = [
    metadata.absoluteEpisode,
    metadata.relativeAbsoluteEpisode,
  ].filter((value): value is number => !!value);
  const expected = absolute.length ? absolute : [metadata.episode];
  return (
    !!parsed.episodes?.length &&
    !parsed.episodes.some((episode) => expected.includes(episode))
  );
}
