import {
  regionFromTitle,
  withRegionalFallbacks,
} from '@aiostreams/core/src/utils/languages';
import { otherRegion, sameLanguage } from '@/lib/languages';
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

/** A player track whose engine gave only a base language and no title to read a region from. */
const lacksRegionalMetadata = (track: Track): boolean =>
  !!track.lang &&
  !/[-_]/.test(track.lang) &&
  !track.facts?.title?.trim() &&
  !track.detail?.trim();

const single = <T>(items: T[]): T | undefined =>
  items.length === 1 ? items[0] : undefined;

const sameFamily = (
  a: string | null | undefined,
  b: string | null | undefined
): boolean => sameLanguage(a, b) || otherRegion(a, b);

/** Unambiguous 1-to-1 language-family fallback when the player lacks regional metadata. */
const rawMatch = (
  streams: MediaStream[],
  tracks: Track[],
  lang: string | null | undefined
) => {
  if (!lang) return undefined;
  const stream = single(
    streams.filter((s) => sameFamily(lang, streamLanguage(s)))
  );
  const track = single(tracks.filter((t) => sameFamily(lang, t.lang)));
  return stream && track && lacksRegionalMetadata(track)
    ? { stream, track }
    : undefined;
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
        own.tracks.find((t) => matchesBaseStream(stream, t.lang)) ??
        rawMatch(own.streams, own.tracks, lang)?.track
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
  const track = own.tracks[at];
  const lang = track.lang;
  return lang
    ? ((
        own.streams.find((s) => sameLanguage(lang, streamLanguage(s))) ??
        own.streams.find((s) => matchesBaseStream(s, lang)) ??
        (lacksRegionalMetadata(track)
          ? rawMatch(own.streams, own.tracks, lang)?.stream
          : undefined)
      )?.Index ?? undefined)
    : undefined;
}
