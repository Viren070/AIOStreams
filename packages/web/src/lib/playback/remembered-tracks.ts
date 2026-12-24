import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/jellyfin/session';
import { firstInLanguages, languageCode, sameLanguage } from '@/lib/languages';
import {
  audioLanguages,
  subtitleLanguages,
  usePlaybackPrefs,
} from '@/lib/jellyfin/user-config';
import type { PlaybackPrefs } from '@/lib/jellyfin/user-config';
import {
  bestOfTypes,
  subtitleType,
  subtitleTypes,
} from '@/lib/subtitles/tracks';
import type { PlayerController, Track } from './controller';
import { audioTypes, betterAudioFor } from './audio-tracks';
import { audioCodes } from './track-picks';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';

/** The user's display preferences under this id hold a pick per title. */
const PREFS_ID = 'aiostreams-web-tracks';
/**
 * `audio|subtitle`: a language code each, `off` for no subtitles, or empty.
 * A subtitle's type can follow its language, as in `eng:forced`.
 */
type Picks = Record<string, string>;
const OFF = 'off';

interface RememberedPick {
  audio?: string;
  subtitle?: string;
}

function ownerOf(item: BaseItemDto): string | undefined {
  if (item.Type === 'Movie' || item.Type === 'TvChannel')
    return item.Id ?? undefined;
  if (item.Type === 'Episode') return item.SeriesId ?? undefined;
  if (item.Type === 'Program') return item.ChannelId ?? undefined;
}

/** Live TV starts without subtitles, whatever the user's languages. */
const settingsFor = (prefs: PlaybackPrefs, item: BaseItemDto): PlaybackPrefs =>
  item.Type === 'TvChannel' || item.Type === 'Program'
    ? { ...prefs, SubtitleMode: 'None' }
    : prefs;

function pickOf(picks: Picks | undefined, ownerId: string): RememberedPick {
  const [audio, subtitle] = (picks?.[ownerId] ?? '').split('|');
  return { audio: audio || undefined, subtitle: subtitle || undefined };
}

function langOf(track: Track | undefined): string | undefined {
  const lang = track?.lang;
  return lang && !/^(und|mul|zxx|mis)$/i.test(lang)
    ? languageCode(lang)
    : undefined;
}

function usePicksKey() {
  const { client, user } = useSession();
  return ['jf', client.base, user.Id, 'remembered-tracks'] as const;
}

export function useRememberedPicks() {
  const { client, user } = useSession();
  return useQuery({
    queryKey: usePicksKey(),
    meta: { cache: 'account' },
    queryFn: async () => {
      const prefs = await client.get<{
        CustomPrefs?: Record<string, string | null>;
      }>(`/DisplayPreferences/${PREFS_ID}`, {
        client: PREFS_ID,
        userId: user.Id,
      });
      // Servers add defaults of their own; a pick always has a `|`.
      return Object.fromEntries(
        Object.entries(prefs.CustomPrefs ?? {}).filter(
          (entry): entry is [string, string] => !!entry[1]?.includes('|')
        )
      ) as Picks;
    },
    staleTime: 5 * 60_000,
  });
}

/** The user's languages, with the ones they picked for this title first. */
export function withRememberedPick(
  settings: PlaybackPrefs,
  picks: Picks | undefined,
  item: BaseItemDto
): PlaybackPrefs {
  const prefs = settingsFor(settings, item);
  const ownerId = ownerOf(item);
  if (!ownerId) return prefs;
  const { audio, subtitle } = pickOf(picks, ownerId);
  const out = { ...prefs };
  if (audio && prefs.RememberAudioSelections !== false) {
    out.AudioLanguages = [
      audio,
      ...audioLanguages(prefs).filter((l) => !sameLanguage(l, audio)),
    ];
    out.AudioLanguagePreference = audio;
    out.PlayDefaultAudioTrack = false;
  }
  if (subtitle && prefs.RememberSubtitleSelections !== false) {
    if (subtitle === OFF) out.SubtitleMode = 'None';
    else {
      const [lang, type] = subtitle.split(':');
      out.SubtitleLanguages = [
        lang,
        ...subtitleLanguages(prefs).filter((l) => !sameLanguage(l, lang)),
      ];
      out.SubtitleLanguagePreference = lang;
      out.SubtitleMode = 'Always';
      if (type)
        out.SubtitleTypes = [
          type,
          ...subtitleTypes(prefs).filter((t) => t !== type),
        ];
    }
  }
  return out;
}

/** The audio language the version plays with the user's settings alone. */
function settingsAudio(prefs: PlaybackPrefs, source: SourceInfo) {
  const tracks = (source.MediaStreams ?? [])
    .filter((s) => s.Type === 'Audio')
    .map((s) => ({
      lang: s.Language ?? undefined,
      title: s.Title ?? undefined,
      default: !!s.IsDefault,
    }));
  const codes = audioCodes(prefs, source);
  const first = firstInLanguages(codes, tracks, (t) => t.lang) ?? tracks[0];
  if (!first) return undefined;
  const played =
    betterAudioFor(
      tracks,
      first,
      audioTypes(prefs),
      codes,
      prefs.PlayDefaultAudioTrack !== false
    ) ?? first;
  return played.lang ? languageCode(played.lang) : undefined;
}

function useSavePick() {
  const { client, user } = useSession();
  const queryClient = useQueryClient();
  const queryKey = usePicksKey();
  return (ownerId: string, change: RememberedPick) => {
    const picks = queryClient.getQueryData<Picks>(queryKey) ?? {};
    const pick = { ...pickOf(picks, ownerId), ...change };
    const entry =
      pick.audio || pick.subtitle
        ? `${pick.audio ?? ''}|${pick.subtitle ?? ''}`
        : '';
    if (entry === (picks[ownerId] ?? '')) return;
    const { [ownerId]: _, ...rest } = picks;
    const next = entry ? { ...rest, [ownerId]: entry } : rest;
    queryClient.setQueryData(queryKey, next);
    // A server may keep a key it is not sent, so a forgotten pick is sent empty.
    void client
      .post(
        `/DisplayPreferences/${PREFS_ID}`,
        {
          Id: PREFS_ID,
          Client: PREFS_ID,
          CustomPrefs: { ...next, ...(entry ? {} : { [ownerId]: '' }) },
        },
        { client: PREFS_ID, userId: user.Id }
      )
      .catch(() => undefined);
  };
}

/**
 * The player, keeping the tracks the user picks as the title's. A pick of
 * what the user's settings would play forgets it.
 */
export function useRememberPicks(
  player: PlayerController,
  item: BaseItemDto,
  source: SourceInfo
): PlayerController {
  const prefs = settingsFor(usePlaybackPrefs().prefs, item);
  const save = useSavePick();
  const ownerId = ownerOf(item);
  if (!ownerId) return player;
  return {
    ...player,
    setAudio: (id) => {
      player.setAudio(id);
      const lang = langOf(player.audioTracks.find((t) => t.id === id));
      if (!lang || prefs.RememberAudioSelections === false) return;
      save(ownerId, {
        audio: lang === settingsAudio(prefs, source) ? undefined : lang,
      });
    },
    setSubtitle: (id) => {
      player.setSubtitle(id);
      if (prefs.RememberSubtitleSelections === false) return;
      if (id === null) {
        save(ownerId, {
          subtitle: prefs.SubtitleMode === 'None' ? undefined : OFF,
        });
        return;
      }
      const track = player.subtitleTracks.find((t) => t.id === id);
      const lang = langOf(track);
      if (!lang) return;
      const typeOf = (t: Track | undefined) => subtitleType(t?.facts ?? {});
      const type = typeOf(track);
      const first = firstInLanguages(
        subtitleLanguages(prefs),
        player.subtitleTracks,
        (t) => t.lang
      );
      const shown =
        langOf(first) === lang
          ? bestOfTypes(
              player.subtitleTracks.filter((t) => langOf(t) === lang),
              (t) => t.facts ?? {},
              prefs
            )
          : undefined;
      const usual =
        prefs.SubtitleMode === 'Always' && !!shown && typeOf(shown) === type;
      save(ownerId, {
        subtitle: usual
          ? undefined
          : type === 'commentary'
            ? lang
            : `${lang}:${type}`,
      });
    },
  };
}
