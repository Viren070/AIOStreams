import {
  applyVariants,
  Cache,
  createLogger,
  getSimpleTextHash,
  logVariantNotes,
  selectVariants,
  subscribeToConfig,
  UserRepository,
  validateConfig,
  type UserData,
  type VariantRequestContext,
} from '@aiostreams/core';
import { syncUserDataUrls } from './syncUserData.js';

const logger = createLogger('server');

const TTL_SECONDS = 300;
const MAX_VARIANT_SETS = 16;

interface ResolvedConfig {
  userData: UserData;
  setupKey: string;
}

export interface RequestConfig extends ResolvedConfig {
  variants: string[];
}

type RequestFields = Pick<
  UserData,
  'ip' | 'encryptedPassword' | 'variantSelectorLocation'
>;

let loads = 0;

/** What it hands out is shared below the top level: copy before changing it. */
export class LoadedConfig {
  private readonly id = ++loads;
  private readonly resolved = new Map<string, Promise<ResolvedConfig>>();
  private checkedAt = Date.now();

  constructor(
    readonly saved: UserData,
    readonly version = '',
    private readonly passwordHash = ''
  ) {}

  opensWith(password: string): boolean {
    return this.passwordHash === getSimpleTextHash(password);
  }

  async isCurrent(maxAgeMs: number): Promise<boolean> {
    if (Date.now() - this.checkedAt < maxAgeMs) return true;
    const version = await UserRepository.getVersion(this.saved);
    if (version !== this.version) return false;
    this.checkedAt = Date.now();
    return true;
  }

  resolve(variants: string[] = []): Promise<ResolvedConfig> {
    const key = variants.join(',');
    let resolved = this.resolved.get(key);
    if (!resolved) {
      resolved = this.resolveWith(variants, `${this.id}|${key}`);
      this.resolved.set(key, resolved);
      resolved.catch(() => this.resolved.delete(key));
      if (this.resolved.size > MAX_VARIANT_SETS)
        this.resolved.delete(this.resolved.keys().next().value!);
    }
    return resolved;
  }

  private async resolveWith(
    variants: string[],
    setupKey: string
  ): Promise<ResolvedConfig> {
    const result = applyVariants(this.saved, variants);
    logVariantNotes(this.saved.uuid, result);
    const own = variants.length
      ? result.userData
      : structuredClone(result.userData);
    const userData = await validateConfig(await syncUserDataUrls(own), {
      skipVariantValidation: true,
      skipErrorsFromAddonsOrProxies: true,
      decryptValues: true,
      setupKey,
    });
    return { userData, setupKey };
  }

  async forRequest(
    selected: string[],
    context: VariantRequestContext,
    fields: RequestFields
  ): Promise<RequestConfig> {
    const { ids, request } = await selectVariants(
      this.saved,
      selected,
      context
    );
    const { userData, setupKey } = await this.resolve(ids);
    return {
      userData: { ...userData, ...request, ...fields },
      setupKey,
      variants: ids,
    };
  }
}

const configs = Cache.getInstance<string, LoadedConfig>(
  'loaded-config',
  500,
  'memory',
  { clone: false }
);
const loading = new Map<string, Promise<LoadedConfig>>();

subscribeToConfig(() => void configs.clear());

export async function loadConfig(
  uuid: string,
  password: string,
  maxAgeMs = 0
): Promise<LoadedConfig> {
  const held = await configs.get(uuid);
  if (held?.opensWith(password) && (await held.isCurrent(maxAgeMs)))
    return held;

  const passwordHash = getSimpleTextHash(password);
  const key = `${uuid}|${passwordHash}`;
  let pending = loading.get(key);
  if (!pending) {
    pending = UserRepository.getUserWithVersion(uuid, password)
      .then(async ({ config, version }) => {
        const loaded = new LoadedConfig(config, version, passwordHash);
        await configs.set(uuid, loaded, TTL_SECONDS);
        return loaded;
      })
      .finally(() => loading.delete(key));
    loading.set(key, pending);
  }
  return pending;
}

/** SQLite keeps whole seconds, so two quick saves can carry one timestamp. */
export async function forgetConfig(uuid: string): Promise<void> {
  await configs.delete(uuid);
}

export function logVariants(
  resource: string,
  { userData, variants }: RequestConfig
): void {
  if (!variants.length) return;
  logger.info(
    {
      uuid: userData.uuid,
      resource,
      variants: userData.activeVariants,
      auto: userData.autoVariants,
      location: userData.activeVariants?.length
        ? userData.variantSelectorLocation
        : undefined,
    },
    'serving request with config variants'
  );
}
