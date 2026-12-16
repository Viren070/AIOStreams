import { LEGACY_SERVICE_IDS } from './constants.js';

const LEGACY_SERVICE_ID = new RegExp(
  `\\b(?:${Object.keys(LEGACY_SERVICE_IDS).join('|')})\\b`,
  'g'
);

/**
 * Renames old service ids wherever they appear in a config, expressions and formatter
 * templates included; credentials are left alone.
 */
export function renameLegacyServiceIds<T>(value: T): T {
  if (typeof value === 'string') {
    return value.replace(
      LEGACY_SERVICE_ID,
      (id) => LEGACY_SERVICE_IDS[id]
    ) as T;
  }
  if (Array.isArray(value)) return value.map(renameLegacyServiceIds) as T;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const [key, v] of Object.entries(record)) {
      if (key !== 'credentials') record[key] = renameLegacyServiceIds(v);
    }
  }
  return value;
}
