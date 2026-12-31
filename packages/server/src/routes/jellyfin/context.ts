import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  AIOStreams,
  APIError,
  config as appConfig,
  constants,
  createLogger,
  extractAuth,
  getSimpleTextHash,
  isConfigUuid,
  isEncrypted,
  JellyfinAddressRepository,
  PROFILE_PIN_PATTERN,
  isOwner,
  ownerOf,
  ownerScope,
  profileById,
  profilesOf,
  verifyHash,
  mintToken,
  readToken,
  resolveConfigAlias,
  memoScope,
  profileUserId,
  recordClientAgent,
  serverId as instanceServerId,
  decryptString,
  type ClientInfo,
  type ItemBuildContext,
  type JellyfinApiKey,
  type Profile,
  exposedCatalogs,
  guessLeaf,
  leafEvidenceFor,
  type LeafEvidence,
  listViews,
  type ParsedMeta,
  type TokenPayload,
  type ViewEntry,
  type UserData,
  type WatchScope,
} from '@aiostreams/core';
import { loadConfig, type LoadedConfig } from '../../utils/loaded-config.js';
import { buildVariantRequestContext } from '../../utils/variant-context.js';
import { attemptLimiter } from '../../middlewares/ratelimit.js';

const logger = createLogger('jellyfin');

/**
 * The Android app's own player, which plays an `Http` source's `Path` as a
 * live HLS playlist, so it is sent through the stream route instead.
 */
export const ANDROID_PLAYER_CLIENT = 'Jellyfin for Android';

export interface JellyfinRequestContext {
  uuid: string;
  encryptedPassword: string;
  userData: UserData;
  userId: string;
  profile: Profile;
  /** Set for API-key requests, which act for any user the URL names. */
  apiKey: JellyfinApiKey | null;
  /** The history in use: the owner's when the profile shares it. */
  watch: WatchScope;
  serverId: string;
  /** Absolute origin plus mount path, e.g. https://host/jellyfin */
  baseUrl: string;
  token: string;
  client: ClientInfo;
  build: ItemBuildContext;
  engine(): Promise<AIOStreams>;
  /** The owner's configuration, whose sinks are the ones trackers sync with. */
  ownerEngine(): Promise<AIOStreams>;
  /** Playback memos are keyed by this, so a config change never reuses them. */
  scope(): string;
  /** Metas fetched while serving this request, keyed `type|id`. */
  metas: Map<string, Promise<ParsedMeta | null>>;
  /** The libraries, resolved once per request; one cache read per catalog. */
  views(): Promise<ViewEntry[]>;
  /** Which types play on their own, and a guess for the ones not yet swept. */
  leafEvidence(): Promise<LeafEvidence>;
}

const CONFIG_MAX_AGE_MS = 30_000;

/**
 * The configuration a `/u/<alias>` picker address names. Aliases are lowercase,
 * and a TV keyboard may capitalise what was typed.
 */
export async function resolvePickerAlias(
  alias: string
): Promise<{ uuid: string; encryptedPassword: string } | null> {
  const lower = alias.toLowerCase();
  return (
    (await resolveConfigAlias(alias)) ??
    (lower !== alias ? await resolveConfigAlias(lower) : null)
  );
}

const ADDRESS_CODE = /^[a-z0-9]{10,32}$/;

/** The configuration a `/p/<code>` sign-in address names. */
export async function resolveAddressCode(
  code: string
): Promise<{ uuid: string; encryptedPassword: string } | null> {
  return ADDRESS_CODE.test(code)
    ? JellyfinAddressRepository.resolve(code)
    : null;
}

export async function resolveUuid(uuidOrAlias: string): Promise<string | null> {
  if (isConfigUuid(uuidOrAlias)) return uuidOrAlias;
  const alias = await resolveConfigAlias(uuidOrAlias);
  return alias?.uuid ?? null;
}

async function loadedConfig(
  uuid: string,
  encryptedPassword: string
): Promise<LoadedConfig | null> {
  const { success, data: password } = decryptString(encryptedPassword);
  if (!success) return null;
  try {
    return await loadConfig(uuid, password, CONFIG_MAX_AGE_MS);
  } catch (error) {
    if (
      error instanceof APIError &&
      error.code === constants.ErrorCode.USER_INVALID_DETAILS
    ) {
      return null;
    }
    throw error;
  }
}

/**
 * The resolved config, or null when the credentials are wrong. Shared with the
 * cache: copy it before changing anything.
 */
export async function resolveConfig(
  uuid: string,
  encryptedPassword: string
): Promise<UserData | null> {
  const loaded = await loadedConfig(uuid, encryptedPassword);
  return loaded && (await loaded.resolve()).userData;
}

/**
 * Proves credentials by resolving the configuration rather than by a bcrypt
 * compare, which on a reconnect storm would saturate the libuv pool.
 *
 * Resolving is proof: the config-key cache is keyed by a hash of the password,
 * a hit also requires the stored hash to be unchanged, and a miss falls through
 * to bcrypt and fails there.
 */
export async function resolveConfigFor(
  uuidOrAlias: string,
  encryptedPassword: string
): Promise<{ uuid: string; userData: UserData } | null> {
  const uuid = await resolveUuid(uuidOrAlias);
  if (!uuid) return null;
  const userData = await resolveConfig(uuid, encryptedPassword);
  return userData && { uuid, userData };
}

export interface TokenUser {
  uuid: string;
  userData: UserData;
  profile: Profile;
  userId: string;
  watch: WatchScope;
  payload: TokenPayload;
}

/**
 * The user a session token signs in, or null once it no longer does. API keys
 * act for no one in particular, so they are none.
 */
export async function userForToken(token: string): Promise<TokenUser | null> {
  const payload = readToken(token);
  if (!payload || payload.a) return null;
  // Resolved rather than verified: see `resolveConfigFor`.
  const resolved = await resolveConfigFor(payload.u, payload.p);
  if (!resolved) return null;
  const { uuid, userData } = resolved;
  const profile = profileById(userData, payload.k ?? '');
  if (!profile) return null;
  if ((payload.l ?? '') !== lockTag(profile)) return null;
  return {
    uuid,
    userData,
    profile,
    userId: profileUserId(uuid, profile.id),
    watch: watchScopeOf(uuid, profile),
    payload,
  };
}

export function watchScopeOf(uuid: string, profile: Profile): WatchScope {
  return profile.history === 'shared'
    ? ownerScope(uuid)
    : { uuid, profile: profile.id };
}

/** What a client types or posts back for a profile other than the owner: its id or name. */
export function profileByName(
  userData: UserData,
  name: string
): Profile | null {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return null;
  return (
    profilesOf(userData).find(
      (p) =>
        !isOwner(p) &&
        (p.id === wanted || p.name?.trim().toLowerCase() === wanted)
    ) ?? null
  );
}

export function lockTag(profile: Profile): string {
  return profile.lock ? getSimpleTextHash(profile.lock).slice(0, 12) : '';
}

/** Sent when the credential was right but a PIN is missing or wrong, so a client can ask for it. */
export const PIN_REQUIRED = 'PIN required';

// Shared across replicas when Redis is set, so a guess cannot be spread over them.
const pinAttempts = attemptLimiter(15 * 60, 5, 'jellyfin-pin');

/** Past the attempt limit even the right PIN is refused for a while. */
export async function userUnlocks(
  uuid: string,
  profile: Profile,
  pin: string
): Promise<boolean> {
  const lock = profile.lock;
  if (!lock) return true;
  // No PIN at all is a prompt, not a guess.
  if (!pin) return false;
  const key = `${uuid}:${profile.id}`;
  if (!(await pinAttempts.take(key))) {
    logger.warn({ uuid, profile: profile.id }, 'profile pin locked out');
    return false;
  }
  if (PROFILE_PIN_PATTERN.test(pin) && (await verifyHash(pin, lock))) {
    await pinAttempts.reset(key);
    return true;
  }
  return false;
}

export function requestOrigin(req: Request): string {
  const host = req.get('host');
  if (host) return `${req.protocol}://${host}`;
  if (appConfig.bootstrap.baseUrl)
    return appConfig.bootstrap.baseUrl.replace(/\/$/, '');
  return `http://localhost:${appConfig.bootstrap.port}`;
}

export function param(req: Request, name: string): string {
  const v = (req.params as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

/** Query lookup that ignores key case, as ASP.NET does. */
export function qs(req: Request, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(req.query)) {
    if (k.toLowerCase() === lower) {
      if (typeof v === 'string') return v;
      if (Array.isArray(v) && typeof v[0] === 'string') return v[0];
    }
  }
  return undefined;
}

/** Every value of a query parameter, for one that may be repeated. */
export function qsAll(req: Request, name: string): string[] {
  const lower = name.toLowerCase();
  return Object.entries(req.query)
    .filter(([k]) => k.toLowerCase() === lower)
    .flatMap(([, v]) => (Array.isArray(v) ? v : [v]))
    .filter((v): v is string => typeof v === 'string');
}

export function qi(req: Request, name: string, fallback: number): number {
  const v = qs(req, name);
  if (v == null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function qb(req: Request, name: string): boolean | undefined {
  const v = qs(req, name)?.toLowerCase();
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return undefined;
}

export function qlist(req: Request, name: string): string[] {
  const lower = name.toLowerCase();
  const out: string[] = [];
  for (const [k, v] of Object.entries(req.query)) {
    if (k.toLowerCase() !== lower) continue;
    for (const entry of Array.isArray(v) ? v : [v]) {
      if (typeof entry !== 'string') continue;
      for (const part of entry.split(/[,|]/)) {
        const s = part.trim();
        if (s) out.push(s);
      }
    }
  }
  return out;
}

export function bodyOf(req: Request): Record<string, unknown> {
  return req.body && typeof req.body === 'object'
    ? (req.body as Record<string, unknown>)
    : {};
}

/** A body field by name in any case, as Jellyfin reads JSON. */
export function bodyField(req: Request, name: string): unknown {
  const body = bodyOf(req);
  if (name in body) return body[name];
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(body)) {
    if (key.toLowerCase() === lower) return value;
  }
  return undefined;
}

/** Routes that must answer without a credential (clients send none). */
const ANONYMOUS_OK = [
  /^\/system\/info\/public$/i,
  /^\/system\/ping$/i,
  /^\/system\/endpoint$/i,
  /^\/getutctime$/i,
  /^\/users\/authenticatebyname$/i,
  /^\/users\/authenticatewithquickconnect$/i,
  /^\/users\/public$/i,
  /^\/branding\//i,
  /^\/quickconnect\/(enabled|initiate|connect)$/i,
  /^\/startup\//i,
  /^\/items\/[^/]+\/images(\/|$)/i,
  /^\/persons\/[^/]+\/images(\/|$)/i,
  /^\/userimage$/i,
  /^\/users\/[^/]+\/images(\/|$)/i,
  /^\/images\/general\//i,
  /^\/videos\/[^/]+\/stream(\.|\/|$)/i,
  /^\/videos\/[^/]+\/[^/]+\/subtitles\//i,
  /^\/items\/[^/]+\/(download|file)$/i,
  /^\/items\/[^/]+\/playbackinfo$/i,
  /^\/items\/[^/]+\/mediasources$/i,
  /^\/web\/manifest\.json$/i,
];

export function isAnonymousOk(path: string): boolean {
  return ANONYMOUS_OK.some((re) => re.test(path));
}

/**
 * Only Infuse builds its version picker from the list document; clients that
 * render a row's sources directly would offer the placeholders as versions.
 */
function wantsListVersions(req: Request, client: ClientInfo): boolean {
  return /infuse/i.test(`${client.name} ${req.get('user-agent') ?? ''}`);
}

/**
 * Jellyfin includes MediaSources only when the request's `fields` names them,
 * either comma-separated or as repeated `fields` parameters.
 */
function wantsMediaSources(req: Request): boolean {
  return qsAll(req, 'fields')
    .flatMap((value) => value.split(','))
    .some((field) => field.trim().toLowerCase() === 'mediasources');
}

function urlUserId(req: Request): string | undefined {
  const fromPath = /^\/Users\/([0-9a-f-]{32,36})(?:\/|$)/i.exec(req.path)?.[1];
  const raw = fromPath ?? qs(req, 'userId');
  return raw ? raw.replace(/-/g, '').toLowerCase() : undefined;
}

function userForId(
  uuid: string,
  userData: UserData,
  userId: string
): Profile | undefined {
  return profilesOf(userData).find((p) => profileUserId(uuid, p.id) === userId);
}

interface ApiKeyClaim {
  id: string;
  userId?: string;
}

const UNKNOWN_USER = 'unknown-user';

/** Clients name themselves in the auth header, hidden from conditions. */
function withClientName(userAgent: string, client: ClientInfo): string {
  if (client.name === 'Unknown') return userAgent;
  let product =
    client.version === '0' ? client.name : `${client.name}/${client.version}`;
  if (client.device !== 'Unknown') product += ` (${client.device})`;
  return userAgent ? `${userAgent} ${product}` : product;
}

async function buildContext(
  req: Request,
  uuid: string,
  encryptedPassword: string,
  token: string | undefined,
  client: ClientInfo,
  profileId: string,
  keyClaim?: ApiKeyClaim,
  /** The token's PIN tag; absent when the context is not built from a token. */
  lockClaim?: string
): Promise<JellyfinRequestContext | typeof UNKNOWN_USER | null> {
  const loaded = await loadedConfig(uuid, encryptedPassword);
  if (!loaded) return null;
  const fields = { encryptedPassword, ip: req.userIp };
  const base = await loaded.resolve();
  const userData: UserData = { ...base.userData, ...fields };

  let apiKey: JellyfinApiKey | null = null;
  let profile: Profile;
  if (keyClaim) {
    apiKey =
      userData.jellyfin?.apiKeys?.find((k) => k.id === keyClaim.id) ?? null;
    if (!apiKey) return null;
    const named = keyClaim.userId
      ? userForId(uuid, userData, keyClaim.userId)
      : ownerOf(userData);
    // A key goes to a tool, not a person, so it must not open a PIN. It acts
    // as the owner, whose configuration it already holds.
    if (!named || (!isOwner(named) && named.lock)) return UNKNOWN_USER;
    profile = named;
  } else {
    // A token naming a profile that no longer exists is no longer valid.
    const found = profileById(userData, profileId);
    if (!found) return null;
    if (lockClaim !== undefined && lockClaim !== lockTag(found)) return null;
    profile = found;
  }
  const ownerVariants = ownerOf(userData).variants ?? [];
  const request = buildVariantRequestContext(req, 'jellyfin');
  const variantContext = {
    ...request,
    userAgent: withClientName(request.userAgent, client),
  };
  // Tokenless contexts also serve the configuration page's own requests.
  if (token) void recordClientAgent(uuid, variantContext.userAgent, 'jellyfin');
  const configFor = async (selected: string[]) => {
    try {
      return await loaded.forRequest(selected, variantContext, fields);
    } catch (error) {
      logger.warn(
        {
          uuid,
          profile: profile.id,
          variants: selected,
          err: error instanceof Error ? error.message : String(error),
        },
        'variant activation failed for jellyfin request'
      );
      return { userData, setupKey: base.setupKey };
    }
  };
  const config = await configFor(profile.variants ?? []);

  const serverIdValue = instanceServerId();
  const baseUrl = `${requestOrigin(req)}${req.baseUrl}`.replace(/\/$/, '');
  let engine: Promise<AIOStreams> | null = null;
  let ownerEngine: Promise<AIOStreams> | null = null;
  let scope: string | null = null;
  let views: Promise<ViewEntry[]> | null = null;
  let leafEvidence: Promise<LeafEvidence> | null = null;
  const finalUserData = config.userData;
  const engineOf = ({ userData, setupKey }: typeof config) =>
    new AIOStreams(userData, {
      skipFailedAddons: true,
      path: 'jellyfin',
      setupKey,
    }).initialise();
  const getEngine = () => (engine ??= engineOf(config));
  const getViews = () =>
    (views ??= getEngine().then((e) => listViews(e, finalUserData)));
  const getLeafEvidence = () =>
    (leafEvidence ??= getEngine().then(async (engine) => ({
      ...(await leafEvidenceFor(finalUserData, exposedCatalogs(engine))),
      guess: (entry: { id: string; type: string }) =>
        guessLeaf(entry, (type, id) => engine.canGetMeta(type, id)),
    })));
  const getOwnerEngine = () => {
    if (isOwner(profile)) return getEngine();
    return (ownerEngine ??= configFor(ownerVariants).then(engineOf));
  };
  const userId = profileUserId(uuid, profile.id);
  const watch = watchScopeOf(uuid, profile);
  return {
    uuid,
    encryptedPassword,
    userData: finalUserData,
    userId,
    profile,
    apiKey,
    watch,
    serverId: serverIdValue,
    baseUrl,
    token:
      token ??
      mintToken({
        u: uuid,
        p: encryptedPassword,
        d: client.deviceId,
        k: profile.id || undefined,
        l: lockTag(profile) || undefined,
      }),
    client,
    build: {
      serverId: serverIdValue,
      userId,
      uuid,
      listVersions: wantsListVersions(req, client),
      sourcesRequested: wantsMediaSources(req),
      markUnaired: finalUserData.jellyfin?.markUnaired ?? false,
    },
    engine: getEngine,
    ownerEngine: getOwnerEngine,
    metas: new Map(),
    views: getViews,
    leafEvidence: getLeafEvidence,
    scope: () => (scope ??= memoScope(finalUserData, loaded.version)),
  };
}

export const jellyfinContext: RequestHandler = async (req, res, next) => {
  try {
    const params = req.params as Record<string, string | undefined>;
    const { token, client } = extractAuth({
      header: (name) => req.get(name),
      query: req.query as Record<string, unknown>,
    });

    let uuid: string | undefined;
    let encryptedPassword: string | undefined;
    const payload = token ? readToken(token) : null;

    // A picker address only names the configuration; a token still signs in.
    if (params.uuid && params.encryptedPassword) {
      if (!isEncrypted(params.encryptedPassword)) {
        next('router');
        return;
      }
      if (!isConfigUuid(params.uuid)) {
        res.status(401).json({ Message: 'Unknown configuration' });
        return;
      }
      req.jfMount = {
        uuid: params.uuid,
        encryptedPassword: params.encryptedPassword,
      };
    } else if (params.alias) {
      const target = await resolvePickerAlias(params.alias);
      if (!target) {
        res.status(401).json({ Message: 'Unknown configuration' });
        return;
      }
      req.jfMount = target;
    } else if (params.code) {
      const target = await resolveAddressCode(params.code);
      if (!target) {
        res.status(401).json({ Message: 'Unknown address' });
        return;
      }
      req.jfMount = target;
    }
    if (
      payload &&
      (!req.jfMount ||
        payload.u.toLowerCase() === req.jfMount.uuid.toLowerCase())
    ) {
      uuid = payload.u;
      encryptedPassword = payload.p;
    }

    if (!uuid || !encryptedPassword) {
      if (isAnonymousOk(req.path)) {
        req.jfClient = client;
        next();
        return;
      }
      res.status(401).json({ Message: 'Unauthorized' });
      return;
    }

    const ctx = await buildContext(
      req,
      uuid,
      encryptedPassword,
      token,
      client,
      payload?.k ?? '',
      payload?.a ? { id: payload.a, userId: urlUserId(req) } : undefined,
      payload?.l ?? ''
    );
    if (ctx === UNKNOWN_USER) {
      res.status(404).json({ Message: 'User not found' });
      return;
    }
    if (!ctx) {
      if (isAnonymousOk(req.path)) {
        req.jfClient = client;
        next();
        return;
      }
      res.status(401).json({ Message: 'Invalid credentials' });
      return;
    }
    req.jf = ctx;
    req.jfClient = client;
    req.uuid = ctx.uuid;
    req.userData = ctx.userData;
    next();
  } catch (error) {
    logger.error(
      {
        path: req.originalUrl,
        err: error instanceof Error ? error.message : String(error),
      },
      'jellyfin context failed'
    );
    res.status(500).json({ Message: 'Internal error' });
  }
};

export function requireContext(
  req: Request,
  res: Response
): JellyfinRequestContext | null {
  if (!req.jf) {
    res.status(401).json({ Message: 'Unauthorized' });
    return null;
  }
  return req.jf;
}

/** Wraps an authenticated handler with the context and uniform error handling. */
export function jf(
  handler: (
    req: Request,
    res: Response,
    ctx: JellyfinRequestContext
  ) => Promise<void> | void
): RequestHandler {
  return async (req, res, next: NextFunction) => {
    const ctx = requireContext(req, res);
    if (!ctx) return;
    try {
      await handler(req, res, ctx);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(
        { path: req.originalUrl, err: msg },
        'jellyfin handler failed'
      );
      if (!res.headersSent) res.status(500).json({ Message: msg });
      else next(error);
    }
  };
}

/** Same as {@link jf} for routes that may run without a context. */
export function jfOptional(
  handler: (
    req: Request,
    res: Response,
    ctx: JellyfinRequestContext | undefined
  ) => Promise<void> | void
): RequestHandler {
  return async (req, res, next: NextFunction) => {
    try {
      await handler(req, res, req.jf);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error(
        { path: req.originalUrl, err: msg },
        'jellyfin handler failed'
      );
      if (!res.headersSent) res.status(500).json({ Message: msg });
      else next(error);
    }
  };
}

/**
 * Builds a context from stored credentials, for routes with no Jellyfin token.
 * The owner unless a profile is named; null when that profile is gone.
 */
export async function contextFromCredentials(
  req: Request,
  uuid: string,
  encryptedPassword: string,
  profileId = ''
): Promise<JellyfinRequestContext | null> {
  const ctx = await buildContext(
    req,
    uuid,
    encryptedPassword,
    undefined,
    req.jfClient ?? {
      name: 'Unknown',
      device: 'Unknown',
      deviceId: 'unknown',
      version: '0',
    },
    profileId
  );
  return ctx === UNKNOWN_USER ? null : ctx;
}
