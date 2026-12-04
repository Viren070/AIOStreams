import type { Meta, MetaPreview, RatingSource } from '../db/schemas.js';
import { fillTemplate, placeholderValues } from '../poster/custom.js';
import { Cache } from '../utils/cache.js';
import { fetchRemoteCapped } from '../utils/http/safe-fetch.js';
import { createLogger } from '../logging/logger.js';
import { parseYear, providerIdsFrom, type Score } from './enrichment.js';

const logger = createLogger('jellyfin');

const HIT_TTL = 6 * 60 * 60;
const MISS_TTL = 10 * 60;
const TIMEOUT_MS = 3500;
// shortcut: one queue for all users, so a slow source delays the others; cap per host if that shows.
const BACKGROUND_LIMIT = 3;
const QUEUE_LIMIT = 500;

/** `{}` is a remembered miss. */
type Rating = { value?: number; scale?: number };

const cache = Cache.getInstance<string, Rating>('customRating');
const inFlight = new Map<string, Promise<Rating>>();
const queued = new Set<string>();
let running = 0;

function ratingSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** `{ value, scale? }` from a 2xx JSON body; anything else is no rating. */
export function parseRating(body: string): Rating {
  try {
    const json = JSON.parse(body);
    const scale = json?.scale ?? 10;
    const value = json?.value;
    if (
      typeof value === 'number' &&
      typeof scale === 'number' &&
      scale > 0 &&
      value >= 0 &&
      value <= scale
    )
      return { value, scale };
  } catch {}
  return {};
}

async function fetchRating(url: string): Promise<Rating> {
  try {
    const res = await fetchRemoteCapped(url, {
      maxBytes: 4096,
      timeoutMs: TIMEOUT_MS,
      // The timeout is per hop.
      maxRedirects: 1,
      // The connection guard still applies `ALLOW_PRIVATE_URLS`.
      allowPrivateHosts: true,
    });
    return res.notModified ? {} : parseRating(res.body.toString('utf8'));
  } catch (err) {
    logger.debug(
      // The URL may carry a key.
      {
        host: URL.canParse(url) ? new URL(url).host : undefined,
        err: err instanceof Error ? err.message : String(err),
      },
      'custom rating failed'
    );
    return {};
  }
}

function load(url: string): Promise<Rating> {
  queued.delete(url);
  let pending = inFlight.get(url);
  if (!pending) {
    pending = fetchRating(url).then(async (rating) => {
      await cache
        .set(
          url,
          rating,
          rating.value === undefined ? MISS_TTL : HIT_TTL,
          // Readable before `inFlight` lets the next request fetch again.
          true
        )
        .catch(() => undefined);
      return rating;
    });
    pending.finally(() => inFlight.delete(url)).catch(() => undefined);
    inFlight.set(url, pending);
  }
  return pending;
}

function drain(): void {
  while (running < BACKGROUND_LIMIT && queued.size) {
    const url = queued.values().next().value!;
    running++;
    void load(url).finally(() => {
      running--;
      drain();
    });
  }
}

function enqueue(url: string): void {
  if (inFlight.has(url) || queued.size >= QUEUE_LIMIT) return;
  queued.add(url);
  drain();
}

async function lookup(url: string, wait: boolean): Promise<Rating> {
  const cached = await cache.get(url).catch(() => undefined);
  if (cached) return cached;
  if (wait) return load(url);
  enqueue(url);
  return {};
}

/**
 * The meta with the user's rating sources added to its `ratings`. `wait`
 * fetches a missing rating now; otherwise only the cache answers and misses
 * are fetched in the background for the next request.
 */
export async function withCustomRatings<T extends MetaPreview | Meta>(
  sources: RatingSource[] | undefined,
  meta: T,
  wait: boolean
): Promise<T> {
  if (!sources?.length || (meta.type !== 'movie' && meta.type !== 'series'))
    return meta;
  const values = await placeholderValues(meta.type, meta.id);
  const declared = providerIdsFrom(meta as Record<string, unknown>);
  if (!values.get('imdb_id')) values.set('imdb_id', declared.Imdb);
  if (!values.get('tmdb_id')) values.set('tmdb_id', declared.Tmdb);
  const loose = meta as Record<string, unknown>;
  values.set('title', meta.name ?? undefined);
  const year =
    parseYear(loose.year) ??
    parseYear(meta.releaseInfo) ??
    parseYear(loose.released);
  values.set('year', year ? String(year) : undefined);

  // A merged parent config can repeat a name; the later (child) entry wins.
  const unique = new Map(sources.map((s) => [ratingSlug(s.name), s]));
  const scores = await Promise.all(
    [...unique.values()].map(async (source): Promise<Score | undefined> => {
      const url = fillTemplate(source.url, values);
      if (!url) return undefined;
      const { value, scale = 10 } = await lookup(url, wait);
      if (value === undefined) return undefined;
      return {
        source: ratingSlug(source.name),
        name: source.name,
        ...(source.icon && { icon: source.icon }),
        value,
        scale,
      };
    })
  );
  const found = scores.filter((s) => s !== undefined);
  if (!found.length) return meta;
  // `readEnrichment` reads these after the meta's own ratings, so they come last.
  const extras = (loose.app_extras ?? {}) as Record<string, unknown>;
  const listed = Array.isArray(extras.ratings) ? extras.ratings : [];
  return {
    ...meta,
    app_extras: { ...extras, ratings: [...listed, ...found] },
  };
}
