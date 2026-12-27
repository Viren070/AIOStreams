/**
 * Global Discord card options and per-title profiles.
 * A profile owns every card choice for one show or movie, so a title can be
 * hidden completely or keep only some parts of the card.
 */

export type DiscordLinkSite = 'imdb' | 'tmdb';

export const DISCORD_LINK_SITES: readonly DiscordLinkSite[] = ['imdb', 'tmdb'];

export type DiscordGlobalSettings = {
  /** Show 'Watching something' with no show name or poster. */
  hideTitle: boolean;
  /** Keep the presence visible when playback is paused. */
  showWhenPaused: boolean;
  /** Display 'Browsing AIOStreams' when nothing plays. */
  showBrowsing: boolean;
  /** Reveal the show or movie artwork. */
  showPoster: boolean;
  /** Keep the whole poster inside a square with empty sides. */
  squarePosters: boolean;
  /** Display the live progress bar. */
  showTimestamp: boolean;
  /** Show the episode's description on the card. */
  showDescription: boolean;
  /** 'app' follows the app language, else a language code. */
  language: string;
  /** Add a button that opens the AIOStreams website. */
  showWebsiteButton: boolean;
  /** The site the title and episode buttons open. */
  linkSite: DiscordLinkSite;
  /** Add a button that opens the title on the chosen site. */
  showTitleLink: boolean;
  /** Add a button that opens the episode on the chosen site. */
  showEpisodeLink: boolean;
  /** Share the track, artist and album art while music plays. */
  musicPresence: boolean;
  /** Clear the music presence after pausing. */
  hideMusicWhenPaused: boolean;
  /** Add a Join button with the room link while in a watch party. */
  showPartyJoin: boolean;
  /** Add 'On your wishlist' when the browsed title is in favourites. */
  showWishlist: boolean;
};

export const DISCORD_GLOBAL_DEFAULTS: DiscordGlobalSettings = {
  hideTitle: false,
  showWhenPaused: true,
  showBrowsing: true,
  showPoster: true,
  squarePosters: false,
  showTimestamp: true,
  showDescription: false,
  language: 'app',
  showWebsiteButton: true,
  linkSite: 'imdb',
  showTitleLink: true,
  showEpisodeLink: true,
  musicPresence: true,
  hideMusicWhenPaused: false,
  showPartyJoin: true,
  showWishlist: false,
};

export type DiscordTitleKind = 'movie' | 'series' | 'anime';

export type DiscordTitleProfile = {
  /** Meta id of the title ("tt0903747", "tmdb:1396", or a Jellyfin item id). */
  id: string;
  /** Every id of the same title, so a localized title still matches. */
  ids: string[];
  name: string;
  poster?: string;
  year?: string;
  type?: DiscordTitleKind;
  /** Never show this title on the card. */
  hidden: boolean;
  /** Show the card while the title is paused. */
  showWhenPaused: boolean;
  /** Show the poster. */
  showPoster: boolean;
  /** Put the whole poster in a square frame. Unset follows the global setting. */
  squarePosters?: boolean;
  /** Show the title name. Off keeps 'Watching something'. */
  showName: boolean;
  /** Show the episode description. */
  showDescription: boolean;
  /** Show the title and episode link buttons. */
  showLinks: boolean;
  /** Show the title link button. Defaults to showLinks. */
  showTitleLink?: boolean;
  /** Show the episode link button. Defaults to showLinks. */
  showEpisodeLink?: boolean;
  /** Show the progress bar. */
  showTimestamp: boolean;
  /** Add the AIOStreams website button. */
  showWebsiteButton: boolean;
  /** Add the wishlist line for a browsed title in favourites. */
  showWishlist: boolean;
  /** 'app' follows the global card language, else a language code. */
  language: string;
  /** The site the title and episode buttons open. */
  linkSite: DiscordLinkSite;
};

export type DiscordProfileDefaults = Omit<DiscordTitleProfile, 'id' | 'ids' | 'name'>;

/** What a new profile starts with: the whole card, nothing hidden. */
export const DISCORD_PROFILE_DEFAULTS: DiscordProfileDefaults = {
  hidden: false,
  showWhenPaused: true,
  showPoster: true,
  showName: true,
  showDescription: false,
  showLinks: true,
  showTitleLink: true,
  showEpisodeLink: true,
  showTimestamp: true,
  showWebsiteButton: true,
  showWishlist: false,
  language: 'app',
  linkSite: 'imdb',
};

/** Compared form of a title: ignore case and repeated spaces. */
export function titleKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** An id without its season:episode suffix. */
export function baseId(id: string | undefined): string {
  if (!id) return '';
  const value = id.trim();
  if (/^tt\d+/.test(value)) return value.split(':')[0];
  if (value.startsWith('tmdb:')) return value;
  return value;
}

function profileIds(profile: DiscordTitleProfile): string[] {
  const out = new Set<string>();
  const primary = baseId(profile.id);
  if (primary) out.add(primary);
  for (const id of profile.ids ?? []) {
    const key = baseId(id);
    if (key) out.add(key);
  }
  return [...out];
}

const POSTER_FOLDERS = new Set([
  'poster',
  'posters',
  'img',
  'image',
  'images',
  'small',
  'medium',
  'large',
  'original',
  'w300',
  'w500',
  'w780',
]);

/** The part of a poster URL that names the artwork, not its size. */
export function posterKey(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const path = url.split(/[?#]/)[0];
  const parts = path.split('/').filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const segment = parts[i].replace(/\.[a-z0-9]+$/i, '');
    if (segment.length < 6 || POSTER_FOLDERS.has(segment.toLowerCase())) continue;
    return segment.toLowerCase();
  }
  return undefined;
}

function imdbIdInUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const match = /(tt\d{6,})/.exec(url);
  return match ? match[1] : undefined;
}

/**
 * The profile for a title: by id first, then by the IMDb id inside the poster,
 * then by the poster artwork, then by exact name.
 */
export function profileFor(
  profiles: readonly DiscordTitleProfile[],
  ids: readonly (string | null | undefined)[],
  name: string | undefined,
  image?: string
): DiscordTitleProfile | null {
  if (profiles.length === 0) return null;
  const wanted = ids
    .map((id) => baseId(id ?? undefined))
    .filter((id): id is string => !!id);
  for (const want of wanted) {
    for (const profile of profiles) {
      if (profileIds(profile).includes(want)) return profile;
    }
  }
  const imageId = baseId(imdbIdInUrl(image));
  if (imageId) {
    for (const profile of profiles) {
      if (profileIds(profile).includes(imageId)) return profile;
    }
  }
  const key = posterKey(image);
  if (key) {
    for (const profile of profiles) {
      if (profile.poster && posterKey(profile.poster) === key) return profile;
    }
  }
  if (!name) return null;
  const wantName = titleKey(name);
  if (!wantName) return null;
  return profiles.find((profile) => titleKey(profile.name) === wantName) ?? null;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function kindOf(value: unknown): DiscordTitleKind | undefined {
  return value === 'movie' || value === 'series' || value === 'anime'
    ? value
    : undefined;
}

function languageOf(value: unknown): string {
  const lang = String(value ?? '');
  return lang === 'app' || /^[a-z]{2,3}(-[A-Za-z0-9]+)?$/.test(lang)
    ? lang
    : 'app';
}

function linkSiteOf(value: unknown): DiscordLinkSite {
  return DISCORD_LINK_SITES.includes(value as DiscordLinkSite)
    ? (value as DiscordLinkSite)
    : 'imdb';
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Keeps only usable profiles, so hand-edited saved settings cannot break the card. */
export function sanitizeTitleProfiles(value: unknown): DiscordTitleProfile[] {
  if (!Array.isArray(value)) return [];
  const out: DiscordTitleProfile[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const id = text(entry.id);
    const name = text(entry.name);
    if (!id && !name) continue;
    const key = id ? baseId(id) : `name:${titleKey(name ?? '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ids: string[] = [];
    const push = (candidate?: string) => {
      const base = baseId(candidate);
      if (base && !ids.includes(base)) ids.push(base);
    };
    push(id);
    if (Array.isArray(entry.ids)) {
      for (const alias of entry.ids) {
        if (typeof alias === 'string') push(alias);
      }
    }
    const showLinks = bool(entry.showLinks, true);
    const language = languageOf(entry.language);
    const profile: DiscordTitleProfile = {
      id: id ?? `name:${titleKey(name ?? '')}`,
      ids,
      name: name ?? id ?? '',
      hidden: bool(entry.hidden, false),
      showWhenPaused: bool(entry.showWhenPaused, true),
      showPoster: bool(entry.showPoster, true),
      showName: bool(entry.showName, true),
      showDescription: bool(entry.showDescription, false),
      showLinks,
      showTitleLink: bool(entry.showTitleLink, showLinks),
      showEpisodeLink: bool(entry.showEpisodeLink, showLinks),
      showTimestamp: bool(entry.showTimestamp, true),
      showWebsiteButton: bool(entry.showWebsiteButton, true),
      showWishlist: bool(entry.showWishlist, false),
      // Earlier builds stored the source locale as the default profile language.
      language: language === 'en-GB' ? 'app' : language,
      linkSite: linkSiteOf(entry.linkSite),
    };
    if (typeof entry.squarePosters === 'boolean')
      profile.squarePosters = entry.squarePosters;
    const poster = text(entry.poster);
    if (poster) profile.poster = poster;
    const year = text(entry.year);
    if (year) profile.year = year;
    const type = kindOf(entry.type);
    if (type) profile.type = type;
    out.push(profile);
  }
  return out;
}

/** Reads saved global options, using the defaults for anything missing or bad. */
export function sanitizeDiscordGlobal(value: unknown): DiscordGlobalSettings {
  const entry =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  return {
    hideTitle: bool(entry.hideTitle, DISCORD_GLOBAL_DEFAULTS.hideTitle),
    showWhenPaused: bool(
      entry.showWhenPaused,
      DISCORD_GLOBAL_DEFAULTS.showWhenPaused
    ),
    showBrowsing: bool(
      entry.showBrowsing,
      DISCORD_GLOBAL_DEFAULTS.showBrowsing
    ),
    showPoster: bool(entry.showPoster, DISCORD_GLOBAL_DEFAULTS.showPoster),
    squarePosters: bool(
      entry.squarePosters,
      DISCORD_GLOBAL_DEFAULTS.squarePosters
    ),
    showTimestamp: bool(
      entry.showTimestamp,
      DISCORD_GLOBAL_DEFAULTS.showTimestamp
    ),
    showDescription: bool(
      entry.showDescription,
      DISCORD_GLOBAL_DEFAULTS.showDescription
    ),
    language: languageOf(entry.language ?? DISCORD_GLOBAL_DEFAULTS.language),
    showWebsiteButton: bool(
      entry.showWebsiteButton,
      DISCORD_GLOBAL_DEFAULTS.showWebsiteButton
    ),
    linkSite: linkSiteOf(entry.linkSite),
    showTitleLink: bool(
      entry.showTitleLink,
      DISCORD_GLOBAL_DEFAULTS.showTitleLink
    ),
    showEpisodeLink: bool(
      entry.showEpisodeLink,
      DISCORD_GLOBAL_DEFAULTS.showEpisodeLink
    ),
    musicPresence: bool(
      entry.musicPresence,
      DISCORD_GLOBAL_DEFAULTS.musicPresence
    ),
    hideMusicWhenPaused: bool(
      entry.hideMusicWhenPaused,
      DISCORD_GLOBAL_DEFAULTS.hideMusicWhenPaused
    ),
    showPartyJoin: bool(
      entry.showPartyJoin,
      DISCORD_GLOBAL_DEFAULTS.showPartyJoin
    ),
    showWishlist: bool(
      entry.showWishlist,
      DISCORD_GLOBAL_DEFAULTS.showWishlist
    ),
  };
}
