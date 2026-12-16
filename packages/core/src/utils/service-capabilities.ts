import { config as appConfig } from '../config/index.js';
import type { ServiceCapabilityToggles } from '../db/schemas.js';
import {
  AIOSTREAMS_SERVICE,
  SERVICE_DETAILS,
  ServiceCapability,
  ServiceId,
} from './constants.js';

/** What a service can be used for on this instance. */
export function supportedCapabilities(id: ServiceId): ServiceCapability[] {
  const { capabilities } = SERVICE_DETAILS[id];
  return id === AIOSTREAMS_SERVICE && !appConfig.torrent.enabled
    ? capabilities.filter((capability) => capability !== 'torrents')
    : capabilities;
}

export function capabilityTurnedOff(
  service: { capabilities?: ServiceCapabilityToggles } | undefined,
  capability: ServiceCapability
): boolean {
  return service?.capabilities?.[capability] === false;
}

/** Whether a configured service is used for a capability: supported here and not turned off. */
export function usesCapability(
  service: { id: ServiceId; capabilities?: ServiceCapabilityToggles },
  capability: ServiceCapability
): boolean {
  return (
    !capabilityTurnedOff(service, capability) &&
    supportedCapabilities(service.id).includes(capability)
  );
}
