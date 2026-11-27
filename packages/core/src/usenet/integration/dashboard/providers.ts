import { settingsStore } from '../../../config/index.js';
import { createLogger } from '../../../logging/logger.js';
import { UsenetMetricsRepository } from '../../../db/index.js';
import { engineNotRunning, engineProgram } from '../../../engine/index.js';
import { UsenetEngine, engineProvider } from '../../engine/index.js';
import { fetchNzb } from '../library.js';
import type { ProviderSetting } from './types.js';

const logger = createLogger('usenet/dashboard');

/** Placeholder returned/accepted in place of a stored provider password. */
export const PROVIDER_SECRET_MASK = '__stored__';

/** Provider config with the password redacted for the dashboard. */
export interface MaskedProvider extends Omit<ProviderSetting, 'password'> {
  /** True when a password is stored (the value itself is never returned). */
  hasPassword: boolean;
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
  code?: string;
}

export interface ProviderSpeedTestResult {
  ok: boolean;
  /** Download rate in bytes/second over the steady-state window. */
  bytesPerSec?: number;
  /** Bytes counted during the steady-state measurement window. */
  bytes?: number;
  /** Duration of the steady-state measurement window, ms. */
  durationMs?: number;
  /** Number of articles fetched. */
  segments?: number;
  /** In-flight BODY commands per connection (NNTP pipelining). */
  pipelineDepth?: number;
  /** Connections fanned out across (parallel width = connections × depth). */
  connections?: number;
  error?: string;
  code?: string;
}

type ProviderInput = Partial<ProviderSetting> & { password?: string };

function storedProviders(): ProviderSetting[] {
  return settingsStore.current.usenet?.providers ?? [];
}

/** Read configured providers (passwords masked) for the dashboard editor. */
export function getUsenetProviders(): MaskedProvider[] {
  return storedProviders().map(({ password, ...rest }) => ({
    ...rest,
    hasPassword: !!password,
  }));
}

/**
 * Persist the provider list. Any provider whose password equals
 * {@link PROVIDER_SECRET_MASK} keeps its previously-stored password (matched by
 * id), so the editor never has to round-trip secrets. Validation + encryption
 * happen in the settings store; the engine takes the change from there.
 */
export async function saveUsenetProviders(
  incoming: ProviderInput[],
  username?: string
): Promise<void> {
  const byId = new Map(storedProviders().map((p) => [p.id, p]));
  const merged = incoming.map((p) => {
    const prev = p.id ? byId.get(p.id) : undefined;
    const password =
      p.password === PROVIDER_SECRET_MASK || p.password === undefined
        ? prev?.password
        : p.password;
    return { ...p, password };
  });
  await settingsStore.set('usenet.providers', merged, username);
}

/** The provider as edited, with a masked password and missing fields from the saved one. */
function resolveProvider(provider: ProviderInput): ProviderSetting | undefined {
  const saved = provider.id
    ? storedProviders().find((p) => p.id === provider.id)
    : undefined;
  const password =
    provider.password === PROVIDER_SECRET_MASK ||
    provider.password === undefined
      ? saved?.password
      : provider.password;
  const host = provider.host ?? saved?.host;
  const port = provider.port ?? saved?.port;
  if (!host || !port) return undefined;
  return {
    id: provider.id ?? 'test',
    name: provider.name ?? saved?.name,
    host,
    port,
    tls: provider.tls ?? saved?.tls ?? false,
    tlsSkipVerify: provider.tlsSkipVerify ?? saved?.tlsSkipVerify,
    username: provider.username ?? saved?.username,
    password,
    maxConnections: provider.maxConnections ?? saved?.maxConnections ?? 8,
    priority: 0,
    isBackup: false,
    enabled: true,
    pipelineDepth: provider.pipelineDepth ?? saved?.pipelineDepth,
  };
}

/** The engine program's usenet half, for checks that need no saved providers. */
async function checksEngine(): Promise<UsenetEngine | undefined> {
  const program = await engineProgram();
  return program && new UsenetEngine(program);
}

/**
 * Test a single provider connection: sign in, then time an answer once the
 * connection is up, so `latencyMs` is the server's responsiveness rather than
 * connection setup.
 */
export async function testUsenetProvider(
  provider: ProviderInput
): Promise<ProviderTestResult> {
  const config = resolveProvider(provider);
  if (!config) {
    return { ok: false, error: 'host and port are required', code: 'invalid' };
  }
  const engine = await checksEngine();
  if (!engine) {
    return { ok: false, error: engineNotRunning('usenet'), code: 'engine' };
  }
  try {
    const answer = await engine.testProvider({
      ...engineProvider(config),
      connections: 1,
    });
    if (!answer.ok) {
      logger.debug(
        { host: config.host, code: answer.code, error: answer.error },
        'provider test failed'
      );
    }
    return answer;
  } catch (err) {
    return { ok: false, error: (err as Error).message, code: 'unknown' };
  }
}

// --- Provider speed test ----------------------------------------------------

/**
 * Fixed, well-propagated test NZB to stream for the throughput measurement (the
 * SABnzbd download-speed test file the wider usenet community uses). Blasting a
 * known-good, fully-available file makes the result reflect the provider + line
 * capability rather than the availability of whatever is in the user's library.
 * Override with `USENET_SPEEDTEST_NZB_URL`; the articles must be retained on the
 * provider under test (otherwise the test reports `article_not_found`).
 */
const SPEEDTEST_NZB_URL =
  process.env.USENET_SPEEDTEST_NZB_URL ||
  'https://sabnzbd.org/tests/test_download_1GB.nzb';
/** Singleflight: one in-flight speed test per provider id (avoid storms). */
const speedTestInFlight = new Map<string, Promise<ProviderSpeedTestResult>>();

/**
 * The test NZB, cached by URL: repeated tests don't re-fetch sabnzbd.org, and
 * a transient outage after the first fetch doesn't break later runs.
 */
let cachedTestNzb: { url: string; xml: string } | null = null;

async function testNzb(signal?: AbortSignal): Promise<string | undefined> {
  if (cachedTestNzb?.url === SPEEDTEST_NZB_URL) return cachedTestNzb.xml;
  try {
    const xml = (await fetchNzb(SPEEDTEST_NZB_URL, signal)).toString('utf8');
    cachedTestNzb = { url: SPEEDTEST_NZB_URL, xml };
    return xml;
  } catch (err) {
    logger.debug(
      { url: SPEEDTEST_NZB_URL, err: (err as Error).message },
      'speed-test NZB unreachable'
    );
    return undefined;
  }
}

/**
 * Measure a provider's download capability: the engine fetches the test
 * NZB's data articles from this provider alone, out of order, with as many in
 * flight as its connections and pipelining take, and discards the bytes.
 * Singleflighted per provider id so repeated clicks don't open a connection
 * storm; the transfer is folded into the hourly rollups so it shows in the
 * windowed average.
 */
export async function runProviderSpeedTest(
  provider: ProviderInput,
  signal?: AbortSignal
): Promise<ProviderSpeedTestResult> {
  const key = provider.id ?? `${provider.host}:${provider.port}`;
  const existing = speedTestInFlight.get(key);
  if (existing) return existing;
  const run = speedTest(provider, signal).finally(() =>
    speedTestInFlight.delete(key)
  );
  speedTestInFlight.set(key, run);
  return run;
}

async function speedTest(
  provider: ProviderInput,
  signal?: AbortSignal
): Promise<ProviderSpeedTestResult> {
  const config = resolveProvider(provider);
  if (!config) {
    return { ok: false, error: 'host and port are required', code: 'invalid' };
  }
  const shape = {
    connections: config.maxConnections,
    pipelineDepth: Math.max(1, config.pipelineDepth ?? 1),
  };
  const xml = await testNzb(signal);
  if (!xml) {
    return {
      ok: false,
      code: 'test_nzb_unreachable',
      error: `Could not fetch the speed-test NZB (${SPEEDTEST_NZB_URL}).`,
    };
  }
  const engine = await checksEngine();
  if (!engine) {
    return { ok: false, error: engineNotRunning('usenet'), code: 'engine' };
  }
  try {
    const answer = await engine.speedTest(engineProvider(config), xml, signal);
    if (!answer.ok) {
      logger.debug(
        { host: config.host, code: answer.code, error: answer.error },
        'provider speed test fetched no bytes'
      );
      return { ...answer, ...shape };
    }
    if (provider.id && answer.counters) {
      const c = answer.counters;
      await UsenetMetricsRepository.addDeltas([
        {
          providerId: provider.id,
          articles: c.articles,
          bytes: c.bytes,
          errors: c.errors,
          missing: c.missing,
          undecodable: c.undecodable,
          sumDurationMs: c.fetchMs,
          wallClockMs: c.busyMs,
          sumTtfbMs: c.ttfbMs,
          ttfbSamples: c.ttfbSamples,
        },
      ]).catch((err) =>
        logger.debug(
          { host: config.host, err: (err as Error).message },
          'failed to fold speed test into rollups'
        )
      );
    }
    return {
      ok: true,
      bytesPerSec: answer.bytesPerSec,
      bytes: answer.bytes,
      durationMs: answer.durationMs,
      segments: answer.segments,
      ...shape,
    };
  } catch (err) {
    return { ok: false, error: (err as Error).message, code: 'unknown', ...shape };
  }
}
