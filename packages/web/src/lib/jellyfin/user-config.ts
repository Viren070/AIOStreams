import { t } from '@lingui/core/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/lib/toast';
import { useSettingsLayer } from '@/lib/settings';
import { useSession } from './session';
import type { UserDto } from './types';

export type SubtitleMode =
  'Default' | 'Always' | 'OnlyForced' | 'None' | 'Smart';

export const ORIGINAL_LANGUAGE = 'OriginalLanguage';

/** The playback preferences in Jellyfin's user configuration. */
export interface PlaybackPrefs {
  /** A language code, or `OriginalLanguage`; the first of `AudioLanguages`. */
  AudioLanguagePreference?: string | null;
  /** Tried in order, a list this server keeps beside Jellyfin's one language. */
  AudioLanguages?: string[];
  PlayDefaultAudioTrack?: boolean;
  /** Audio kinds in the order a version's track is picked, a list this server keeps. */
  AudioTypes?: string[];
  SubtitleLanguagePreference?: string | null;
  SubtitleLanguages?: string[];
  SubtitleMode?: SubtitleMode;
  /** Subtitle kinds in the order a version's track is picked, a list this server keeps. */
  SubtitleTypes?: string[];
  /** Off only when false. */
  ListPreferredSubtitlesOnly?: boolean;
  EnableNextEpisodeAutoPlay?: boolean;
  /** Off only when false, as in Jellyfin. */
  RememberAudioSelections?: boolean;
  RememberSubtitleSelections?: boolean;
}

// A server without the lists has only the single language.
const languages = (
  list: string[] | undefined,
  one: string | null | undefined
) => (list?.length ? list : one ? [one] : []);

export const audioLanguages = (prefs: PlaybackPrefs) =>
  languages(prefs.AudioLanguages, prefs.AudioLanguagePreference);

export const subtitleLanguages = (prefs: PlaybackPrefs) =>
  languages(prefs.SubtitleLanguages, prefs.SubtitleLanguagePreference);

type Configuration = NonNullable<UserDto['Configuration']>;

/** Saved on the server, so they follow the user to other devices and apps. */
export function usePlaybackPrefs() {
  const { client, user } = useSession();
  const queryClient = useQueryClient();
  const target = useSettingsLayer()?.userId;
  const queryKey = ['jf', client.base, target ?? user.Id, 'configuration'];
  const query = useQuery({
    queryKey,
    meta: target ? undefined : { cache: 'account' },
    queryFn: async () =>
      target
        ? await client.get<Configuration>(`/Users/${target}/Configuration`)
        : ((await client.get<UserDto>('/Users/Me')).Configuration ?? {}),
    staleTime: 5 * 60_000,
  });
  const save = useMutation({
    mutationFn: (next: Configuration) =>
      target
        ? client.post(`/Users/${target}/Configuration`, next)
        : client.post('/Users/Configuration', next, { userId: user.Id }),
    onMutate: (next) => queryClient.setQueryData(queryKey, next),
    onError: () => {
      toast.error(t`Could not save that setting`);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const prefs = (query.data ?? {}) as PlaybackPrefs;
  // A server can keep a user from changing their own configuration.
  const locked = user.Policy?.EnableUserPreferenceAccess === false;
  return {
    prefs,
    isLoading: query.isLoading,
    locked,
    update: (patch: PlaybackPrefs) => {
      if (!locked)
        save.mutate({ ...(query.data ?? {}), ...patch } as Configuration);
    },
  };
}
