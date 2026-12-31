import type { Request, Response } from 'express';
import {
  ConfigProfileRepository,
  UserRepository,
  decryptString,
  mayResolveNewznabUrl,
  resolveNewznabUrl,
  type PresetObject,
} from '@aiostreams/core';
import { resolveConfigCredentials } from './basic-auth.js';

/** Configuration passwords are separate from the admin login. Use the current
 * unlocked configuration, or only configurations saved by this dashboard user. */
async function newznabPresets(
  req: Request,
  res: Response
): Promise<PresetObject[]> {
  const credentials = await resolveConfigCredentials(req, res, {
    allowEncrypted: false,
  });
  if (credentials) {
    return (
      (await UserRepository.getUser(credentials.uuid, credentials.password))
        ?.presets ?? []
    );
  }
  const owner = req.user?.username;
  if (!owner) return [];
  const profiles = await ConfigProfileRepository.list(owner);
  const presets: PresetObject[] = [];
  for (const profile of profiles) {
    if (profile.needsRelink) continue;
    const secret = await ConfigProfileRepository.openSecret(owner, profile.id);
    if (!secret) continue;
    const password = decryptString(secret.encryptedPassword);
    if (!password.success) continue;
    try {
      const config = await UserRepository.getUser(secret.uuid, password.data);
      if (config) presets.push(...config.presets);
    } catch {
      // One stale saved profile must not prevent use of other profiles.
    }
  }
  return presets;
}

export async function resolveDashboardNewznabUrl(
  input: string,
  req: Request,
  res: Response
): Promise<string | undefined> {
  if (!mayResolveNewznabUrl(input)) return;
  let presets: PresetObject[];
  try {
    presets = await newznabPresets(req, res);
  } catch {
    // Unavailable configuration credentials leave normal URL imports usable.
    return;
  }
  return resolveNewznabUrl(input, presets);
}
