import React from 'react';
import { currentHost } from '@/lib/hosts';
import { mediaKeyJustTaken, noteInput } from '@/lib/input';
import type { MediaKey } from '@/lib/hosts/shell/bridge';
import {
  episodeName,
  itemSubtitle,
  itemTitle,
} from '@/lib/format';
import { backdropUrl, landscapeUrl, posterUrl } from '@/lib/artwork/urls';
import { useItem } from '@/lib/jellyfin/queries';
import { useSession } from '@/lib/jellyfin/session';
import { chosenLocale } from '@/lib/i18n';
import { settings, useSetting } from '@/lib/settings';
import { useLatest } from '@/hooks/use-latest';
import type { PlayerController } from './controller';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import type { JellyfinClient } from '@/lib/jellyfin/client';
import type { DiscordButton, DiscordPresence } from '@/lib/hosts';
import { cardText, fill } from '@/lib/discord/card-text';
import { profileFor } from '@/lib/discord/profiles';
import { useTranslatedText } from '@/lib/discord/translate';
import {
  APP_LOGO,
  WEBSITE_URL,
  SITE_NAMES,
  airDateText,
  cardLanguage,
  cardPoster,
  clipPresence,
  episodeUrls,
  imdbOf,
  linkChoice,
  posterForImdb,
  presenceOf,
  resolveCard,
  rtlText,
  titleUrls,
  tmdbOf,
} from '@/lib/discord/presence-build';
import { setOnScreenTitle } from '@/lib/discord/on-screen';
import { useParty } from '@/lib/party/party';
import { inviteLink } from '@/lib/party/invite';

/** How far the position may stray from where it should be before the browser is told again. */
const DRIFT_MS = 2000;

/** A browser that lacks an action throws for it. */
function setHandler(
  session: MediaSession,
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null
) {
  try {
    session.setActionHandler(action, handler);
  } catch {}
}

/** The app puts the display's own mode back once nothing plays. */
export function endNowPlaying(): void {
  currentHost().nowPlaying?.show(null);
}

/** The episode's own still, as a short URL Discord can fetch (256 characters at most). */
function episodeStillUrl(
  client: JellyfinClient,
  item: BaseItemDto
): string | undefined {
  if (item.Type !== 'Episode' || !item.Id) return undefined;
  const path = item.ImageTags?.Primary
    ? `/Items/${item.Id}/Images/Primary`
    : item.BackdropImageTags?.[0]
      ? `/Items/${item.Id}/Images/Backdrop/0`
      : item.ImageTags?.Thumb
        ? `/Items/${item.Id}/Images/Thumb`
        : item.ParentThumbImageTag && item.ParentThumbItemId
          ? `/Items/${item.ParentThumbItemId}/Images/Thumb`
          : undefined;
  if (!path) return undefined;
  const url = client.url(path, { maxWidth: 320 });
  return url.length <= 256 ? url : undefined;
}

interface Actions {
  onStop(): void;
  onNext?: () => void;
  onPrevious?: () => void;
}

/**
 * Tells the system's media controls what plays and takes their presses: through
 * the AIOStreams app (the desktop one also shows it on Discord), the app around
 * the page, or the browser. Returns what a press does, for presses from
 * elsewhere.
 */
export function useNowPlaying(
  item: BaseItemDto,
  player: PlayerController,
  actions: Actions
) {
  const { client } = useSession();
  const [discord] = useSetting(settings.app.discord['playing']);
  const [pip] = useSetting(settings.app.pip);
  const [background] = useSetting(settings.app.background);
  const [discordGlobal] = useSetting(settings.app.discordGlobal);
  const [discordProfiles] = useSetting(settings.app.discordTitleProfiles);
  const [profilesEnabled] = useSetting(
    settings.app.discordTitleProfilesEnabled
  );
  const [languageChoice] = useSetting(settings.interface.language);
  const show = useItem(item.SeriesId ?? item.Id!);
  const party = useParty();
  const partyUrl = party ? inviteLink(party.invite) : undefined;
  const listening = item.Type === 'Audio';
  const seriesImdb =
    item.Type === 'Episode'
      ? imdbOf(show.data?.ProviderIds?.Imdb)
      : imdbOf(item.ProviderIds?.Imdb, show.data?.ProviderIds?.Imdb);
  const episodeImdb =
    item.Type === 'Episode' ? imdbOf(item.ProviderIds?.Imdb) : undefined;
  const tmdb =
    item.Type === 'Episode'
      ? tmdbOf(show.data?.ProviderIds?.Tmdb, item.ProviderIds?.Tmdb)
      : tmdbOf(item.ProviderIds?.Tmdb, show.data?.ProviderIds?.Tmdb);
  const imdb = seriesImdb;
  const title = itemTitle(item);
  const subtitle = itemSubtitle(item) || null;
  const artwork =
    backdropUrl(client, item, { maxWidth: 960 }) ??
    landscapeUrl(client, item, { maxWidth: 320 }) ??
    posterUrl(client, item, { maxWidth: 200 });
  const episodeCover =
    item.Type === 'Episode'
      ? (episodeImdb
          ? `https://images.metahub.space/background/medium/${episodeImdb}/img`
          : undefined) ?? episodeStillUrl(client, item)
      : undefined;

  const appLocale = chosenLocale(languageChoice);
  const year = show.data?.ProductionYear ?? item.ProductionYear ?? undefined;
  const season = item.ParentIndexNumber;
  const episode = item.IndexNumber;
  const hasEpisode = item.Type === 'Episode' && season != null && episode != null;
  const profilePoster = posterForImdb(seriesImdb);
  const profileIds = [
    seriesImdb,
    tmdb ? `tmdb:${tmdb}` : undefined,
    show.data?.Id,
    item.SeriesId,
    item.Id,
  ];
  const profile = profilesEnabled
    ? profileFor(discordProfiles, profileIds, title, profilePoster)
    : null;
  const card = resolveCard(profile, discordGlobal);
  const cardLang = cardLanguage(card.language, appLocale);
  const L = cardText(cardLang);

  const ratingText = (value: number | null | undefined) =>
    value != null && Number.isFinite(value) && value > 0 && value <= 10
      ? `⭐ ${value.toFixed(1)}`
      : undefined;
  const showRating = listening
    ? undefined
    : item.Type === 'Episode'
      ? (show.data?.CommunityRating ?? undefined)
      : (item.CommunityRating ?? show.data?.CommunityRating ?? undefined);
  const coverRating = ratingText(showRating);
  const ownRating =
    item.Type === 'Episode'
      ? (ratingText(item.CommunityRating) ?? coverRating)
      : coverRating;
  const listeningArtist =
    [
      item.AlbumArtist || item.Artists?.filter(Boolean).join(', '),
      item.Album,
    ]
      .filter(Boolean)
      .join(' · ') ||
    subtitle ||
    '';

  const discordOn =
    discord && !card.hidden && (!listening || discordGlobal.musicPresence);
  const translateOn = discordOn && !listening;
  const episodeTitleRaw = hasEpisode ? episodeName(item) : null;
  const overviewRaw = item.Overview?.trim() ?? null;
  const translatedTitle = useTranslatedText(title, cardLang, translateOn);
  const translatedEpisodeTitle = useTranslatedText(
    episodeTitleRaw,
    cardLang,
    translateOn
  );
  const translatedOverview = useTranslatedText(
    overviewRaw,
    cardLang,
    translateOn
  );
  let discordPresence: DiscordPresence | null = null;
  if (discordOn) {
    const hideTitle = card.hideTitle;
    const showHidden = hideTitle;
    const titleUrlsFor = titleUrls(
      { imdb: seriesImdb, tmdb },
      item.Type === 'Movie' ? 'movie' : 'tv'
    );
    const titleChoice = linkChoice(titleUrlsFor, card.linkSite);
    const episodeChoice = hasEpisode
      ? linkChoice(
          episodeUrls(
            { imdb: seriesImdb, episodeImdb, tmdb },
            season,
            episode
          ),
          card.linkSite
        )
      : undefined;
    const buttons: DiscordButton[] = [];
    const websiteButton = card.showWebsiteButton
      ? {
          label: listening ? L.listenInAIOStreams : L.website,
          url: WEBSITE_URL,
        }
      : null;
    if (partyUrl && discordGlobal.showPartyJoin) {
      buttons.push({ label: L.joinParty, url: partyUrl });
      if (websiteButton) buttons.push(websiteButton);
    } else {
      if (!showHidden && !listening && card.showTitleLink && titleChoice) {
        buttons.push({
          label: fill(L.viewOn, {
            site: SITE_NAMES[titleChoice.site],
          }),
          url: titleChoice.url,
        });
      }
      if (
        !showHidden &&
        !listening &&
        card.showEpisodeLink &&
        episodeChoice &&
        episodeChoice.url !== titleChoice?.url
      ) {
        buttons.push({
          label: fill(L.viewEpisodeOn, {
            site: SITE_NAMES[episodeChoice.site],
          }),
          url: episodeChoice.url,
        });
      }
      if (websiteButton) buttons.push(websiteButton);
    }

    const cardTitle = listening ? title : translatedTitle;
    const episodeTitle = hasEpisode ? translatedEpisodeTitle : null;
    const nameLine = listening
      ? title
      : hasEpisode
        ? episodeTitle || cardTitle
        : cardTitle;
    const details = showHidden
      ? listening
        ? L.listening
        : L.watching
      : clipPresence(
          [nameLine, listening ? null : ownRating].filter(Boolean).join(' · ')
        );
    const overview = translatedOverview;
    let state: string | null = null;
    if (listening) {
      state = listeningArtist
        ? clipPresence(rtlText(listeningArtist, cardLang))
        : null;
    } else if (!showHidden) {
      if (hasEpisode && card.showDescription && overview) {
        state = clipPresence(rtlText(overview, cardLang));
      } else if (hasEpisode) {
        state = year ? String(year) : null;
      } else {
        state = itemSubtitle(item) || (year ? String(year) : null);
      }
    }
    let largeText = 'AIOStreams';
    if (!showHidden && listening) {
      largeText = clipPresence([title, listeningArtist].filter(Boolean).join(' · '));
    } else if (!showHidden) {
      const baseTitle = year != null ? `${cardTitle} (${year})` : cardTitle;
      const tail = [
        coverRating,
        hasEpisode ? `Season ${season}, Episode ${episode}` : undefined,
      ]
        .filter(Boolean)
        .join(' · ');
      const room = Math.max(1, 128 - (tail ? Array.from(tail).length + 3 : 0));
      const head = clipPresence(baseTitle, room);
      largeText = tail ? `${head} · ${tail}` : head;
    }
    const poster =
      showHidden || listening
        ? undefined
        : cardPoster(seriesImdb, card.showPoster, card.squarePosters);
    const largeImage = poster ?? APP_LOGO;
    const smallImage =
      hasEpisode && !showHidden && !listening && card.showPoster
        ? (episodeCover ?? poster)
        : undefined;
    const airDate = hasEpisode
      ? airDateText(item.PremiereDate, cardLang)
      : undefined;
    const showWhenPaused =
      listening && discordGlobal.hideMusicWhenPaused
        ? false
        : card.showWhenPaused;
    discordPresence = presenceOf({
      title: showHidden ? details : cardTitle,
      name: showHidden ? null : cardTitle,
      subtitle: listening ? subtitle || listeningArtist || null : subtitle,
      imdb:
        !showHidden && !listening && card.showPoster && seriesImdb
          ? seriesImdb
          : null,
      details: details || null,
      state: state || null,
      pausedText: L.paused,
      largeImage,
      largeText,
      smallImage: smallImage ?? null,
      smallText:
        hasEpisode && smallImage
          ? clipPresence(
              airDate
                ? rtlText(airDate, cardLang)
                : fill(L.seasonEpisode, { s: season ?? 0, e: episode ?? 0 })
            )
          : null,
      buttons: buttons.slice(0, 2),
      detailsUrl: !showHidden && !listening ? (titleChoice?.url ?? null) : null,
      showTimestamps: card.showTimestamp,
      showWhenPaused,
      activityType: listening ? 2 : 3,
      statusDisplayType: 0,
      browsing: false,
    });
  }
  const presenceKey = discordPresence ? JSON.stringify(discordPresence) : '';
  const { started, paused, durationMs, rate } = player.state;
  const { playhead } = player;
  const hasNext = !!actions.onNext;
  const hasPrevious = !!actions.onPrevious;
  const host = currentHost();

  const latest = useLatest({ player, actions, discordPresence, discordOn });
  const act = React.useCallback((key: MediaKey) => {
    noteInput();
    const { player, actions } = latest.current;
    const { paused, durationMs } = player.state;
    const { positionMs } = player.playhead;
    switch (key.action) {
      case 'play':
      case 'pause':
        if (paused === (key.action === 'play')) player.togglePlay();
        break;
      case 'toggle':
        player.togglePlay();
        break;
      case 'stop':
        actions.onStop();
        break;
      case 'next':
        actions.onNext?.();
        break;
      case 'previous':
        actions.onPrevious?.();
        break;
      case 'seek':
        player.seek(key.position);
        break;
      case 'skip': {
        const to = Math.max(0, positionMs + key.offset);
        player.seek(durationMs ? Math.min(durationMs, to) : to);
      }
    }
  }, []);
  const press = React.useCallback(
    (key: MediaKey) => {
      if (!mediaKeyJustTaken()) act(key);
    },
    [act]
  );

  React.useEffect(() => {
    if (!started) return;
    const onScreenPoster = posterForImdb(seriesImdb);
    setOnScreenTitle({
      id:
        seriesImdb ??
        (tmdb ? `tmdb:${tmdb}` : undefined) ??
        item.SeriesId ??
        item.Id ??
        title,
      ids: [
        seriesImdb,
        tmdb ? `tmdb:${tmdb}` : undefined,
        show.data?.Id,
        item.SeriesId,
        item.Id,
      ].filter((id): id is string => !!id),
      name: title,
      poster: onScreenPoster,
      year: year ? String(year) : undefined,
      type:
        item.Type === 'Movie'
          ? 'movie'
          : item.Type === 'Audio'
            ? undefined
            : 'series',
    });
  }, [
    started,
    title,
    seriesImdb,
    tmdb,
    show.data?.Id,
    item.SeriesId,
    item.Id,
    item.Type,
    year,
  ]);

  React.useEffect(() => {
    if (!started) return;
    currentHost().nowPlaying?.show({
      title,
      subtitle,
      imdb: imdb ?? null,
      artwork,
      previous: hasPrevious,
      next: hasNext,
      discord: latest.current.discordOn,
      presence: latest.current.discordOn
        ? latest.current.discordPresence
        : null,
      pip,
      background,
    });
  }, [
    started,
    title,
    subtitle,
    imdb,
    artwork,
    hasPrevious,
    hasNext,
    presenceKey,
    latest,
    pip,
    background,
  ]);

  React.useEffect(() => {
    const unsubscribe = currentHost().nowPlaying?.listen(press);
    if (!unsubscribe) return;
    return () => {
      unsubscribe();
      endNowPlaying();
    };
  }, [press]);

  const app = host.player ? undefined : host.mediaSession;
  React.useEffect(() => {
    if (!app) return;
    const stop = app.listen?.(press);
    return () => {
      stop?.();
      app.clear();
    };
  }, [app, press]);

  const toldApp = React.useRef<{
    at: number;
    positionMs: number;
    key: string;
  } | null>(null);
  React.useEffect(() => {
    if (!app || !started) return;
    const key = JSON.stringify([item.Id, title, subtitle, artwork, paused]);
    const tell = () => {
      const { positionMs } = playhead;
      const last = toldApp.current;
      const expected =
        last && last.key === key
          ? last.positionMs + (paused ? 0 : (Date.now() - last.at) * rate)
          : null;
      if (expected != null && Math.abs(expected - positionMs) < DRIFT_MS)
        return;
      toldApp.current = { at: Date.now(), positionMs, key };
      app.update({
        itemId: item.Id!,
        title,
        artist: subtitle ?? '',
        imageUrl: artwork ?? '',
        positionMs,
        durationMs,
        paused,
      });
    };
    tell();
    return playhead.subscribe(tell);
  }, [
    app,
    started,
    item.Id,
    title,
    subtitle,
    artwork,
    paused,
    playhead,
    durationMs,
    rate,
  ]);

  const session =
    !host.player && !app && 'mediaSession' in navigator
      ? navigator.mediaSession
      : null;

  React.useEffect(() => {
    if (!session) return;
    session.metadata = new MediaMetadata({
      title,
      artist: subtitle ?? '',
      artwork: artwork ? [{ src: artwork }] : [],
    });
    return () => {
      session.metadata = null;
    };
  }, [session, title, subtitle, artwork]);

  React.useEffect(() => {
    if (!session) return;
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ['play', () => press({ action: 'play' })],
      ['pause', () => press({ action: 'pause' })],
      ['stop', () => press({ action: 'stop' })],
      [
        'seekbackward',
        (d) => press({ action: 'skip', offset: -(d.seekOffset ?? 10) * 1000 }),
      ],
      [
        'seekforward',
        (d) => press({ action: 'skip', offset: (d.seekOffset ?? 10) * 1000 }),
      ],
      [
        'seekto',
        (d) => press({ action: 'seek', position: (d.seekTime ?? 0) * 1000 }),
      ],
      [
        'previoustrack',
        hasPrevious ? () => press({ action: 'previous' }) : null,
      ],
      ['nexttrack', hasNext ? () => press({ action: 'next' }) : null],
    ];
    for (const [action, handler] of handlers)
      setHandler(session, action, handler);
    return () => {
      for (const [action] of handlers) setHandler(session, action, null);
    };
  }, [session, press, hasPrevious, hasNext]);

  const told = React.useRef<{ at: number; positionMs: number } | null>(null);
  React.useEffect(() => {
    if (!session) return;
    told.current = null;
    session.playbackState = paused ? 'paused' : 'playing';
    return () => {
      session.playbackState = 'none';
    };
  }, [session, paused, rate]);

  React.useEffect(() => {
    if (!session || !durationMs || !Number.isFinite(durationMs)) return;
    const tell = () => {
      const { positionMs } = playhead;
      const last = told.current;
      const expected = last
        ? last.positionMs + (paused ? 0 : (Date.now() - last.at) * rate)
        : null;
      if (expected != null && Math.abs(expected - positionMs) < DRIFT_MS)
        return;
      told.current = { at: Date.now(), positionMs };
      session.setPositionState({
        duration: durationMs / 1000,
        position: Math.min(positionMs, durationMs) / 1000,
        playbackRate: rate,
      });
    };
    tell();
    return playhead.subscribe(tell);
  }, [session, paused, playhead, durationMs, rate]);

  return act;
}
