import dns, { type LookupAddress } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import {
  Agent,
  buildConnector,
  type Dispatcher,
  EnvHttpProxyAgent,
  getGlobalDispatcher,
  setGlobalDispatcher,
} from 'undici';
import {
  bootstrap,
  config as appConfig,
  settingsStore,
} from '../../config/index.js';
import { KEEP_ALIVE_MS } from './dispatcher.js';
import { isBlockedAddress } from './url-safety.js';

const DEFAULT_PORTS: Record<string, string> = {
  'http:': '80',
  'https:': '443',
};

export class PrivateAddressError extends Error {
  constructor(host: string) {
    super(
      `${host} is a private address, and this instance does not allow connecting to private addresses`
    );
    this.name = 'PrivateAddressError';
  }
}

const bare = (host: string) => host.replace(/^\[|\]$/g, '').toLowerCase();
const destination = (host: string, port: string) => `${bare(host)}:${port}`;

function isLoopbackHost(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1' || /^::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}$/.test(host)) {
    return true;
  }
  return /^(?:::ffff:)?127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

let exemptFor: unknown;
let exempt = new Set<string>();

function collect(value: unknown, out: Set<string>, depth = 0): void {
  if (value == null || depth > 8) return;
  if (typeof value === 'string') {
    for (const part of value.split(/[\s,]+/)) {
      if (!/^https?:\/\//i.test(part) || !URL.canParse(part)) continue;
      const url = new URL(part);
      out.add(
        destination(url.hostname, url.port || DEFAULT_PORTS[url.protocol])
      );
    }
  } else if (typeof value === 'object') {
    for (const v of Object.values(value)) collect(v, out, depth + 1);
  }
}

/** Anything the operator configured, in any setting, stays reachable. */
function exemptDestinations(): Set<string> {
  const current = settingsStore.current;
  if (current !== exemptFor) {
    const next = new Set<string>();
    collect(bootstrap, next);
    collect(current, next);
    exempt = next;
    exemptFor = current;
  }
  return exempt;
}

function refusedHost(host: string, port: string): boolean {
  return (
    !appConfig.http.allowPrivateUrls &&
    !exemptDestinations().has(destination(host, port))
  );
}

/** For a clear message up front; a name that does not resolve fails on its own later. */
export async function isRefusedUrl(
  rawUrl: string,
  signal?: AbortSignal
): Promise<boolean> {
  signal?.throwIfAborted();
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const port = url.port || DEFAULT_PORTS[url.protocol];
  if (!port || !refusedHost(url.hostname, port)) return false;
  const host = bare(url.hostname);
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (isIP(host)) return isBlockedAddress(host);
  return new Promise<boolean>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    dns.lookup(host, { all: true }, (err, addresses) => {
      signal?.removeEventListener('abort', onAbort);
      if (settled) return;
      settled = true;
      resolve(!err && addresses.some((a) => isBlockedAddress(a.address)));
    });
  });
}

// Checks the addresses the socket actually uses, so DNS rebinding cannot slip past.
const checkedLookup = ((hostname, options, callback) => {
  dns.lookup(hostname, options, (err, address, family) => {
    const addresses: LookupAddress[] = Array.isArray(address)
      ? address
      : [{ address: address as string, family: family as number }];
    if (!err && addresses.some((a) => isBlockedAddress(a.address))) {
      err = new PrivateAddressError(hostname);
    }
    (callback as (...args: unknown[]) => void)(err, address, family);
  });
}) as LookupFunction;

const plainConnect = buildConnector({ allowH2: false });
const checkedConnect = buildConnector({
  allowH2: false,
  lookup: checkedLookup,
});

const connect: buildConnector.connector = (options, callback) => {
  const port = options.port || DEFAULT_PORTS[options.protocol];
  if (!refusedHost(options.hostname, port)) {
    return plainConnect(options, callback);
  }
  const host = bare(options.hostname);
  if (isIP(host)) {
    if (isBlockedAddress(host)) {
      const err = new PrivateAddressError(host);
      process.nextTick(() => callback(err, null));
      return;
    }
    return plainConnect(options, callback);
  }
  return checkedConnect(options, callback);
};

let guarded = false;

function hasEnvProxyVariables(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.http_proxy || env.HTTP_PROXY || env.https_proxy || env.HTTPS_PROXY
  );
}

export function shouldUseEnvProxy(
  currentDispatcher: Dispatcher = getGlobalDispatcher(),
  env: NodeJS.ProcessEnv = process.env,
  execArgv: readonly string[] = process.execArgv
): boolean {
  if (!hasEnvProxyVariables(env)) return false;
  return (
    currentDispatcher instanceof EnvHttpProxyAgent ||
    currentDispatcher.constructor?.name === 'EnvHttpProxyAgent' ||
    execArgv.includes('--use-env-proxy') ||
    /(?:^|\s)--use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? '') ||
    env.NODE_USE_ENV_PROXY === '1'
  );
}

function failDispatchHandler(
  handler: Dispatcher.DispatchHandler,
  error: Error
): void {
  if (
    typeof handler.onRequestStart === 'function' &&
    typeof handler.onResponseError === 'function'
  ) {
    const controller: Dispatcher.DispatchController = {
      aborted: true,
      paused: false,
      reason: error,
      abort() {},
      pause() {},
      resume() {},
    };
    handler.onRequestStart(controller, null);
    handler.onResponseError(controller, error);
    return;
  }
  if (typeof handler.onError === 'function') {
    handler.onError(error);
  }
}

export function createGuardedDispatcher(useEnvProxy: boolean): Dispatcher {
  const directAgent = new Agent({ connect, keepAliveTimeout: KEEP_ALIVE_MS });
  if (!useEnvProxy) {
    return directAgent;
  }

  const envAgent = new EnvHttpProxyAgent({
    connect,
    requestTls: { allowH2: false },
    keepAliveTimeout: KEEP_ALIVE_MS,
  });

  const composed = envAgent.compose((dispatch) => (opts, handler) => {
    if (!opts.origin) {
      return dispatch(opts, handler);
    }
    const originUrl =
      opts.origin instanceof URL ? opts.origin : new URL(opts.origin);
    const port = originUrl.port || DEFAULT_PORTS[originUrl.protocol];
    const host = bare(originUrl.hostname);

    const internalOrigin = appConfig.bootstrap.internalUrl
      ? new URL(appConfig.bootstrap.internalUrl).origin
      : undefined;
    const isInternalOrLoopback =
      (internalOrigin !== undefined && originUrl.origin === internalOrigin) ||
      isLoopbackHost(host);

    if (port && refusedHost(originUrl.hostname, port)) {
      if (
        host === 'localhost' ||
        host.endsWith('.localhost') ||
        (isIP(host) !== 0 && isBlockedAddress(host))
      ) {
        throw new PrivateAddressError(host);
      }
      if (isInternalOrLoopback) {
        return directAgent.dispatch(opts, handler);
      }
      if (isIP(host) === 0) {
        dns.lookup(host, { all: true }, (err, addresses) => {
          if (!err && addresses.some((a) => isBlockedAddress(a.address))) {
            failDispatchHandler(handler, new PrivateAddressError(host));
            return;
          }
          dispatch(opts, handler);
        });
        return true;
      }
    }

    if (isInternalOrLoopback) {
      return directAgent.dispatch(opts, handler);
    }
    return dispatch(opts, handler);
  });

  const rawClose = EnvHttpProxyAgent.prototype.close as (
    this: Dispatcher,
    cb: (err?: Error | null) => void
  ) => void;
  composed.close = ((callback?: (err?: Error | null) => void) => {
    const closing = Promise.all([
      new Promise<void>((resolve, reject) =>
        rawClose.call(envAgent, (err?: Error | null) =>
          err ? reject(err) : resolve()
        )
      ),
      directAgent.close(),
    ]).then(() => {});
    if (typeof callback === 'function') {
      closing.then(
        () => callback(null),
        (err: Error) => callback(err)
      );
      return;
    }
    return closing;
  }) as Dispatcher['close'];

  const rawDestroy = EnvHttpProxyAgent.prototype.destroy as (
    this: Dispatcher,
    err: Error | null,
    cb: (err?: Error | null) => void
  ) => void;
  composed.destroy = ((
    errOrCb?: Error | null | ((err?: Error | null) => void),
    cb?: (err?: Error | null) => void
  ) => {
    const err = typeof errOrCb === 'function' ? null : (errOrCb ?? null);
    const callback = typeof errOrCb === 'function' ? errOrCb : cb;
    const destroying = Promise.all([
      new Promise<void>((resolve, reject) =>
        rawDestroy.call(envAgent, err, (destroyErr?: Error | null) =>
          destroyErr ? reject(destroyErr) : resolve()
        )
      ),
      directAgent.destroy(err),
    ]).then(() => {});
    if (typeof callback === 'function') {
      destroying.then(
        () => callback(null),
        (destroyErr: Error) => callback(destroyErr)
      );
      return;
    }
    return destroying;
  }) as Dispatcher['destroy'];

  return composed;
}

/**
 * Installs the global SSRF connection guard while preserving Node's environment
 * proxy routing (`--use-env-proxy` / `NODE_USE_ENV_PROXY=1`) when active.
 */
export function installPrivateAddressGuard(): void {
  guarded = true;
  setGlobalDispatcher(createGuardedDispatcher(shouldUseEnvProxy()));
}

/**
 * For connections outside undici: the only addresses one to `url` may use, or
 * undefined when it may resolve the name itself.
 */
export async function vettedAddresses(url: URL): Promise<string[] | undefined> {
  const port = url.port || DEFAULT_PORTS[url.protocol];
  if (!guarded || !refusedHost(url.hostname, port)) return undefined;
  const host = bare(url.hostname);
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new PrivateAddressError(host);
    return undefined;
  }
  const addresses = await new Promise<LookupAddress[]>((resolve, reject) =>
    dns.lookup(host, { all: true }, (err, found) =>
      err ? reject(err) : resolve(found)
    )
  );
  if (addresses.some((a) => isBlockedAddress(a.address))) {
    throw new PrivateAddressError(host);
  }
  return addresses.map((a) => a.address);
}
