import { i18n } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import type { BaseItemDto } from '@/lib/jellyfin/types';

type NumberedItem = Pick<BaseItemDto, 'Name' | 'IndexNumber'>;

function matchesIndex(match: RegExpExecArray | null, index?: number | null) {
  return !!match && index != null && Number(match[1]) === index;
}

export function seasonTitle({ Name, IndexNumber }: NumberedItem): string {
  const title = Name?.trim() ?? '';
  const season = IndexNumber;
  if (season === 0 && (!title || /^specials$/i.test(title))) {
    return t`Specials`;
  }
  if (
    season != null &&
    (!title || matchesIndex(/^season\s+(\d+)$/i.exec(title), season))
  ) {
    return t`Season ${season}`;
  }
  return Name ?? '';
}

export function episodeTitle(
  { Name, IndexNumber }: NumberedItem,
  number: string | null
): string {
  let title = Name ?? '';
  const trimmed = title.trim();
  if (trimmed.toUpperCase() === 'TBA') {
    title = t({
      comment: 'Placeholder for an episode whose title has not yet been announced',
      message: 'TBA',
    });
  }
  if (number == null) return title;
  const label = t`Episode ${number}`;
  if (
    !trimmed ||
    trimmed === label ||
    matchesIndex(/^episode\s+(\d+)$/i.exec(trimmed), IndexNumber)
  ) {
    return label;
  }
  return t`${number}. ${title}`;
}

export function seriesStatusLabel(status: string): string {
  switch (status) {
    case 'Continuing':
      return t`Continuing`;
    case 'Ended':
      return t`Ended`;
    default:
      return status;
  }
}

// Display labels only: providers can return custom or already localized genres.
// Leave unknown values as supplied, and do not alter IDs or filtering.
const genres = new Map(Object.entries({
  action: msg`Action`,
  adventure: msg`Adventure`,
  animation: msg`Animation`,
  anime: msg`Anime`,
  biography: msg`Biography`,
  comedy: msg`Comedy`,
  crime: msg`Crime`,
  documentary: msg`Documentary`,
  drama: msg`Drama`,
  family: msg`Family`,
  fantasy: msg`Fantasy`,
  history: msg`History`,
  horror: msg`Horror`,
  kids: msg`Kids`,
  music: msg`Music`,
  musical: msg`Musical`,
  mystery: msg`Mystery`,
  news: msg`News`,
  reality: msg`Reality`,
  romance: msg`Romance`,
  short: msg`Short`,
  soap: msg`Soap`,
  sport: msg`Sport`,
  talk: msg`Talk`,
  thriller: msg`Thriller`,
  war: msg`War`,
  western: msg`Western`,
  'action & adventure': msg`Action & Adventure`,
  'game show': msg`Game Show`,
  'science fiction': msg`Science Fiction`,
  'sci-fi & fantasy': msg`Sci-Fi & Fantasy`,
  'tv movie': msg`TV Movie`,
  'war & politics': msg`War & Politics`,
}));

/* eslint-disable lingui/no-unlocalized-strings -- Provider lookup keys, never displayed. */
const genreAliases = new Map([
  ['sci fi', 'science fiction'],
  ['scifi', 'science fiction'],
  ['sci fi & fantasy', 'sci-fi & fantasy'],
  ['talk show', 'talk'],
  ['reality tv', 'reality'],
  ['sports', 'sport'],
]);
/* eslint-enable lingui/no-unlocalized-strings */

export function genreLabel(genre: string): string {
  const key = genre.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  const message = genres.get(genreAliases.get(key) ?? key);
  return message && !i18n.locale.startsWith('en') ? i18n._(message) : genre;
}
