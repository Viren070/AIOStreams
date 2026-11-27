import { config as appConfig } from '../config/index.js';
import { engineStartFailure, runningEngine } from './program.js';

/** How an engine's traffic leaves, from its settings. */
export interface EngineRoute {
  via: 'direct' | 'proxy' | 'wireguard';
  /** The proxy's host. */
  host?: string;
  /** The interface or address it leaves from. */
  bind?: string;
  /** What the running engine reports. */
  live?: EngineRouteLive;
}

/** Times are milliseconds since 1970. */
export interface EngineRouteLive {
  bind: {
    name: string;
    /** `null` while it is gone. */
    address: string | null;
  } | null;
  proxy: {
    address: string;
    lastOk: number | null;
    lastError: EngineRouteFailure | null;
  } | null;
  tunnel: {
    up: boolean;
    /** When it last went up or down. */
    since: number;
    endpoint: string;
    addresses: string[];
    handshake: number | null;
    received: number;
    sent: number;
    lastError: EngineRouteFailure | null;
  } | null;
}

export interface EngineRouteFailure {
  at: number;
  message: string;
}

export async function engineRoute(
  engine: 'usenet' | 'torrent'
): Promise<EngineRoute> {
  const { wireguard, proxy, bind } = appConfig[engine];
  const from = bind ?? undefined;
  const live =
    (await runningEngine()
      ?.json<EngineRouteLive | null>('GET', `/route/${engine}`)
      .catch(() => null)) ?? undefined;
  if (wireguard) return { via: 'wireguard', bind: from, live };
  if (proxy) {
    let host = proxy;
    try {
      host = new URL(proxy).host;
    } catch {
      // Shown as set.
    }
    return { via: 'proxy', host, bind: from, live };
  }
  return { via: 'direct', bind: from, live };
}

/**
 * Where one of the program's engines stands. `stopped` is on in the settings
 * but not running now, as when the program can't start; `failed` refused its
 * configuration.
 */
export interface EngineRunState {
  state: 'off' | 'stopped' | 'running' | 'failed';
  error?: string;
}

export interface EngineInfo {
  version: string;
  uptimeMs: number;
  /** Resident bytes and CPU time used, where the platform reports them. */
  memory?: number;
  cpuMs?: number;
}

export interface EngineProgramStatus {
  running: boolean;
  pid?: number;
  /** Undefined when the program didn't answer. */
  info?: EngineInfo;
  /** Why it last failed to start, while it isn't running. */
  error?: string;
}

/** Whether the program runs, and what it says of itself; never starts it. */
export async function engineProgramStatus(): Promise<EngineProgramStatus> {
  const program = runningEngine();
  if (!program) return { running: false, error: engineStartFailure() };
  const info = await program
    .json<EngineInfo>('GET', '/info')
    .catch(() => undefined);
  return { running: true, pid: program.child.pid, info };
}
