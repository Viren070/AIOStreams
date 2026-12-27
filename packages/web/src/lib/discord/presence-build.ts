import type { DiscordPresence } from '@/lib/hosts';
import { cardImage } from './square-poster';
import {
  type DiscordGlobalSettings,
  type DiscordLinkSite,
  type DiscordTitleProfile,
} from './profiles';

/** The app's own Discord art asset. */
export const APP_LOGO =
  'https://cdn.discordapp.com/app-assets/1484926986865479680/1553797379705020567.png';
export const WEBSITE_URL = 'https://github.com/Viren070/AIOStreams';

export const SITE_NAMES: Record<DiscordLinkSite, string> = {
  imdb: 'IMDb',
  tmdb: 'TMDB',
};

export type ResolvedCard = {
  hidden: boolean;
  showWhenPaused: boolean;
  hideTitle: boolean;
  showPoster: boolean;
  squarePosters: boolean;
  showDescription: boolean;
  showTimestamp: boolean;
  showWebsiteButton: boolean;
  showTitleLink: boolean;
  showEpisodeLink: boolean;
  showWishlist: boolean;
  language: string;
  linkSite: DiscordLinkSite;
};

/** Merges a title profile over the global choices; a missing profile keeps global. */
export function resolveCard(
  profile: DiscordTitleProfile | null,
  global: DiscordGlobalSettings
): ResolvedCard {
  return {
    hidden: profile?.hidden ?? false,
    showWhenPaused: profile?.showWhenPaused ?? global.showWhenPaused,
    hideTitle: global.hideTitle || profile?.showName === false,
    showPoster: profile?.showPoster ?? global.showPoster,
    squarePosters: profile?.squarePosters ?? global.squarePosters,
    showDescription: profile?.showDescription ?? global.showDescription,
    showTimestamp: profile?.showTimestamp ?? global.showTimestamp,
    showWebsiteButton: profile?.showWebsiteButton ?? global.showWebsiteButton,
    showTitleLink: profile
      ? (profile.showTitleLink ?? profile.showLinks)
      : global.showTitleLink,
    showEpisodeLink: profile
      ? (profile.showEpisodeLink ?? profile.showLinks)
      : global.showEpisodeLink,
    showWishlist: profile?.showWishlist ?? global.showWishlist,
    language:
      profile && profile.language !== 'app' ? profile.language : global.language,
    linkSite: profile?.linkSite ?? global.linkSite,
  };
}

/** The card's language: the chosen one, or the app's own locale. */
export function cardLanguage(setting: string, appLocale: string): string {
  return setting === 'app' ? appLocale : setting;
}

/** The first valid IMDb id from the values given. */
export function imdbOf(
  ...values: (string | null | undefined)[]
): string | undefined {
  for (const value of values) {
    const match = /(?:^|:)(tt\d{5,})/.exec(value ?? '');
    if (match) return match[1];
  }
  return undefined;
}

/** A numeric TMDB id from a ProviderIds value, "tmdb:1396" or "1396". */
export function tmdbOf(
  ...values: (string | null | undefined)[]
): string | undefined {
  for (const value of values) {
    if (!value) continue;
    const number = value.split(':').pop() ?? '';
    if (/^[1-9]\d*$/.test(number)) return number;
  }
  return undefined;
}

export function posterForImdb(imdb: string | undefined): string | undefined {
  return imdb
    ? `https://images.metahub.space/poster/medium/${imdb}/img`
    : undefined;
}

/** The poster URL to put on the card, or undefined to keep the app logo. */
export function cardPoster(
  imdb: string | undefined,
  showPoster: boolean,
  square: boolean
): string | undefined {
  if (!showPoster) return undefined;
  return cardImage(posterForImdb(imdb), square);
}

export type LinkUrls = {
  imdb?: string;
  tmdb?: string;
};

/** The page a link opens: the chosen site, else the other one if it has a URL. */
export function linkChoice(
  urls: LinkUrls,
  site: DiscordLinkSite
): { url: string; site: DiscordLinkSite } | undefined {
  const order: DiscordLinkSite[] = [site, site === 'imdb' ? 'tmdb' : 'imdb'];
  for (const candidate of order) {
    const url = urls[candidate];
    if (url) return { url, site: candidate };
  }
  return undefined;
}

export function titleUrls(
  ids: { imdb?: string; tmdb?: string },
  kind: 'movie' | 'tv'
): LinkUrls {
  return {
    imdb: ids.imdb ? `https://www.imdb.com/title/${ids.imdb}/` : undefined,
    tmdb: ids.tmdb
      ? `https://www.themoviedb.org/${kind}/${ids.tmdb}`
      : undefined,
  };
}

export function episodeUrls(
  ids: { imdb?: string; episodeImdb?: string; tmdb?: string },
  season: number | null | undefined,
  episode: number | null | undefined
): LinkUrls {
  const hasNumber = season != null && episode != null;
  return {
    imdb: ids.episodeImdb
      ? `https://www.imdb.com/title/${ids.episodeImdb}/`
      : ids.imdb && hasNumber
        ? `https://www.imdb.com/title/${ids.imdb}/episodes/?season=${season}`
        : undefined,
    tmdb:
      ids.tmdb && hasNumber
        ? `https://www.themoviedb.org/tv/${ids.tmdb}/season/${season}/episode/${episode}`
        : undefined,
  };
}

/** Discord allows 128 characters per line and drops buttons longer than 512. */
export function clipPresence(value: string, limit = 128): string {
  const chars = Array.from(value);
  if (chars.length <= limit) return value;
  const head = chars.slice(0, limit).join('');
  const sentence = Math.max(
    head.lastIndexOf('. '),
    head.lastIndexOf('! '),
    head.lastIndexOf('? ')
  );
  if (sentence + 1 >= Math.floor(limit * 0.6))
    return head.slice(0, sentence + 1);
  const space = head.lastIndexOf(' ');
  const cut =
    space > 0 ? head.slice(0, space) : chars.slice(0, limit - 1).join('');
  return `${cut.replace(/[\s,;:.\-\u2013\u2014]+$/u, '')}\u2026`;
}

export function isRtlLanguage(language: string): boolean {
  const base = language.trim().toLowerCase().split('-')[0] ?? '';
  return base === 'ar' || base === 'he' || base === 'fa' || base === 'ur';
}

/** Forces right-to-left text direction in Discord's left-to-right card. */
export function rtlText(value: string, language: string): string {
  return isRtlLanguage(language) ? `\u200F${value}\u200F` : value;
}

/** An episode's air date, written in the card language, e.g. "19 March 2005". */
export function airDateText(
  value: string | null | undefined,
  language: string
): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  const base = language.trim().toLowerCase().split('-')[0];
  const locale =
    base === 'en' ? 'en-GB' : base === 'ar' ? 'ar-u-nu-latn' : language;
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Base presence fields shared by browsing and playback. */
export function presenceOf(
  fields: Partial<DiscordPresence> & Pick<DiscordPresence, 'title'>
): DiscordPresence {
  return {
    subtitle: null,
    imdb: null,
    position: 0,
    duration: null,
    paused: false,
    browsing: false,
    ...fields,
  };
}
