import { config as appConfig } from '../../config/index.js';
import type { EngineProvider, UsenetEngineConfig } from './client.js';

type ProviderSetting = (typeof appConfig.usenet.providers)[number];

/** A provider as the engine takes it. */
export function engineProvider(p: ProviderSetting): EngineProvider {
  return {
    id: p.id,
    name: p.name || undefined,
    host: p.host,
    port: p.port,
    tls: p.tls,
    tlsSkipVerify: p.tlsSkipVerify ?? false,
    user: p.username || undefined,
    pass: p.password || undefined,
    connections: p.maxConnections,
    priority: p.priority,
    backup: p.isBackup ?? false,
    pipeline: Math.max(1, p.pipelineDepth ?? 1),
  };
}

/** The engine's configuration from the usenet settings. */
export function usenetEngineConfig(): UsenetEngineConfig {
  const u = appConfig.usenet;
  return {
    providers: u.enabled
      ? u.providers.filter((p) => p.enabled !== false).map(engineProvider)
      : [],
    memory: u.memoryLimit,
    disk: u.segmentDiskCacheBytes,
    prefetchSegments: u.prefetchSegments,
    maxDownloads: u.maxConcurrentDownloads,
    streamingPriority: u.streamingPriority,
    articleTimeout: u.segmentTimeout,
    stallTimeout: u.segmentStallTimeout,
    dialTimeout: u.dialTimeout,
    idleTimeout: u.idleConnection,
    breakerThreshold: u.circuitBreakerThreshold,
    breakerCooldown: u.circuitBreakerCooldown,
    streamIdleTimeout: u.streamIdleTimeout,
    matroskaHoleFill: u.matroskaHoleFill,
    discs: u.discs,
    repair: u.par2Rebuild,
    verifyMode: u.verifyMode,
    verifySamples: u.verifySamples,
    verifyBudgetMs: u.verifyBudgetMs,
    censusShadowConcurrency: u.censusShadowConcurrency,
    censusMaxLifetime: u.censusMaxLifetime,
  };
}
