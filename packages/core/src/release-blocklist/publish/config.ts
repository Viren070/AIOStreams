import { encryptString, decryptString } from '../../utils/crypto.js';
import {
  PUBLIC_EXPORT_SETTING_KEYS,
  isPublicExportSettingKey,
} from '../../config/schema/release-blocklist.js';
import {
  saveManagedSettings,
  settingEnvLocks,
  type ManagedSettingsPatchResult,
} from '../../config/managed.js';
import { createLogger } from '../../logging/logger.js';

const logger = createLogger('release-blocklist');

/** The public export fields, as the publishing page names them. */
export type PublicExportLeaf =
  | 'publicExport'
  | 'publicExportScope'
  | 'publicExportPassword';

const dottedKey = (leaf: PublicExportLeaf) =>
  `releaseBlocklist.${leaf}` as const;

/** For each field, the env var pinning it, or `null` when it is editable. */
export function publicExportEnvLocks(): Record<
  PublicExportLeaf,
  string | null
> {
  const locks = settingEnvLocks(PUBLIC_EXPORT_SETTING_KEYS);
  return {
    publicExport: locks['releaseBlocklist.publicExport'],
    publicExportScope: locks['releaseBlocklist.publicExportScope'],
    publicExportPassword: locks['releaseBlocklist.publicExportPassword'],
  };
}

/** Persist public export fields edited on the publishing page. */
export async function savePublicExportSettings(
  patch: Partial<Record<PublicExportLeaf, unknown>>,
  username: string
): Promise<ManagedSettingsPatchResult> {
  const dotted = Object.fromEntries(
    Object.entries(patch).map(([leaf, value]) => [
      dottedKey(leaf as PublicExportLeaf),
      value,
    ])
  );
  const result = await saveManagedSettings(dotted, {
    isManaged: isPublicExportSettingKey,
    username,
    unmanagedMessage: 'Not a public export setting',
  });
  if (result.updated.length) {
    logger.info(
      { updated: result.updated, username },
      'public export settings updated'
    );
  }
  return result;
}

/**
 * The whole provider config is stored as one encrypted JSON blob because it
 * carries credentials (tokens). Decode failure returns undefined so a
 * SECRET_KEY rotation degrades to a re-enter-config error instead of a crash.
 */
export function encodePublishConfig(config: Record<string, unknown>): string {
  const enc = encryptString(JSON.stringify(config));
  if (!enc.success) {
    throw new Error('failed to encrypt publish target config');
  }
  return enc.data;
}

export function decodePublishConfig(
  configEnc: string
): Record<string, unknown> | undefined {
  const dec = decryptString(configEnc);
  if (!dec.success || dec.data == null) return undefined;
  try {
    const parsed = JSON.parse(dec.data);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Merge a config PATCH into the stored config. The snapshot never echoes
 * secrets, so the UI round-trips placeholders: an omitted or empty `token`
 * keeps the stored one, while an empty `gistId` explicitly clears it (the
 * next push then creates a fresh gist).
 */
export function applyConfigPatch(
  current: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;

    if (key === 'token' && typeof value === 'string') {
      if (value !== '') merged.token = value;
      continue;
    }
    if (key === 'gistId' && value === '') {
      delete merged[key];
      continue;
    }

    merged[key] = value;
  }
  return merged;
}
