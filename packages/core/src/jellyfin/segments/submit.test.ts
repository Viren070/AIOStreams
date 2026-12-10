import { test, describe, mock, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  getGlobalDispatcher,
  MockAgent,
  setGlobalDispatcher,
  type Dispatcher,
} from 'undici';
// The barrel first, as the server loads it: the providers import it back.
import { SegmentSubmitError, segmentsFor, submitSegment } from '../../index.js';
import { introDbSubmitBody } from './providers/introdb.js';
import { settingsStore } from '../../config/index.js';
import { SettingsRepository } from '../../db/repositories/settings.js';
import type { SegmentLookup } from './types.js';

const BASE = 'https://api.introdb.app';

describe('introDbSubmitBody', () => {
  test('sends an episode in seconds with its season and episode', () => {
    assert.deepEqual(
      introDbSubmitBody({
        type: 'intro',
        imdbId: 'tt0903747',
        season: 1,
        episode: 2,
        startMs: 2500,
        endMs: 58_000,
        tvdbId: 81189,
        tmdbId: 1396,
      }),
      {
        segment_type: 'intro',
        imdb_id: 'tt0903747',
        season: 1,
        episode: 2,
        start_sec: 2.5,
        end_sec: 58,
        tmdb_id: 1396,
        tvdb_id: 81189,
      }
    );
  });

  test('marks a movie and leaves out season and episode', () => {
    assert.deepEqual(
      introDbSubmitBody({
        type: 'post-credits',
        imdbId: 'tt0137523',
        startMs: 7_650_000,
        endMs: 7_800_000,
      }),
      {
        segment_type: 'post-credits',
        imdb_id: 'tt0137523',
        is_movie: true,
        start_sec: 7650,
        end_sec: 7800,
      }
    );
  });
});

describe('submitSegment', () => {
  let agent: MockAgent;
  let previous: Dispatcher;

  before(async () => {
    mock.method(SettingsRepository, 'getAll', async () => []);
    mock.method(SettingsRepository, 'getVersion', async () => 0);
    await settingsStore.initialise();
    agent = new MockAgent();
    agent.disableNetConnect();
    previous = getGlobalDispatcher();
    setGlobalDispatcher(agent);
  });
  after(() => setGlobalDispatcher(previous));

  const answer = (intro: unknown) => ({
    statusCode: 200,
    data: { intro, recap: null, outro: null, post_credits: null },
  });

  const episode = (): SegmentLookup => ({
    kind: 'episode',
    ids: { imdb: 'tt0903747' },
    season: 1,
    episode: 3,
  });

  test('posts with the key and answers with the submission', async () => {
    let sent: { headers: unknown; body: unknown } | undefined;
    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply((req) => {
        sent = { headers: req.headers, body: JSON.parse(String(req.body)) };
        return {
          statusCode: 200,
          data: {
            ok: true,
            submission: { id: 'abc', status: 'pending', weight: 1 },
          },
        };
      });

    const result = await submitSegment(
      episode(),
      { type: 'Intro', startMs: 10_000, endMs: 70_000 },
      'idb_test'
    );
    assert.deepEqual(result, { id: 'abc', status: 'pending' });
    const headers = sent?.headers as Record<string, string>;
    assert.equal(headers['x-api-key'], 'idb_test');
    const body = sent?.body as Record<string, unknown>;
    assert.equal(body.segment_type, 'intro');
    assert.equal(body.imdb_id, 'tt0903747');
    assert.equal(body.season, 1);
    assert.equal(body.episode, 3);
    assert.equal(body.start_sec, 10);
    assert.equal(body.end_sec, 70);
    assert.equal(body.is_movie, undefined);
  });

  test('maps a movie credits scene to post-credits', async () => {
    let body: Record<string, unknown> | undefined;
    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply((req) => {
        body = JSON.parse(String(req.body));
        return { statusCode: 200, data: { ok: true, submission: {} } };
      });
    await submitSegment(
      { kind: 'movie', ids: { imdb: 'tt0137523' } },
      { type: 'PostCredits', startMs: 7_650_000, endMs: 7_800_000 },
      'idb_test'
    );
    assert.equal(body?.segment_type, 'post-credits');
    assert.equal(body?.is_movie, true);
  });

  test('turns a refused key into a 422, never a 401', async () => {
    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply(401, { error: 'Invalid API key' });
    await assert.rejects(
      submitSegment(
        episode(),
        { type: 'Intro', startMs: 0, endMs: 30_000 },
        'idb_bad'
      ),
      (error: unknown) =>
        error instanceof SegmentSubmitError && error.status === 422
    );
  });

  test("passes IntroDB's own reason through", async () => {
    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply(400, { error: 'recap duration must be between 5s and 480s.' });
    await assert.rejects(
      submitSegment(
        episode(),
        { type: 'Recap', startMs: 0, endMs: 2_000 },
        'idb_test'
      ),
      (error: unknown) =>
        error instanceof SegmentSubmitError &&
        error.status === 422 &&
        error.message === 'recap duration must be between 5s and 480s.'
    );
  });

  test('says when the same segment was just submitted', async () => {
    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply(429, { error: 'Rate limited for this segment and episode.' });
    await assert.rejects(
      submitSegment(
        episode(),
        { type: 'Outro', startMs: 1_200_000, endMs: 1_260_000 },
        'idb_test'
      ),
      (error: unknown) =>
        error instanceof SegmentSubmitError && error.status === 429
    );
  });

  test('never follows a redirect with the key', async () => {
    const elsewhere = 'https://elsewhere.example';
    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply(307, '', { headers: { location: `${elsewhere}/submit` } });
    let followed = false;
    agent
      .get(elsewhere)
      .intercept({ path: '/submit', method: 'POST' })
      .reply(() => {
        followed = true;
        return { statusCode: 200, data: { ok: true } };
      });
    await assert.rejects(
      submitSegment(
        episode(),
        { type: 'Intro', startMs: 0, endMs: 10_000 },
        'idb_test'
      ),
      (error: unknown) =>
        error instanceof SegmentSubmitError && error.status === 502
    );
    assert.equal(followed, false);
  });

  test('refuses before sending anything', async () => {
    // The network is off and nothing intercepts, so a request would end as a 502.
    const refused = async (
      lookup: SegmentLookup,
      submission: Parameters<typeof submitSegment>[1],
      status: number
    ) =>
      assert.rejects(
        submitSegment(lookup, submission, 'idb_test'),
        (error: unknown) =>
          error instanceof SegmentSubmitError && error.status === status
      );
    // A type the kind does not take.
    await refused(
      episode(),
      { type: 'PostCredits', startMs: 0, endMs: 10_000 },
      400
    );
    await refused(
      { kind: 'movie', ids: { imdb: 'tt0137523' } },
      { type: 'Intro', startMs: 0, endMs: 10_000 },
      400
    );
    // An end before the start.
    await refused(
      episode(),
      { type: 'Intro', startMs: 50_000, endMs: 40_000 },
      400
    );
    // Before the file starts.
    await refused(
      episode(),
      { type: 'Intro', startMs: -5_000, endMs: 40_000 },
      400
    );
    // Numbered other than IMDb numbers it.
    await refused(
      { kind: 'episode', ids: { kitsu: '1376' }, season: 1, episode: 5 },
      { type: 'Intro', startMs: 0, endMs: 90_000 },
      422
    );
    await refused(
      { kind: 'episode', ids: { tmdb: '1396' }, season: 1, episode: 5 },
      { type: 'Intro', startMs: 0, endMs: 90_000 },
      422
    );
    // Nothing to key it on.
    await refused(
      { kind: 'movie', ids: {} },
      { type: 'Outro', startMs: 0, endMs: 90_000 },
      422
    );
  });

  test('drops the cached lookup, so the next play asks again', async () => {
    const lookup = (): SegmentLookup => ({
      kind: 'episode',
      ids: { imdb: 'tt0000777' },
      season: 2,
      episode: 4,
    });
    const segments = agent
      .get(BASE)
      .intercept({ path: (path) => path.startsWith('/segments?') });
    segments.reply(() => answer(null));
    assert.deepEqual(await segmentsFor(lookup()), []);
    // Past the window in which that lookup's lock hands out its answer.
    await new Promise((resolve) => setTimeout(resolve, 2_100));

    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply(200, { ok: true, submission: { id: 'x', status: 'accepted' } });
    await submitSegment(
      lookup(),
      { type: 'Intro', startMs: 5_000, endMs: 65_000 },
      'idb_test'
    );

    // Straight after: neither the cache nor the lock may answer for IntroDB.
    agent
      .get(BASE)
      .intercept({ path: (path) => path.startsWith('/segments?') })
      .reply(() =>
        answer({ start_ms: 5_000, end_ms: 65_000, submission_count: 1 })
      );
    const after = await segmentsFor(lookup());
    assert.deepEqual(
      after.map((s) => [s.type, s.startMs, s.endMs]),
      [['Intro', 5_000, 65_000]]
    );
  });

  test('a lookup running across a submission keeps none of its answer', async () => {
    const lookup = (): SegmentLookup => ({
      kind: 'episode',
      ids: { imdb: 'tt0000888' },
      season: 1,
      episode: 1,
    });
    let fetching = () => {};
    const fetched = new Promise<void>((resolve) => (fetching = resolve));
    agent
      .get(BASE)
      .intercept({ path: (path) => path.startsWith('/segments?') })
      .reply(() => {
        fetching();
        return answer(null);
      })
      .delay(200);
    const running = segmentsFor(lookup());
    await fetched;

    agent
      .get(BASE)
      .intercept({ path: '/submit', method: 'POST' })
      .reply(200, { ok: true, submission: { id: 'y', status: 'accepted' } });
    await submitSegment(
      lookup(),
      { type: 'Intro', startMs: 5_000, endMs: 65_000 },
      'idb_test'
    );
    assert.deepEqual(await running, []);
    // Past the window in which that lookup's lock hands out its answer.
    await new Promise((resolve) => setTimeout(resolve, 2_100));

    agent
      .get(BASE)
      .intercept({ path: (path) => path.startsWith('/segments?') })
      .reply(() =>
        answer({ start_ms: 5_000, end_ms: 65_000, submission_count: 1 })
      );
    const after = await segmentsFor(lookup());
    assert.deepEqual(
      after.map((s) => [s.type, s.startMs, s.endMs]),
      [['Intro', 5_000, 65_000]]
    );
  });
});
