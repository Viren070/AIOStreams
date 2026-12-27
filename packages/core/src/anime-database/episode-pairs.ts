import { normaliseTitle } from '../parser/utils.js';

/**
 * Interpret a second label for one episode without adding it to the shared
 * parser's episode array. Undefined retains the existing matching rules.
 */
export function matchAnimeAbsolute(
  name: string | undefined,
  parsed: {
    title?: string;
    seasons?: number[];
    episodes?: number[];
    date?: string | null;
  },
  expected: number | undefined,
  titles?: string[]
): boolean | undefined {
  if (
    !expected ||
    !Number.isSafeInteger(expected) ||
    !name ||
    parsed.date ||
    parsed.seasons?.length !== 1 ||
    parsed.episodes?.length !== 1
  )
    return undefined;
  const base = name.slice(
    Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1
  );
  const labels = [
    ...base.matchAll(/(?<![a-z0-9])S(\d{1,3})[ ._-]*E(\d{1,4})(?!\d)/gi),
  ];
  if (labels.length !== 1) return undefined;
  const [label] = labels;
  if (
    !Number(label[1]) ||
    !Number(label[2]) ||
    Number(label[1]) !== parsed.seasons[0] ||
    Number(label[2]) !== parsed.episodes[0]
  )
    return undefined;
  const tail = base.slice(label.index! + label[0].length);
  const wrapped = /^[ ._]*(?:\((\d{2,4})\)|\[(\d{2,4})\])(?=$|[ ._[(])/.exec(
    tail
  );
  const match = wrapped || /^[ ._]+(\d{2,4})(?!\d)/.exec(tail);
  if (!match) return undefined;
  const text = match[1] ?? match[2];
  const short = text.length === 2;
  const suffix = tail.slice(match[0].length);
  // Two-digit tags are ambiguous even in brackets. Require a technical
  // suffix, extension or end of name, just as for bare longer numbers.
  if (
    (!wrapped || short) &&
    !/^(?:$|\.(?:mkv|mp4|avi|m4v|ts|webm)$|[ ._]+[([]?(?:\d{3,4}[pi]|web|blu-?ray|bdrip|dvdrip|hevc|x26[45]|av1)\b)/i.test(
      suffix
    )
  )
    return undefined;
  const absolute = Number(text);
  if (
    !absolute ||
    absolute < Number(label[2]) ||
    (absolute >= 1900 && absolute <= 2099) ||
    /^(?:240|360|480|540|576|720|1080|1440|2160|4320)$/.test(text)
  )
    return undefined;
  const title = normaliseTitle(parsed.title ?? '');
  // A short label is only useful for a named later-season release with
  // a positive offset. Do not turn S01 labels or repeats into mismatches.
  if (
    short &&
    (parsed.seasons[0] === 1 || absolute === parsed.episodes[0] || !title)
  )
    return undefined;
  // A second numeric tag or another explicit episode makes this ambiguous.
  const tags = suffix.replace(/\b[HX][ ._]26[45]\b/gi, '');
  const competingTag = short
    ? /(?:^|[^a-z0-9])(?:EP?\d+|\d{1,2}x\d{1,3}|\d{2,4})(?:v\d+)?(?![a-z0-9])/i
    : /(?:^|[ ._\[(])(?:E\d+|\d{3,4})(?=$|[ ._\])])/i;
  // Split bit depths and frame rates can themselves contain two digits.
  const remaining = short
    ? tags.replace(
        /\b(?:(?:8|10|12)[ ._-]?bits?|\d{2}(?:\.\d+)?[ ._-]?fps)\b/gi,
        ''
      )
    : tags;
  if (competingTag.test(remaining)) return undefined;
  if (absolute !== expected) return false;
  // Matching the number alone cannot establish a different show's identity.
  if (title && !titles?.some((t) => normaliseTitle(t) === title))
    return undefined;
  return true;
}

/**
 * Some releases label one episode as S17E34-400 (season episode + absolute
 * episode). The title parser expands this to a range. Only disambiguate the
 * wider bare second number when the requested metadata confirms the same
 * offset. Same-width labels (e.g. E01-25) remain ambiguous and stay ranges,
 * as do explicit E34-E400 ranges and names without a known mapping.
 * Keep this request-specific check out of the shared title-parser cache.
 */
export function isSeasonAbsoluteEpisodePairWrong(
  name: string | undefined,
  parsed: { seasons?: number[]; episodes?: number[] },
  metadata?: { season?: number; episode?: number; absoluteEpisode?: number }
): boolean {
  const { season, episode, absoluteEpisode } = metadata ?? {};
  if (
    !name ||
    !Number.isSafeInteger(season) ||
    !Number.isSafeInteger(episode) ||
    !Number.isSafeInteger(absoluteEpisode) ||
    !season ||
    !episode ||
    !absoluteEpisode ||
    absoluteEpisode <= episode ||
    parsed.seasons?.length !== 1 ||
    parsed.seasons[0] !== season
  )
    return false;

  if ((name.match(/(?<![a-z0-9])S\d+[ ._-]*E\d+/gi)?.length ?? 0) !== 1)
    return false;
  const pairs = [
    ...name.matchAll(
      /(?<![a-z0-9])S(\d{1,3})[ ._-]*E(\d{1,4})[ ._]*-[ ._]*(\d{1,5})(?=$|[ ._\[\]()-])/gi
    ),
  ];
  if (pairs.length !== 1) return false;
  const [, seasonText, relativeText, absoluteText] = pairs[0];
  const relative = Number(relativeText);
  const absolute = Number(absoluteText);
  if (
    Number(seasonText) !== season ||
    relative <= 0 ||
    // E1-13 is a common unpadded season range, even with a matching offset.
    absoluteText.length < 3 ||
    absoluteText.length <= relativeText.length ||
    absolute - relative !== absoluteEpisode - episode
  )
    return false;

  // Do not reinterpret a title containing additional episode coordinates.
  const episodes = parsed.episodes;
  const isExpandedRange =
    episodes?.length === absolute - relative + 1 &&
    episodes.every((value, index) => value === relative + index);
  const isPair =
    episodes?.length === 2 &&
    episodes[0] === relative &&
    episodes[1] === absolute;
  return !!(isExpandedRange || isPair) && relative !== episode;
}
