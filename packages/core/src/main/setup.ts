import {
  createLogger,
  Env,
  getSimpleTextHash,
  maskSensitiveInfo,
  requiresOnlyGenre,
} from '../utils/index.js';
import { config as appConfig } from '../config/index.js';
import { constants } from '../utils/index.js';
import { Wrapper } from './wrapper.js';
import { PresetManager } from '../presets/index.js';
import { FeatureControl } from '../utils/feature.js';
import { createProxy } from '../proxy/index.js';
import { getAddonName } from '../utils/general.js';
import { migrateCatalogModifications } from '../utils/catalog-modifications.js';
import type { Addon, Resource, UserData } from '../db/index.js';
import type {
  AddonSetup,
  AIOStreamsContext,
  AIOStreamsOptions,
} from './types.js';

const logger = createLogger('core');

type SetupContext = AddonSetup &
  Pick<AIOStreamsContext, 'userData' | 'options'>;

export function emptySetup(): AddonSetup {
  return {
    addons: [],
    manifests: {},
    supportedResources: {},
    finalResources: [],
    finalCatalogs: [],
    finalAddonCatalogs: [],
    addonInitialisationErrors: [],
    catalogModifications: [],
  };
}

export async function resolveSetup(
  userData: UserData,
  options?: AIOStreamsOptions
): Promise<AddonSetup> {
  const ctx: SetupContext = { ...emptySetup(), userData, options };
  await applyPresets(ctx);
  ctx.addons = await withPublicIps(userData, ctx.addons);
  await fetchManifests(ctx);
  buildResources(ctx);
  const { userData: _userData, options: _options, ...setup } = ctx;
  return setup;
}

async function applyPresets(ctx: SetupContext): Promise<void> {
  if (!ctx.userData.presets) {
    return;
  }

  const serviceWrap = ctx.userData.serviceWrap;

  for (const preset of ctx.userData.presets.filter((p) => p.enabled)) {
    try {
      const Preset = PresetManager.fromId(preset.type);
      if (Preset.METADATA.DISABLED) {
        throw new Error(
          `${Preset.METADATA.NAME} has been ${Preset.METADATA.DISABLED.removed ? 'removed' : 'disabled'}: ${Preset.METADATA.DISABLED.reason}`
        );
      }

      // Determine if P2P wrap applies to this preset
      const shouldServiceWrap =
        serviceWrap?.enabled &&
        Preset.METADATA.SUPPORTED_STREAM_TYPES.includes(
          constants.P2P_STREAM_TYPE
        ) &&
        !Preset.METADATA.BUILTIN &&
        (!serviceWrap.presets ||
          serviceWrap.presets.length === 0 ||
          serviceWrap.presets.includes(preset.instanceId));

      // When Service Wrap is active, only generate normal addons for services
      // that are NOT builtin-supported (since builtin services will be handled
      // by resolveServiceWrappedStreams through the service-wrapped addon).
      // This avoids redundant debrid addons.
      const normalUserData = shouldServiceWrap
        ? {
            ...ctx.userData,
            services: (ctx.userData.services ?? []).filter(
              (s) =>
                !(
                  constants.BUILTIN_SUPPORTED_SERVICES as readonly string[]
                ).includes(s.id)
            ),
            presets: ctx.userData.presets?.map((p) =>
              p.instanceId === preset.instanceId
                ? {
                    ...p,
                    options: {
                      ...p.options,
                      // only keep non-builtin specified services.
                      services: p.options.services?.filter(
                        (s: string) =>
                          !(
                            constants.BUILTIN_SUPPORTED_SERVICES as readonly string[]
                          ).includes(s)
                      ),
                    },
                  }
                : p
            ),
          }
        : ctx.userData;

      const options = shouldServiceWrap
        ? { ...preset.options, services: [] }
        : preset.options;

      const addons = await Preset.generateAddons(normalUserData, options);

      // When service wrapping, don't add addons that fell into P2P mode
      // due to having no usable services — those would be unmarked duplicates
      // of the serviceWrapped addon we generate below.
      const filteredAddons = shouldServiceWrap
        ? addons.filter((a) => a.identifier !== 'p2p')
        : addons;

      ctx.addons.push(
        ...filteredAddons.map(
          (a): Addon => ({
            ...a,
            preset: {
              ...a.preset,
              id: preset.instanceId,
            },
            // if no identifier is present, we can assume that the preset can only generate one addon at a time and so no
            // unique identifier is needed as the preset instance id is enough to identify the addon
            instanceId: `${preset.instanceId}${getSimpleTextHash(`${a.identifier ?? ''}`).slice(0, 4)}`,
          })
        )
      );

      // Service Wrap: generate the P2P-mode addon for this preset
      // so its torrent results can be resolved through builtin debrid services
      if (shouldServiceWrap) {
        try {
          // Generate addons with no services, forcing the preset into P2P mode
          const p2pUserData: UserData = {
            ...ctx.userData,
            services: [], // empty services → preset falls into P2P codepath
            presets: ctx.userData.presets?.map((p) =>
              p.instanceId === preset.instanceId
                ? {
                    ...p,
                    options: {
                      ...p.options,
                      services: [], // remove specified services to avoid errors.
                    },
                  }
                : p
            ),
          };
          const p2pOptions = { ...preset.options, services: [] };
          const p2pAddons = await Preset.generateAddons(
            p2pUserData,
            p2pOptions
          );
          // Only keep addons that are actually P2P (not debrid addons from presets that don't care about services)
          ctx.addons.push(
            ...p2pAddons.map(
              (a): Addon => ({
                ...a,
                preset: {
                  ...a.preset,
                  id: preset.instanceId,
                },
                instanceId: `${preset.instanceId}${getSimpleTextHash(`servicewrap-${a.identifier ?? ''}`).slice(0, 4)}`,
                serviceWrapped: true,
              })
            )
          );
          logger.debug(
            { preset: Preset.METADATA.NAME, count: p2pAddons.length },
            'service wrap: generated p2p-mode addons'
          );
        } catch (error) {
          logger.warn(
            {
              preset: Preset.METADATA.NAME,
              err: error instanceof Error ? error.message : String(error),
            },
            'service wrap: failed to generate p2p addons'
          );
        }
      }
    } catch (error) {
      if (ctx.options?.skipFailedAddons !== false) {
        ctx.addonInitialisationErrors.push({
          addon: preset,
          error: error instanceof Error ? error.message : String(error),
        });
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          'failed to apply preset, skipping'
        );
      } else {
        throw error;
      }
    }
  }

  if (ctx.addons.length > appConfig.userLimits.maxAddons) {
    throw new Error(
      `Your current configuration requires ${ctx.addons.length} addons, but the maximum allowed is ${appConfig.userLimits.maxAddons}. Please reduce the number of addons installed or services enabled. If you own the instance or know the owner, increase the max addons setting or set the MAX_ADDONS environment override.`
    );
  }
}

function validateAddon(ctx: SetupContext, addon: Addon): void {
  const manifestUrl = new URL(addon.manifestUrl);
  const baseUrl = appConfig.bootstrap.baseUrl
    ? new URL(appConfig.bootstrap.baseUrl)
    : undefined;
  if (ctx.userData.uuid && addon.manifestUrl.includes(ctx.userData.uuid)) {
    logger.warn(
      { uuid: ctx.userData.uuid, addon: getAddonName(addon) },
      'detected self-scraping attempt'
    );
    throw new Error(
      `${getAddonName(addon)} would cause infinite self scraping, ensure you wrap a different AIOStreams user.`
    );
  } else if (
    ((baseUrl && manifestUrl.host === baseUrl.host) ||
      (manifestUrl.host.startsWith('localhost') &&
        manifestUrl.port === appConfig.bootstrap.port.toString())) &&
    !manifestUrl.pathname.startsWith('/builtins') &&
    appConfig.userLimits.selfScraping.disabled === true
  ) {
    throw new Error(
      `Scraping the same AIOStreams instance is disabled. Please use a different AIOStreams instance, or enable it through the environment variables.`
    );
  }
  if (
    addon.preset.type &&
    FeatureControl.removedAddons.has(addon.preset.type)
  ) {
    throw new Error(
      `Addon ${getAddonName(addon)} has been removed: ${FeatureControl.removedAddons.get(
        addon.preset.type
      )}`
    );
  } else if (
    addon.preset.type &&
    FeatureControl.disabledAddons.has(addon.preset.type)
  ) {
    throw new Error(
      `Addon ${getAddonName(addon)} is disabled: ${FeatureControl.disabledAddons.get(
        addon.preset.type
      )}`
    );
  } else if (FeatureControl.disabledHosts.has(manifestUrl.host.split(':')[0])) {
    throw new Error(
      `Addon ${getAddonName(addon)} is disabled: ${FeatureControl.disabledHosts.get(
        manifestUrl.host.split(':')[0]
      )}`
    );
  }
}

async function fetchManifests(ctx: SetupContext): Promise<void> {
  ctx.manifests = Object.fromEntries(
    await Promise.all(
      ctx.addons.map(async (addon) => {
        try {
          validateAddon(ctx, addon);
          return [
            addon.instanceId,
            await new Wrapper(addon).getManifest({
              timeout: ctx.options?.increasedManifestTimeout
                ? appConfig.resources.timeouts.manifestIncreased
                : undefined,
              bypassCache: ctx.options?.bypassManifestCache,
            }),
          ];
        } catch (error: any) {
          if (ctx.options?.skipFailedAddons !== false) {
            ctx.addonInitialisationErrors.push({
              addon: addon,
              error: error.message,
            });
            logger.error(
              { err: error.message },
              'failed to fetch manifest, skipping'
            );
            return [addon.instanceId, null];
          }
          throw error;
        }
      })
    )
  );
}

/**
 * Builds the extras array for a merged catalog by analyzing the source catalogs' manifest definitions.
 * - Only adds an extra (like skip, search, genre) if at least one source catalog supports it
 * - Merges options arrays (e.g., genre options) from all sources
 * - Sets isRequired to true only if ALL sources have isRequired=true for that extra
 */
function buildMergedCatalogExtras(
  ctx: SetupContext,
  catalogIds: string[]
): Array<{
  name: string;
  isRequired?: boolean;
  options?: (string | null)[] | null;
  optionsLimit?: number;
}> {
  // Track extras by name: { appearances: number, allRequired: boolean, options: Set, optionsLimit: max }
  const extrasMap = new Map<
    string,
    {
      appearances: number;
      allRequired: boolean;
      options: Set<string | null>;
      optionsLimit?: number;
    }
  >();

  let sourceCatalogCount = 0;

  for (const encodedCatalogId of catalogIds) {
    const params = new URLSearchParams(encodedCatalogId);
    const catalogId = params.get('id');
    const catalogType = params.get('type');
    if (!catalogId || !catalogType) continue;

    // Parse the catalog ID to get addon instance ID and actual catalog ID
    const addonInstanceId = catalogId.split('.', 2)[0];
    const actualCatalogId = catalogId.split('.').slice(1).join('.');

    // Get the manifest for this addon
    const manifest = ctx.manifests[addonInstanceId];
    if (!manifest) continue;

    // Find the catalog definition in the manifest
    const catalogDef = manifest.catalogs.find(
      (c) => c.id === actualCatalogId && c.type === catalogType
    );
    if (!catalogDef) continue;

    sourceCatalogCount++;

    // Process each extra from this catalog
    if (catalogDef.extra) {
      for (const extra of catalogDef.extra) {
        const existing = extrasMap.get(extra.name);
        if (existing) {
          existing.appearances++;
          // allRequired stays true only if this one is also required
          existing.allRequired =
            existing.allRequired && extra.isRequired === true;
          // Merge options
          if (extra.options) {
            for (const opt of extra.options) {
              existing.options.add(opt);
            }
          }
          // Take the maximum optionsLimit
          if (extra.optionsLimit !== undefined) {
            existing.optionsLimit = Math.max(
              existing.optionsLimit ?? 0,
              extra.optionsLimit
            );
          }
        } else {
          extrasMap.set(extra.name, {
            appearances: 1,
            allRequired: extra.isRequired === true,
            options: new Set(extra.options ?? []),
            optionsLimit: extra.optionsLimit,
          });
        }
      }
    }
  }

  // Build the final extras array
  const mergedExtras: Array<{
    name: string;
    isRequired?: boolean;
    options?: (string | null)[] | null;
    optionsLimit?: number;
  }> = [];

  for (const [name, data] of extrasMap) {
    const extra: {
      name: string;
      isRequired?: boolean;
      options?: (string | null)[] | null;
      optionsLimit?: number;
    } = { name };

    // isRequired is true only if ALL source catalogs that have this extra have it as required
    // If not all catalogs have this extra, it's effectively not required since some don't need it
    if (data.appearances === sourceCatalogCount && data.allRequired) {
      extra.isRequired = true;
    }

    // Include options if any were collected
    if (data.options.size > 0) {
      extra.options = Array.from(data.options);
    }

    // Include optionsLimit if set
    if (data.optionsLimit !== undefined) {
      extra.optionsLimit = data.optionsLimit;
    }

    mergedExtras.push(extra);
  }

  return mergedExtras;
}

type CatalogModification = NonNullable<
  UserData['catalogModifications']
>[number];

function indexModifications(modifications: CatalogModification[]) {
  const keyOf = (c: { id: string; type: string }) => `${c.type}|${c.id}`;
  const byCatalog = new Map<
    string,
    { modification: CatalogModification; index: number }
  >();
  for (const [index, modification] of modifications.entries()) {
    const key = keyOf(modification);
    if (!byCatalog.has(key)) byCatalog.set(key, { modification, index });
  }
  return (catalog: { id: string; type: string }) =>
    byCatalog.get(keyOf(catalog));
}

export function buildResources(ctx: SetupContext): void {
  const modifications = migrateCatalogModifications(
    ctx.userData.catalogModifications ?? [],
    Object.entries(ctx.manifests).flatMap(
      ([instanceId, manifest]) =>
        manifest?.catalogs.map((c) => ({
          id: `${instanceId}.${c.id}`,
          type: c.type,
        })) ?? []
    ),
    Object.keys(ctx.manifests)
  );
  ctx.catalogModifications = modifications;
  const modificationOf = indexModifications(modifications);

  for (const [instanceId, manifest] of Object.entries(ctx.manifests)) {
    if (!manifest) continue;

    // Convert string resources to StrictManifestResource objects
    let addonResources = manifest.resources.map((resource) => {
      if (typeof resource === 'string') {
        return {
          name: resource as Resource,
          types: manifest.types,
          idPrefixes: manifest.idPrefixes,
        };
      }
      return resource;
    });

    if (manifest.catalogs) {
      const types = manifest.catalogs.map(
        (c) =>
          modificationOf({ id: `${instanceId}.${c.id}`, type: c.type })
            ?.modification.overrideType ?? c.type
      );
      const existing = addonResources.find((r) => r.name === 'catalog');
      if (existing) {
        existing.types = [...new Set(types)];
      } else {
        addonResources.push({ name: 'catalog', types });
      }
    }

    const addon = ctx.addons.find((a) => a.instanceId === instanceId);

    if (!addon) {
      logger.error({ instanceId }, 'addon not found during resource build');
      continue;
    }

    // Filter and merge resources
    for (const resource of addonResources) {
      if (
        addon.resources &&
        addon.resources.length > 0 &&
        !addon.resources.includes(resource.name as Resource)
      ) {
        addonResources = addonResources.filter((r) => r.name !== resource.name);
        continue;
      }

      // Consumed, not served: kept in supportedResources, out of the manifest.
      if (resource.name === constants.WATCH_STATE_RESOURCE) continue;

      const existing = ctx.finalResources.find((r) => r.name === resource.name);
      if (existing) {
        existing.types = [...new Set([...existing.types, ...resource.types])];
        if (
          existing.idPrefixes &&
          existing.idPrefixes.length > 0 &&
          resource.idPrefixes &&
          resource.idPrefixes.length > 0
        ) {
          existing.idPrefixes = [
            ...new Set([...existing.idPrefixes, ...resource.idPrefixes]),
          ];
        } else {
          if (resource.name !== 'catalog' && !resource.idPrefixes?.length) {
            logger.warn(
              { addon: getAddonName(addon), resource: resource.name },
              'addon provides no idPrefixes, clearing from merged resource'
            );
          }
          existing.idPrefixes = undefined;
        }
      } else {
        if (!resource.idPrefixes?.length && resource.name !== 'catalog') {
          logger.warn(
            { addon: getAddonName(addon), resource: resource.name },
            'addon provides no idPrefixes'
          );
        }
        ctx.finalResources.push({
          ...resource,
          idPrefixes: resource.idPrefixes?.length
            ? resource.idPrefixes
            : undefined,
        });
      }
    }

    logger.debug(
      {
        addon: getAddonName(addon),
        instanceId,
        resources: addonResources.map((r) => r.name),
      },
      'addon resources resolved'
    );

    if (
      !addon.resources?.length ||
      (addon.resources && addon.resources.includes('catalog'))
    ) {
      ctx.finalCatalogs.push(
        ...manifest.catalogs.map((catalog) => ({
          ...catalog,
          id: `${addon.instanceId}.${catalog.id}`,
        }))
      );
    }

    if (manifest.addonCatalogs) {
      ctx.finalAddonCatalogs!.push(
        ...(manifest.addonCatalogs || []).map((catalog) => ({
          ...catalog,
          id: `${addon.instanceId}.${catalog.id}`,
        }))
      );
    }

    ctx.supportedResources[instanceId] = addonResources;
  }

  // if meta resource exists, add aiostreamserror to idPrefixes only if idPrefixes is defined
  const metaResource = ctx.finalResources.find((r) => r.name === 'meta');
  if (metaResource) {
    if (metaResource.idPrefixes) {
      metaResource.idPrefixes = [...metaResource.idPrefixes, 'aiostreamserror'];
    }
  }

  // Build set of source catalog IDs that are part of enabled merged catalogs
  // This is done BEFORE overrideType is applied so we use the original catalog types
  const catalogsInMergedCatalogs = new Set<string>();
  if (ctx.userData.mergedCatalogs?.length) {
    const enabledMergedCatalogs = ctx.userData.mergedCatalogs.filter(
      (mc) => mc.enabled !== false
    );
    for (const mc of enabledMergedCatalogs) {
      for (const encodedCatalogId of mc.catalogIds) {
        const params = new URLSearchParams(encodedCatalogId);
        const catalogId = params.get('id');
        const catalogType = params.get('type');
        if (catalogId && catalogType) {
          catalogsInMergedCatalogs.add(`${catalogId}-${catalogType}`);
        }
      }
    }
  }

  // Add enabled merged catalogs to finalCatalogs BEFORE sorting
  // so they participate in the natural catalogModifications-based sort
  if (ctx.userData.mergedCatalogs?.length) {
    const enabledMergedCatalogs = ctx.userData.mergedCatalogs.filter(
      (mc) => mc.enabled !== false
    );
    for (const mc of enabledMergedCatalogs) {
      const mergedExtras = buildMergedCatalogExtras(ctx, mc.catalogIds);
      ctx.finalCatalogs.push({
        id: mc.id,
        name: mc.name,
        type: mc.type,
        extra: mergedExtras.length > 0 ? mergedExtras : undefined,
      });
    }
  }

  const newCatalogsDisabled = new Set(ctx.userData.newCatalogsDisabled);
  const upstreamOrder = new Set(ctx.userData.upstreamCatalogOrder);
  if (
    ctx.userData.catalogModifications ||
    newCatalogsDisabled.size ||
    upstreamOrder.size
  ) {
    const upstream = [...ctx.finalCatalogs];
    const addonOf = (id: string) => id.split('.')[0];
    // An addon keeping its order places a new catalog after its others.
    const lastPosition = new Map<string, number>();
    modifications.forEach((mod, i) => {
      if (upstreamOrder.has(addonOf(mod.id)))
        lastPosition.set(addonOf(mod.id), i);
    });
    const positions = new Map(
      upstream.map((c) => {
        const last = lastPosition.get(addonOf(c.id));
        const unlisted = last === undefined ? modifications.length : last + 0.5;
        return [c, modificationOf(c)?.index ?? unlisted];
      })
    );
    const sorted = upstream.sort(
      (a, b) => positions.get(a)! - positions.get(b)!
    );
    const queues = new Map<string, typeof upstream>();
    for (const c of ctx.finalCatalogs) {
      const addon = addonOf(c.id);
      if (!upstreamOrder.has(addon)) continue;
      const queue = queues.get(addon);
      if (queue) queue.push(c);
      else queues.set(addon, [c]);
    }
    ctx.finalCatalogs = sorted
      .map((c) => queues.get(addonOf(c.id))?.shift() ?? c)
      .filter((catalog) => {
        const modification = modificationOf(catalog)?.modification;
        if (catalog.id.startsWith('aiostreams.merged.'))
          return modification?.enabled !== false;

        const key = `${catalog.id}-${catalog.type}`;
        if (catalogsInMergedCatalogs.has(key)) {
          logger.debug(
            { id: catalog.id, type: catalog.type },
            'filtering out catalog: consumed by merged catalog'
          );
          return false;
        }

        if (!modification) return !newCatalogsDisabled.has(addonOf(catalog.id));
        return modification.enabled !== false;
      })
      .map((catalog) => {
        const modification = modificationOf(catalog)?.modification;
        if (modification?.name) {
          catalog.name = modification.name;
        }

        const canApplyOnlyOnDiscover = catalog.extra
          ? catalog.extra.every((e) => !e.isRequired)
          : true;
        const canApplyOnlyOnSearch = catalog.extra?.some(
          (e) => e.name === 'search' && !e.isRequired
        );
        const canDisableSearch = catalog.extra?.some(
          (e) => e.name === 'search' && !e.isRequired
        );
        const canApplyShowOnHome = requiresOnlyGenre(catalog.extra);

        if (modification?.onlyOnDiscover && canApplyOnlyOnDiscover) {
          const genreExtra = catalog.extra?.find((e) => e.name === 'genre');
          if (genreExtra) {
            if (!genreExtra.isRequired) {
              genreExtra.options?.unshift('None');
            }
            genreExtra.isRequired = true;
          } else {
            if (!catalog.extra) {
              catalog.extra = [];
            }
            catalog.extra.push({
              name: 'genre',
              options: ['None'],
              isRequired: true,
            });
          }
        } else if (modification?.showOnHome && canApplyShowOnHome) {
          // Sending no genre already means `None`.
          catalog.extra = catalog.extra!.map((e) =>
            e.name === 'genre'
              ? {
                  ...e,
                  isRequired: false,
                  options: e.options?.filter((o) => o !== 'None'),
                }
              : e
          );
        } else if (modification?.onlyOnSearch && canApplyOnlyOnSearch) {
          const searchExtra = catalog.extra?.find((e) => e.name === 'search');
          if (searchExtra) {
            searchExtra.isRequired = true;
          }
        }
        if (modification?.overrideType !== undefined) {
          catalog.type = modification.overrideType;
        }
        if (modification?.disableSearch && canDisableSearch) {
          catalog.extra = catalog.extra?.filter((e) => e.name !== 'search');
        }
        return catalog;
      });
  }
}

async function getProxyIp(userData: UserData): Promise<string | undefined> {
  let userIp = userData.ip;
  const PRIVATE_IP_REGEX =
    /^(::1|::ffff:(10|127|192|172)\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})|10\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})|127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})|192\.168\.(\d{1,3})\.(\d{1,3})|172\.(1[6-9]|2[0-9]|3[0-1])\.(\d{1,3})\.(\d{1,3}))$/;

  if (userIp && PRIVATE_IP_REGEX.test(userIp)) {
    userIp = undefined;
  }
  if (!userData.proxy) {
    return userIp;
  }

  const proxy = createProxy(userData.proxy);
  if (proxy.getConfig().enabled) {
    userIp = await retryGetIp(() => proxy.getPublicIp(), 'Proxy public IP');
  }
  return userIp;
}

async function retryGetIp<T>(
  getter: () => Promise<T | null>,
  label: string,
  maxRetries: number = 3
): Promise<T> {
  let lastError: string | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await getter();
      if (result) {
        return result;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      logger.warn(
        { label, attempt, maxRetries, err: lastError },
        'failed to get ip, retrying'
      );
    }
  }
  throw new Error(
    `Failed to get ${label} after ${maxRetries} attempts: ${lastError}`
  );
}

/** Copies, as a shared setup serves requests from different addresses. */
export async function withPublicIps(
  userData: UserData,
  addons: Addon[]
): Promise<Addon[]> {
  const { ip, proxy } = userData;
  if (!proxy?.enabled) return addons.map((addon) => ({ ...addon, ip }));
  const proxyIp = await getProxyIp(userData);
  const proxied = proxy.proxiedAddons?.length
    ? new Set(proxy.proxiedAddons)
    : null;
  return addons.map((addon) => ({
    ...addon,
    ip: !proxied || proxied.has(addon.preset.id) ? proxyIp : ip,
  }));
}
