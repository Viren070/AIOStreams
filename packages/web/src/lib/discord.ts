import { t } from '@lingui/core/macro';
import React from 'react';
import { useItem } from './jellyfin/queries';
import { itemTitle } from './format';
import { chosenLocale } from './i18n';
import { settings, useSetting, type DiscordEvent } from './settings';
import {
  currentHost,
  type DiscordButton,
  type DiscordPresence,
} from './hosts';
import { cardText, fill } from './discord/card-text';
import { profileFor } from './discord/profiles';
import { useTranslatedText } from './discord/translate';
import {
  APP_LOGO,
  SITE_NAMES,
  WEBSITE_URL,
  cardLanguage,
  cardPoster,
  clipPresence,
  imdbOf,
  linkChoice,
  posterForImdb,
  presenceOf,
  resolveCard,
  titleUrls,
  tmdbOf,
} from './discord/presence-build';
import { setOnScreenTitle } from './discord/on-screen';

/** How long a page stays open before Discord is told, so passing through one does not show. */
const DWELL_MS = 2000;

type BrowsingEvent = Exclude<DiscordEvent, 'playing'>;

const PAGES: [RegExp, BrowsingEvent][] = [
  [/^\/$/, 'home'],
  [/^\/discover(\/|$)/, 'discover'],
  [/^\/search$/, 'search'],
  [/^\/calendar$/, 'calendar'],
  [/^\/favourites$/, 'favourites'],
  [/^\/history$/, 'activity'],
];

/** What Discord shows for the page open. */
const pageStatus = (event: Exclude<BrowsingEvent, 'titles'>) =>
  ({
    home: t`On the home page`,
    discover: t`In Discover`,
    search: t`Searching`,
    calendar: t`On the calendar`,
    favourites: t`In Favourites`,
    activity: t`In Activity`,
  })[event];

/** The last browsing presence sent, so an unchanged page is not sent again. */
let shown: string | null = null;

function showBrowsing(presence: DiscordPresence | null) {
  const key = presence && JSON.stringify(presence);
  if (key === shown) return;
  shown = key;
  currentHost().discord?.show(presence);
}

export function useDiscordBrowsing(pathname: string) {
  const itemId = /^\/item\/([^/]+)/.exec(pathname)?.[1] ?? '';
  const item = useItem(itemId).data;
  const page = PAGES.find(([pattern]) => pattern.test(pathname));
  const event = itemId ? 'titles' : page?.[1];
  const [enabled] = useSetting(settings.app.discord[event ?? 'titles']);
  const [global] = useSetting(settings.app.discordGlobal);
  const [profiles] = useSetting(settings.app.discordTitleProfiles);
  const [profilesEnabled] = useSetting(
    settings.app.discordTitleProfilesEnabled
  );
  const [languageChoice] = useSetting(settings.interface.language);
  const appLocale = chosenLocale(languageChoice);
  const itemImdb = imdbOf(item?.ProviderIds?.Imdb);
  const itemTmdb = tmdbOf(item?.ProviderIds?.Tmdb);
  const rawItemTitle = item ? itemTitle(item) : '';
  const profile =
    item && profilesEnabled
      ? profileFor(
          profiles,
          [
            itemImdb,
            itemTmdb ? `tmdb:${itemTmdb}` : undefined,
            item.SeriesId,
            item.Id,
          ],
          rawItemTitle,
          posterForImdb(itemImdb)
        )
      : null;
  const card = resolveCard(profile, global);
  const lang = cardLanguage(card.language, appLocale);
  const title = useTranslatedText(
    rawItemTitle,
    lang,
    !!itemId && !!item && !card.hidden && !!enabled && global.showBrowsing
  );

  React.useEffect(() => {
    if (!item || !itemId) return;
    setOnScreenTitle({
      id: itemImdb ?? (itemTmdb ? `tmdb:${itemTmdb}` : undefined) ?? item.Id ?? itemId,
      ids: [
        itemImdb,
        itemTmdb ? `tmdb:${itemTmdb}` : undefined,
        item.SeriesId,
        item.Id,
      ].filter((id): id is string => !!id),
      name: itemTitle(item),
      poster: posterForImdb(itemImdb),
      year: item.ProductionYear ? String(item.ProductionYear) : undefined,
      type:
        item.Type === 'Movie'
          ? 'movie'
          : item.Type === 'Audio'
            ? undefined
            : 'series',
    });
  }, [item, itemId, itemImdb, itemTmdb]);

  // Undefined while a title loads, which leaves the last status up meanwhile.
  let presence: DiscordPresence | null | undefined = null;
  if (event && enabled && global.showBrowsing) {
    if (!itemId) {
      const status = pageStatus(page![1] as Exclude<BrowsingEvent, 'titles'>);
      const card = resolveCard(null, global);
      const L = cardText(cardLanguage(card.language, appLocale));
      presence = presenceOf({
        title: status,
        subtitle: null,
        details: status,
        largeImage: APP_LOGO,
        largeText: 'AIOStreams',
        buttons: card.showWebsiteButton
          ? [{ label: L.website, url: WEBSITE_URL }]
          : [],
        browsing: true,
        showTimestamps: false,
      });
    } else if (item) {
      if (card.hidden) {
        presence = null;
      } else {
        const L = cardText(lang);
        const year = item.ProductionYear;
        const kind = item.Type === 'Movie' ? 'movie' : 'tv';
        const choice = linkChoice(
          titleUrls({ imdb: itemImdb, tmdb: itemTmdb }, kind),
          card.linkSite
        );
        const buttons: DiscordButton[] = [];
        if (!card.hideTitle && card.showTitleLink && choice) {
          buttons.push({
            label: fill(L.viewOn, { site: SITE_NAMES[choice.site] }),
            url: choice.url,
          });
        }
        if (card.showWebsiteButton) {
          buttons.push({ label: L.website, url: WEBSITE_URL });
        }
        const rating =
          item.CommunityRating != null &&
          Number.isFinite(item.CommunityRating) &&
          item.CommunityRating > 0 &&
          item.CommunityRating <= 10
            ? `\u2b50 ${item.CommunityRating.toFixed(1)}`
            : null;
        const state = clipPresence(
          [
            year ? String(year) : null,
            rating,
            card.showWishlist && item.UserData?.IsFavorite ? L.wishlist : null,
          ]
            .filter(Boolean)
            .join(' \u00b7 ')
        );
        const poster = card.hideTitle
          ? undefined
          : cardPoster(itemImdb, card.showPoster, card.squarePosters);
        presence = presenceOf({
          title: card.hideTitle ? L.browsing : title,
          name: card.hideTitle ? 'AIOStreams' : clipPresence(title),
          subtitle: state || null,
          details: card.hideTitle
            ? L.browsing
            : clipPresence(fill(L.browseTitle, { name: title })),
          state: state || null,
          largeImage: poster ?? APP_LOGO,
          largeText: card.hideTitle
            ? 'AIOStreams'
            : clipPresence(year ? `${title} (${year})` : title),
          buttons: buttons.slice(0, 2),
          detailsUrl: !card.hideTitle ? (choice?.url ?? null) : null,
          browsing: true,
          showTimestamps: false,
          statusDisplayType: 0,
        });
      }
    } else {
      presence = undefined;
    }
  }
  const key = presence === undefined ? undefined : JSON.stringify(presence);

  React.useEffect(() => {
    if (key === undefined || !currentHost().discord) return;
    const next = JSON.parse(key) as DiscordPresence | null;
    const timer = setTimeout(() => showBrowsing(next), next ? DWELL_MS : 0);
    return () => clearTimeout(timer);
  }, [key]);

  React.useEffect(() => () => showBrowsing(null), []);
}
