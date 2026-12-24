import {
  regionFromTitle,
  withRegionalFallbacks,
} from '@aiostreams/core/src/utils/languages';
import { sameLanguage } from '@/lib/languages';
import type { Track } from '@/lib/playback/controller';
import type { MediaStream } from '@/lib/jellyfin/types';

export type TrackKind = 'audio' | 'subtitle';

/** A server stream's title, falling back to DisplayTitle when Title is blank. */
const streamTitle = (stream: MediaStream): string | undefined =>
  stream.Title?.trim() || stream.DisplayTitle?.trim() || undefined;

/** A server stream's language with any region its title gives (for older servers). */
const streamLanguage = (stream: MediaStream): string | undefined =>
  stream.Language
    ? regionFromTitle(stream.Language, streamTitle(stream))
    : undefined;

/** Titles that explicitly name the European variant, so an older server's `por`/`spa` stream isn't confused with `pt-BR`/`es-MX`. */
const EUROPEAN_TITLE =
  /\b(portugal|european|iberian|pt[-_. ]?pt|castilian|spain|espa[nñ]a|es[-_. ]?es)\b/i;

/** Match an older server's plain base tag (`por`/`spa`) to a regional player track (`pt-BR`/`es-MX`). */
const matchesBaseStream = (
  stream: MediaStream,
  trackLang: string | null | undefined
) => {
  const lang = streamLanguage(stream);
  const title = streamTitle(stream);
  if (!lang || !trackLang || (title && EUROPEAN_TITLE.test(title)))
    return false;
  return withRegionalFallbacks([lang]).some((l) => sameLanguage(l, trackLang));
};

/** The version's own streams of a kind, in file order, beside the player's. */
function ownOf(streams: MediaStream[], tracks: Track[], kind: TrackKind) {
  const audio = kind === 'audio';
  return {
    streams: streams.filter(
      (s) =>
        (audio ? s.Type === 'Audio' : s.Type === 'Subtitle') && !s.IsExternal
    ),
    tracks:
      kind === 'audio' ? tracks : tracks.filter((t) => t.origin === 'file'),
  };
}

/**
 * The player's track for a server's stream index: null turns subtitles off,
 * undefined finds none. A file's own track goes by its place among them when
 * both lists count the same, else by language.
 */
export function trackForIndex(
  streams: MediaStream[],
  tracks: Track[],
  kind: TrackKind,
  index: number
): string | null | undefined {
  if (kind === 'subtitle' && index < 0) return null;
  const server = tracks.find((t) => t.id === `server:${index}`);
  if (server) return server.id;
  const own = ownOf(streams, tracks, kind);
  const at = own.streams.findIndex((s) => s.Index === index);
  if (at < 0) return undefined;
  if (own.streams.length === own.tracks.length) return own.tracks[at].id;
  const stream = own.streams[at];
  const lang = streamLanguage(stream);
  return lang
    ? (
        own.tracks.find((t) => sameLanguage(lang, t.lang)) ??
        own.tracks.find((t) => matchesBaseStream(stream, t.lang))
      )?.id
    : undefined;
}

export function indexForTrack(
  streams: MediaStream[],
  tracks: Track[],
  kind: TrackKind,
  id: string | null
): number | undefined {
  if (id === null) return kind === 'subtitle' ? -1 : undefined;
  const server = /^server:(-?\d+)$/.exec(id);
  if (server) return Number(server[1]);
  const own = ownOf(streams, tracks, kind);
  const at = own.tracks.findIndex((t) => t.id === id);
  if (at < 0) return undefined;
  if (own.streams.length === own.tracks.length)
    return own.streams[at].Index ?? undefined;
  const lang = own.tracks[at].lang;
  return lang
    ? ((
        own.streams.find((s) => sameLanguage(lang, streamLanguage(s))) ??
        own.streams.find((s) => matchesBaseStream(s, lang))
      )?.Index ?? undefined)
    : undefined;
}
