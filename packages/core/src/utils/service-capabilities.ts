import { config as appConfig } from '../config/index.js';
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
