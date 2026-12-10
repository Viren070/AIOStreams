import { appConfig } from '../../../index.js';
import { makeRequest } from '../../../utils/http/index.js';
import type {
  ProviderContext,
  Segment,
  SegmentLookup,
  SegmentProvider,
  SegmentType,
} from '../types.js';

interface IntroDbSegment {
  start_ms?: number | null;
  end_ms?: number | null;
  start_sec?: number | null;
  end_sec?: number | null;
  confidence?: number | null;
  submission_count?: number | null;
}

interface IntroDbResponse {
  intro?: IntroDbSegment | null;
  recap?: IntroDbSegment | null;
  outro?: IntroDbSegment | null;
  post_credits?: IntroDbSegment | null;
}

type Field = 'intro' | 'recap' | 'outro';

const EPISODE_FIELDS: [Field, SegmentType][] = [
  ['intro', 'Intro'],
  ['recap', 'Recap'],
  ['outro', 'Outro'],
];

/** Movies only define end credits; stray intro rows sit inside the credits. */
const MOVIE_FIELDS: [Field, SegmentType][] = [['outro', 'Outro']];

function msOf(ms: unknown, sec: unknown): number | null {
  if (typeof ms === 'number' && Number.isFinite(ms)) return ms;
  if (typeof sec === 'number' && Number.isFinite(sec)) return sec * 1000;
  return null;
}

/**
 * IMDb-keyed. Episodes need season and episode (a 400 without), movies need
 * `is_movie`. An unknown title answers 200 with null fields rather than an error.
 */
export const introDbProvider: SegmentProvider = {
  id: 'introdb',
  name: 'IntroDB',
  defaultBaseUrl: 'https://api.introdb.app',
  kinds: ['episode', 'movie'],
  idKeys: ['imdb'],

  supports(lookup) {
    if (!lookup.ids.imdb) return false;
    return (
      lookup.kind === 'movie' ||
      (lookup.season != null && lookup.episode != null)
    );
  },

  async fetch(lookup: SegmentLookup, ctx: ProviderContext) {
    const movie = lookup.kind === 'movie';
    const params = new URLSearchParams({ imdb_id: String(lookup.ids.imdb) });
    if (movie) {
      params.set('is_movie', 'true');
    } else {
      params.set('season', String(lookup.season));
      params.set('episode', String(lookup.episode));
    }
    const response = await makeRequest(
      `${ctx.baseUrl.replace(/\/+$/, '')}/segments?${params}`,
      {
        timeout: ctx.timeoutMs,
        headers: {
          accept: 'application/json',
          'user-agent': appConfig.http.defaultUserAgent,
        },
      }
    );
    if (!response.ok) return [];
    const body = (await response.json()) as IntroDbResponse;
    const stingerMs = msOf(
      body?.post_credits?.start_ms,
      body?.post_credits?.start_sec
    );

    const out: Segment[] = [];
    for (const [field, type] of movie ? MOVIE_FIELDS : EPISODE_FIELDS) {
      const raw = body?.[field];
      if (!raw) continue;
      const startMs = msOf(raw.start_ms, raw.start_sec);
      let endMs = msOf(raw.end_ms, raw.end_sec);
      if (startMs === null || endMs === null) continue;
      // Skipping the credits must land on a mid-credits scene, not past it.
      if (
        type === 'Outro' &&
        stingerMs !== null &&
        stingerMs > startMs &&
        stingerMs < endMs
      )
        endMs = stingerMs;
      // Agreement, not accuracy: never which release was being watched.
      if (
        typeof raw.confidence === 'number' &&
        raw.confidence < ctx.minConfidence
      )
        continue;
      if ((raw.submission_count ?? 0) < ctx.minSubmissions) continue;
      out.push({ type, startMs, endMs, provider: 'introdb' });
    }
    return out;
  },
};

/** What IntroDB's `POST /submit` takes as `segment_type`. */
export type IntroDbSegmentType = 'intro' | 'recap' | 'outro' | 'post-credits';

export interface IntroDbSubmission {
  type: IntroDbSegmentType;
  imdbId: string;
  /** Absent for a movie. */
  season?: number;
  episode?: number;
  startMs: number;
  endMs: number;
  /** Series ids for an episode, the movie's for a movie; optional hints. */
  tmdbId?: number;
  tvdbId?: number;
}

export interface IntroDbSubmitResult {
  id: string | null;
  /** `pending`, `accepted` or `rejected`, as IntroDB says. */
  status: string | null;
}

/**
 * A submission refused before or by IntroDB, with the reason. From here
 * `status` is IntroDB's; `submitSegment` maps it to what the app is answered
 * with, never a 401: that would read as the app's own session ending.
 */
export class SegmentSubmitError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'SegmentSubmitError';
  }
}

interface IntroDbSubmitResponse {
  ok?: boolean;
  error?: string;
  submission?: { id?: string; status?: string } | null;
}

/** The body `POST /submit` takes: seconds, and season/episode only for an episode. */
export function introDbSubmitBody(
  submission: IntroDbSubmission
): Record<string, unknown> {
  const movie = submission.season == null || submission.episode == null;
  const body: Record<string, unknown> = {
    segment_type: submission.type,
    imdb_id: submission.imdbId,
    start_sec: Math.round(submission.startMs) / 1000,
    end_sec: Math.round(submission.endMs) / 1000,
  };
  if (movie) {
    body.is_movie = true;
  } else {
    body.season = submission.season;
    body.episode = submission.episode;
  }
  if (submission.tmdbId) body.tmdb_id = submission.tmdbId;
  if (submission.tvdbId) body.tvdb_id = submission.tvdbId;
  return body;
}

/**
 * Submits as the key's account. IntroDB answers 400 with its reason for a
 * payload it rejects (a length out of range, an episode it does not know),
 * 401 for a bad key and 429 for a second submission of the same segment
 * within five minutes.
 */
export async function submitToIntroDb(
  submission: IntroDbSubmission,
  apiKey: string,
  ctx: Pick<ProviderContext, 'baseUrl' | 'timeoutMs'>
): Promise<IntroDbSubmitResult> {
  const response = await makeRequest(
    `${ctx.baseUrl.replace(/\/+$/, '')}/submit`,
    {
      method: 'POST',
      timeout: ctx.timeoutMs,
      // Its 429 is per segment and episode, not a limit on the key or host.
      ignoreCooldown: true,
      // A redirect fails rather than carry the key to wherever it points.
      redirect: 'manual',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'user-agent': appConfig.http.defaultUserAgent,
        'x-api-key': apiKey,
      },
      body: JSON.stringify(introDbSubmitBody(submission)),
    }
  );
  const body = (await response
    .json()
    .catch(() => null)) as IntroDbSubmitResponse | null;
  if (!response.ok) {
    throw new SegmentSubmitError(
      response.status,
      (typeof body?.error === 'string' && body.error) ||
        `IntroDB answered ${response.status}`
    );
  }
  return {
    id: body?.submission?.id ?? null,
    status: body?.submission?.status ?? null,
  };
}
