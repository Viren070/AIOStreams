import type { ParsedStream, UserData } from '../db/schemas.js';
import { cuesToSrt, type Cue } from '../jellyfin/subtitles.js';
import { constants } from '../utils/index.js';
import { languageToIso6392, normaliseLanguage } from '../utils/languages.js';

export const MAX_EMBEDDED_SUB_TRACKS = 3;
export const NOTICE_AFTER_MS = 75_000;

const NOTICE_TEXT =
  'Preparing embedded subtitles… select this subtitle track again in a few minutes.';
const NOTICE_SHOWN_MS = 10_000;
const MINUTE_MS = 60_000;
// Cue-less media or unknown duration: long enough to outlast any film
const DEFAULT_MESSAGE_MS = 4 * 3_600_000;
const DEFAULT_CUE_MS = 3000;
const MIN_CUE_INTERVAL_MS = 120_000;

export interface SubtitleLanguage {
  name: string;
  iso6392: string;
}

const NON_LANGUAGES = new Set(['Dual Audio', 'Multi', 'Original', 'Unknown']);

/** Spanish for Latino: MKV tags carry the language, not the regional variant. */
function toLanguageName(name: string): string {
  return name === 'Latino' ? 'Spanish' : name;
}

/** The languages to announce, most preferred first. */
export function preferredSubtitleLanguages(
  userData: Pick<UserData, 'preferredSubtitles' | 'preferredLanguages'>
): SubtitleLanguage[] {
  const preferred = userData.preferredSubtitles?.length
    ? userData.preferredSubtitles
    : (userData.preferredLanguages ?? []);
  const names = new Set(
    preferred.filter((l) => !NON_LANGUAGES.has(l)).map(toLanguageName)
  );
  const languages: SubtitleLanguage[] = [];
  for (const name of names) {
    const iso6392 = languageToIso6392(name);
    if (iso6392) languages.push({ name, iso6392 });
  }
  return languages.slice(0, MAX_EMBEDDED_SUB_TRACKS);
}

const NON_MATROSKA_EXTENSION = /\.(mp4|m4v|avi|ts|wmv|mov)$/i;

export function isEmbeddedSubsEligible(stream: ParsedStream): boolean {
  return (
    stream.service?.id === constants.REALDEBRID_SERVICE &&
    stream.service.cached === true &&
    !!stream.url &&
    stream.proxied !== true &&
    !(stream.filename && NON_MATROSKA_EXTENSION.test(stream.filename))
  );
}

/** MKV tags come as 639-2/B or /T, 639-1 or BCP47 with a region (es-419). */
export function matchesLanguage(
  trackLanguage: string,
  iso6392: string
): boolean {
  // 639-2 with a region (spa-ES) isn't understood whole: fall back to its language part
  const name =
    normaliseLanguage(trackLanguage) ??
    normaliseLanguage(trackLanguage.split(/[-_]/)[0]);
  return !!name && languageToIso6392(toLanguageName(name)) === iso6392;
}

const TEXT_CODECS = new Set([
  'S_TEXT/UTF8',
  'S_TEXT/ASS',
  'S_TEXT/SSA',
  'S_TEXT/ASCII',
]);

export function isTextSubtitle(codecId: string): boolean {
  return TEXT_CODECS.has(codecId);
}

// Releases often flag forced tracks only in the name ("Forzados", "Signs & Songs")
const FORCED_NAME = /forced|forzad|signs/i;

/** The full track among same-language candidates; a forced one only if it is all there is. */
export function preferFullTrack<T extends { forced: boolean; name?: string }>(
  candidates: T[]
): T | undefined {
  return (
    candidates.find((t) => !t.forced && !FORCED_NAME.test(t.name ?? '')) ??
    candidates[0]
  );
}

/** The displayed text of one subtitle block. */
export function blockText(codecId: string, payload: Uint8Array): string {
  const raw = new TextDecoder('utf-8').decode(payload);
  return withoutBlankLines(
    codecId === 'S_TEXT/ASS' || codecId === 'S_TEXT/SSA' ? assText(raw) : raw
  );
}

/** A blank line ends an SRT cue, so the text after it would be lost. */
function withoutBlankLines(text: string): string {
  return text
    .split(/\r?\n|\r/)
    .filter((line) => line.trim() !== '')
    .join('\n');
}

/** The Text field of an ASS/SSA block, without override tags. */
function assText(raw: string): string {
  // ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text: the text may hold commas
  let index = -1;
  for (let i = 0; i < 8; i++) {
    index = raw.indexOf(',', index + 1);
    if (index === -1) return '';
  }
  return withoutDrawings(raw.slice(index + 1))
    .replace(/\\[Nn]/g, '\n')
    .replace(/\\h/g, ' ');
}

/** Drops override tags and the vector drawings between {\p1} and {\p0} (sign typesetting). */
function withoutDrawings(assText: string): string {
  let drawing = false;
  let out = '';
  // Split with a capture group: odd parts are the {…} override blocks
  assText.split(/(\{[^}]*\})/).forEach((part, i) => {
    if (i % 2 === 0) {
      if (!drawing) out += part;
      return;
    }
    const scale = [...part.matchAll(/\\p(\d+)/g)].at(-1)?.[1];
    if (scale !== undefined) drawing = Number(scale) > 0;
  });
  return out;
}

/** A cue index with far fewer entries than the runtime allows can't give every line. */
export function isCueIndexComplete(
  cueCount: number,
  durationMs: number | undefined
): boolean {
  if (cueCount <= 0) return false;
  return (
    durationMs === undefined || cueCount >= durationMs / MIN_CUE_INTERVAL_MS
  );
}

export const NOT_EXTRACTABLE_MESSAGE =
  "Embedded subtitles in this file can't be extracted quickly";
export const LOAD_FAILED_MESSAGE = "Couldn't load embedded subtitles";

export function noLanguageMessage(languageName: string): string {
  return `No embedded subtitles in ${languageName}`;
}

/** A zero, negative or unknown runtime would make the message invisible. */
function messageLengthMs(durationMs: number | undefined): number {
  return durationMs !== undefined &&
    Number.isFinite(durationMs) &&
    durationMs > 0
    ? durationMs
    : DEFAULT_MESSAGE_MS;
}

/** A single cue covering the whole runtime. */
export function messageSrt(text: string, durationMs?: number): string {
  return cuesToSrt([{ startMs: 0, endMs: messageLengthMs(durationMs), text }]);
}

/** The notice shown 10 s at the start of every minute, so it is seen wherever playback starts. */
export function noticeSrt(durationMs?: number): string {
  const total = messageLengthMs(durationMs);
  const cues: Cue[] = [];
  for (let start = 0; start < total; start += MINUTE_MS) {
    cues.push({
      startMs: start,
      endMs: Math.min(start + NOTICE_SHOWN_MS, total),
      text: NOTICE_TEXT,
    });
  }
  return cuesToSrt(cues);
}

export function cuesFromBlocks(
  blocks: { timeMs: number; durationMs?: number; text: string }[]
): Cue[] {
  const sorted = blocks
    .filter((b) => b.text.trim() !== '')
    .sort((a, b) => a.timeMs - b.timeMs);
  return sorted.map((b, i) => {
    // Blocks sharing a start time all last until the next later one: a zero gap would hide them
    let j = i + 1;
    while (sorted[j] && sorted[j].timeMs === b.timeMs) j++;
    const next = sorted[j];
    const lengthMs =
      b.durationMs !== undefined && b.durationMs > 0
        ? b.durationMs
        : next
          ? next.timeMs - b.timeMs
          : DEFAULT_CUE_MS;
    return { startMs: b.timeMs, endMs: b.timeMs + lengthMs, text: b.text };
  });
}
