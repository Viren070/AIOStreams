import { cleanTitle, normaliseTitle } from '../parser/utils.js';
import type { AnimeEntry, AnimeRecord } from './types.js';
import type { IdType } from '../utils/id-parser.js';

/** Only titles explicitly belonging to another part, never shared franchise aliases. */
export function getSiblingTitles(
  chosen: AnimeRecord,
  candidates: AnimeRecord[]
): string[] {
  const own = new Set(
    [chosen.title, ...(chosen.synonyms ?? [])]
      .filter((title): title is string => !!title)
      .map(normaliseTitle)
      .filter(Boolean)
  );
  if (!own.size) return [];
  const siblings = new Map<string, string>();
  for (const candidate of candidates) {
    if (candidate.rid === chosen.rid) continue;
    for (const title of [candidate.title, ...(candidate.synonyms ?? [])]) {
      if (!title) continue;
      const key = normaliseTitle(title);
      if (key && !own.has(key)) siblings.set(key, title);
    }
  }
  return [...siblings.values()];
}

/** Explicit season numbering can qualify a generic parent title, but not a different sequel. */
export function isExplicitAnimeParentTitle(
  title: string,
  entry: AnimeEntry | null | undefined,
  seasons: number[] | undefined,
  requestedSeason: number,
  requestedIdType?: IdType
): boolean {
  if (!entry || !seasons?.includes(requestedSeason)) return false;
  // A standalone OVA's S01 is not the parent show's S01. Its explicit
  // specials mapping cannot qualify a generic parent filename.
  if (
    requestedIdType === 'imdbId' &&
    requestedSeason > 0 &&
    (entry.tmdb?.seasonNumber === 0 || entry.tvdb?.seasonNumber === 0)
  )
    return false;
  const parent = cleanTitle(title.replace(/[._]/g, ' '));
  return [entry.title, ...(entry.synonyms ?? [])].some(
    (own) =>
      own && cleanTitle(own.replace(/[._]/g, ' ')).startsWith(`${parent} `)
  );
}

type NumberedRelease = { year: number; season: number; episode: number };

function releaseTitleKey(title: string): string {
  return cleanTitle(title.replace(/[._()[\]]/g, ' ')).replace(/\s/g, '');
}

/** Recover a known title before an episode token if parsing stripped a word such as Kan. */
export function getAnimeReleaseTitle(
  parsedTitle: string,
  filename: string | undefined,
  entry: AnimeEntry | null | undefined,
  numberedRelease?: NumberedRelease
): string {
  if (!entry?.siblingTitles?.length || !filename) return parsedTitle;
  const name = filename.replace(/^(?:\s*\[[^\]]+\][\s._-]*)+/, '');
  const names = [name, name.replace(/^[\w]+-/, '')].map((name) =>
    cleanTitle(name.replace(/[._()[\]]/g, ' '))
  );
  const ownTitles = new Map(
    [entry.title, ...(entry.synonyms ?? [])]
      .filter((title): title is string => !!title)
      .map((title) => [releaseTitleKey(title), title])
  );
  const titles = new Map([
    ...ownTitles,
    ...entry.siblingTitles.map(
      (title) => [releaseTitleKey(title), title] as const
    ),
  ]);
  const baseKey = releaseTitleKey(parsedTitle);
  const release = ownTitles.has(baseKey) ? numberedRelease : undefined;
  let matched = parsedTitle;
  let longest = 0;
  for (const name of names) {
    // Ignore title whitespace like sibling deduplication, but preserve the
    // episode boundary and exact words (including "Kan").
    for (const episode of name.matchAll(
      /\s(?:(?:s(\d{1,2})\s*e(\d{1,4})|(\d{1,2})x(\d{1,4}))|e\d{1,4}|\d{1,4})(?:v\d+)?(?=\s|$)/gi
    )) {
      const prefix = name.slice(0, episode.index);
      const key = prefix.replace(/\s/g, '');
      const title = titles.get(key);
      if (!title || key.length <= longest) continue;

      // A known show title plus its release year before the requested S/E
      // can also spell a sibling movie alias. Keep that year as metadata.
      if (
        release &&
        !ownTitles.has(key) &&
        key === `${baseKey}${release.year}` &&
        prefix.endsWith(` ${release.year}`) &&
        Number(episode[1] ?? episode[3]) === release.season &&
        Number(episode[2] ?? episode[4]) === release.episode
      ) {
        continue;
      }
      matched = title;
      longest = key.length;
    }
  }
  return matched;
}
