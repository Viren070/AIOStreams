import React from 'react';

/**
 * Card text is translated into the card language. AIOStreams has no AI key of
 * its own, so this uses the same free public translator Harbor falls back to
 * when no AI key is set. Results are cached in localStorage so a title is
 * translated only once.
 */

const GOOGLE_URL = 'https://clients5.google.com/translate_a/t';
const GOOGLE_CHUNK = 1200;
const CACHE_KEY = 'aiostreams-web-discord-translations-v1';
const CACHE_LIMIT = 600;

function targetBase(language: string): string {
  return language.trim().toLowerCase().split('-')[0] ?? '';
}

function splitForGoogle(text: string): string[] {
  if (text.length <= GOOGLE_CHUNK) return [text];
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > GOOGLE_CHUNK) {
    const window = rest.slice(0, GOOGLE_CHUNK);
    const sentence = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('! '),
      window.lastIndexOf('? '),
      window.lastIndexOf('\n')
    );
    const space = window.lastIndexOf(' ');
    const cut =
      sentence > GOOGLE_CHUNK / 2
        ? sentence + 1
        : space > 0
          ? space
          : GOOGLE_CHUNK;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function parseGoogle(data: unknown): { text: string; detected?: string } | null {
  const first = Array.isArray(data) ? data[0] : null;
  if (typeof first === 'string') return { text: first };
  if (Array.isArray(first) && typeof first[0] === 'string') {
    return {
      text: first[0],
      detected: typeof first[1] === 'string' ? first[1] : undefined,
    };
  }
  if (Array.isArray(first) && Array.isArray(first[0])) {
    const text = first
      .map((segment) => (Array.isArray(segment) ? String(segment[0] ?? '') : ''))
      .join('');
    return { text };
  }
  return null;
}

/** Translates text with the public translator. Returns null on any failure. */
async function googleTranslate(
  text: string,
  target: string
): Promise<string | null> {
  const pieces = splitForGoogle(text);
  let joined = '';
  for (const piece of pieces) {
    const params = new URLSearchParams({
      client: 'dict-chrome-ex',
      sl: 'auto',
      tl: target,
      q: piece,
    });
    const res = await fetch(`${GOOGLE_URL}?${params}`, {
      signal: AbortSignal.timeout(12000),
    }).catch(() => null);
    if (!res?.ok) return null;
    const data = (await res.json().catch(() => null)) as unknown;
    const parsed = parseGoogle(data);
    if (!parsed?.text.trim()) return null;
    if (
      pieces.length === 1 &&
      parsed.detected &&
      targetBase(parsed.detected) === target
    )
      return text;
    joined += (joined ? ' ' : '') + parsed.text.trim();
  }
  return joined.trim() || null;
}

let cache: Map<string, string> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function loadCache(): Map<string, string> {
  if (cache) return cache;
  cache = new Map();
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'string') cache.set(key, value);
      }
    }
  } catch {
    /* a broken cache only means a new translation request */
  }
  return cache;
}

function saveCache(): void {
  if (saveTimer != null) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!cache) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(cache)));
    } catch {
      /* quota full: keep the in-memory cache only */
    }
  }, 600);
}

function cacheKey(language: string, text: string): string {
  return `${language}\u0000${text}`;
}

function remember(key: string, value: string): void {
  const map = loadCache();
  map.delete(key);
  map.set(key, value);
  while (map.size > CACHE_LIMIT) {
    const oldest = map.keys().next().value;
    if (oldest == null) break;
    map.delete(oldest);
  }
  saveCache();
}

function cached(language: string, text: string): string | null {
  return loadCache().get(cacheKey(language, text)) ?? null;
}

/** Translates one text into the language. Undefined target or English returns the text. */
export async function translateCardText(
  text: string,
  language: string
): Promise<string> {
  const raw = text.trim();
  const target = targetBase(language);
  if (!raw || !target || target === 'en') return text;
  const key = cacheKey(target, raw);
  const hit = cached(target, raw);
  if (hit) return hit;
  const result = await googleTranslate(raw, target);
  if (!result || result === raw) return text;
  remember(key, result);
  return result;
}

/** A card text translated into the card language, after it is fetched. */
export function useTranslatedText(
  text: string | null | undefined,
  language: string,
  enabled = true
): string {
  const raw = text?.trim() ?? '';
  const target = targetBase(language);
  const on = enabled && !!raw && !!target && target !== 'en';
  const [translated, setTranslated] = React.useState<string | null>(() =>
    on ? cached(target, raw) : null
  );

  React.useEffect(() => {
    if (!on) {
      setTranslated(null);
      return;
    }
    const hit = cached(target, raw);
    setTranslated(hit);
    if (hit) return;
    let cancelled = false;
    void translateCardText(raw, language)
      .then((result) => {
        if (!cancelled && result && result !== raw) setTranslated(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [raw, target, language, on]);

  return translated ?? raw;
}
