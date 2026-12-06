import type { ParsedStream, Subtitle, UserData } from '../db/schemas.js';
import { constants, createLogger } from '../utils/index.js';
import {
  isEmbeddedSubsEligible,
  preferredSubtitleLanguages,
  type SubtitleLanguage,
} from './domain.js';
import {
  encodeEmbeddedSubsPayload,
  type EmbeddedSubsPayload,
} from './payload.js';
import { defaultEmbeddedSubsDeps, prewarmEmbeddedSubtitle } from './service.js';

const logger = createLogger('embedded-subs');

export function buildEmbeddedSubtitleUrl(
  baseUrl: string,
  payload: string,
  iso6392: string
): string {
  return `${baseUrl}/api/v1/debrid/subtitles/${payload}/${iso6392}.srt`;
}

function realDebridApiKey(userData: UserData): string | undefined {
  const apiKey = userData.services?.find(
    (s) => s.id === constants.REALDEBRID_SERVICE && s.enabled !== false
  )?.credentials?.apiKey;
  return typeof apiKey === 'string' ? apiKey : undefined;
}

function toPayload(
  stream: ParsedStream,
  language: SubtitleLanguage,
  apiKey: string
): EmbeddedSubsPayload {
  return {
    target: stream.url!,
    iso6392: language.iso6392,
    name: language.name,
    apiKey,
  };
}

/** What the listing and the prewarm need; undefined when the option can't apply. */
function listingInputs(
  userData: UserData
): { apiKey: string; languages: SubtitleLanguage[] } | undefined {
  if (!userData.embeddedSubtitles) return undefined;
  const apiKey = realDebridApiKey(userData);
  if (!apiKey) return undefined;
  const languages = preferredSubtitleLanguages(userData);
  return languages.length ? { apiKey, languages } : undefined;
}

/** One embedded subtitle per preferred language on each eligible stream; never mutates. */
export function addEmbeddedSubtitleTracks(
  streams: ParsedStream[],
  userData: UserData,
  baseUrl: string
): ParsedStream[] {
  const inputs = listingInputs(userData);
  if (!inputs) return streams;
  return streams.map((stream) => {
    if (!isEmbeddedSubsEligible(stream)) return stream;
    const tracks: Subtitle[] = inputs.languages.map((language) => ({
      id: `embedded-${language.iso6392}`,
      url: buildEmbeddedSubtitleUrl(
        baseUrl,
        encodeEmbeddedSubsPayload(toPayload(stream, language, inputs.apiKey)),
        language.iso6392
      ),
      lang: language.iso6392,
      label: `${language.name} (embedded)`,
    }));
    return { ...stream, subtitles: [...(stream.subtitles ?? []), ...tracks] };
  });
}

/** The track a prewarm should extract: first eligible stream, most preferred language. */
export function firstEligiblePayload(
  streams: ParsedStream[],
  userData: UserData
): EmbeddedSubsPayload | undefined {
  const inputs = listingInputs(userData);
  if (!inputs) return undefined;
  const stream = streams.find(isEmbeddedSubsEligible);
  return stream && toPayload(stream, inputs.languages[0], inputs.apiKey);
}

/** Fire-and-forget: starts extracting the most likely embedded subtitle; never throws. */
export function prewarmEmbeddedSubtitles(
  streams: ParsedStream[],
  userData: UserData
): void {
  try {
    const payload = firstEligiblePayload(streams, userData);
    if (payload) {
      prewarmEmbeddedSubtitle(payload, defaultEmbeddedSubsDeps(userData.ip));
    }
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      'embedded subtitle prewarm failed'
    );
  }
}
