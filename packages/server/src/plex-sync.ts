import { clearPlexTree, createPlexTree } from './plex-virtual.js';
import { serialise } from './plex-serialise.js';
import { lockTag } from './routes/jellyfin/context.js';
import { randomUUID } from 'node:crypto';
import {
  access,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  APIError,
  ConfigStartupError,
  DistributedLock,
  ErrorCode,
  TaskManager,
  appConfig,
  createLogger,
  UserRepository,
  decryptString,
  encryptString,
  isConfigUuid,
  mintToken,
  ownerOf,
} from '@aiostreams/core';
import { z } from 'zod';
import { plexClient } from '../../../scripts/sync-plex-groups.mjs';
import { jellyfinClient } from '../../../scripts/export-plex-movie.mjs';
import { syncPlexLibrary } from '../../../scripts/sync-plex-library.mjs';

const logger = createLogger('plex-sync');
const TASK = 'plex-library-sync';

const Destination = z.object({
  directory: z.string().refine(isAbsolute),
  plexDirectory: z.string().min(1).optional(),
  section: z.coerce.string().regex(/^\d+$/),
});

const Plan = z
  .object({
    plexUrl: z.url().refine((value) => {
      const url = new URL(value);
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        url.pathname === '/' &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash
      );
    }),
    catalogIds: z.array(z.string().min(1)).min(1),
    groups: z.boolean().optional(),
    mode: z.enum(['download', 'virtual']).default('download'),
    movies: Destination.optional(),
    shows: Destination.optional(),
  })
  .refine((plan) => plan.movies || plan.shows, 'Configure a Plex library.');

const Plans = z.record(z.string().refine(isConfigUuid), Plan);
type Plan = z.infer<typeof Plan>;
type Link = {
  plexToken: string;
  sourceToken: string;
  machineIdentifier: string;
};

let plans: Record<string, Plan> = {};
let linksDirectory: string | undefined;

async function plexJson(plan: Plan, path: string, token?: string) {
  try {
    return await plexClient(plan.plexUrl, token)(path);
  } catch {
    throw new APIError(
      ErrorCode.BAD_REQUEST,
      400,
      'Could not access the configured Plex server.'
    );
  }
}

function linkPath(uuid: string) {
  if (!linksDirectory || !plans[uuid]) {
    throw new APIError(
      ErrorCode.FORBIDDEN,
      403,
      'No Plex sync plan is configured for this account.'
    );
  }
  return join(linksDirectory, uuid);
}

// The stored text identifies a link: every relink writes new ciphertext.
function decodeLink(stored: string): Link {
  const value = decryptString(stored);
  if (!value.success) throw new Error('Could not read the stored Plex link.');
  return JSON.parse(value.data) as Link;
}

export async function plexStatus(uuid: string) {
  const plan = plans[uuid];
  if (!plan) return { configured: false, linked: false };
  const linked = await access(linkPath(uuid)).then(
    () => true,
    () => false
  );
  const task = (await TaskManager.list()).find(
    (entry) => entry.id === `${TASK}-${uuid}`
  );
  return {
    configured: true,
    linked,
    plexUrl: plan.plexUrl,
    mode: plan.mode,
    running: task?.running === true || !!task?.claimedBy,
    lastRunAt: task?.lastRunAt,
    lastStatus: task?.lastStatus,
  };
}

// A run that began before a relink used the old link, and its tree is
// discarded, so wait for it to end and start a fresh one.
async function requestSync(uuid: string) {
  const id = `${TASK}-${uuid}`;
  for (let waited = 0; TaskManager.isRunning(id) && waited < 600_000;) {
    await sleep(2_000);
    waited += 2_000;
  }
  return TaskManager.requestRun(id);
}

export async function linkPlex(
  uuid: string,
  password: string,
  plexToken: string
) {
  const path = linkPath(uuid);
  const plan = plans[uuid];
  // A claimed server's library request authenticates the supplied token.
  const account = await fetch('https://plex.tv/api/v2/user', {
    headers: { Accept: 'application/json', 'X-Plex-Token': plexToken },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  await account.body?.cancel();
  if (!account.ok)
    throw new APIError(
      ErrorCode.BAD_REQUEST,
      400,
      'Plex rejected this account token.'
    );
  const identity = await plexJson(plan, '/identity');
  if (!identity?.claimed || typeof identity.machineIdentifier !== 'string') {
    throw new APIError(
      ErrorCode.BAD_REQUEST,
      400,
      'Link a claimed Plex Media Server.'
    );
  }
  const container = await plexJson(plan, '/library/sections', plexToken);
  const sections = container?.Directory ?? [];
  for (const [type, destination] of [
    ['movie', plan.movies],
    ['show', plan.shows],
  ] as const) {
    if (
      destination &&
      !sections.some(
        (section: { key: string; type: string }) =>
          String(section.key) === destination.section && section.type === type
      )
    ) {
      throw new APIError(
        ErrorCode.BAD_REQUEST,
        400,
        'The Plex token cannot access the configured library.'
      );
    }
  }

  const encryptedPassword = encryptString(password);
  if (!encryptedPassword.success)
    throw new APIError(ErrorCode.ENCRYPTION_ERROR);
  // The Jellyfin API only accepts a token whose lock tag matches the owner
  // profile's PIN, so a PIN-protected owner needs it in the stored token. A
  // later PIN change stops the token and the account has to be linked again.
  const userData = await UserRepository.getUser(uuid, password);
  if (!userData) throw new APIError(ErrorCode.USER_INVALID_DETAILS);
  const link = encryptString(
    JSON.stringify({
      plexToken,
      sourceToken: mintToken({
        u: uuid,
        p: encryptedPassword.data,
        d: 'plex-sync',
        l: lockTag(ownerOf(userData)) || undefined,
      }),
      machineIdentifier: identity.machineIdentifier,
    } satisfies Link)
  );
  if (!link.success) throw new APIError(ErrorCode.ENCRYPTION_ERROR);
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, link.data, { mode: 0o600, flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
  // The tree built under the previous link must not serve the new one, and a
  // build still running for it must not publish.
  clearPlexTree(uuid);
  if (plan.mode === 'virtual') void requestSync(uuid).catch(() => {});
  return plexStatus(uuid);
}

export async function unlinkPlex(uuid: string) {
  await rm(linkPath(uuid), { force: true });
  clearPlexTree(uuid);
  return plexStatus(uuid);
}

async function syncLink(uuid: string) {
  const plan = plans[uuid];
  // Created before the link is read, so its generation predates the link it
  // is built from and an unlink or relink after that keeps it from publishing.
  const virtual = plan.mode === 'virtual' ? createPlexTree(uuid) : undefined;
  const stored = await readFile(linkPath(uuid), 'utf8');
  const link = decodeLink(stored);
  const identity = await plexJson(plan, '/identity');
  if (identity?.machineIdentifier !== link.machineIdentifier) {
    throw new Error('The configured Plex server changed. Relink the account.');
  }
  const client = jellyfinClient(
    `${appConfig.bootstrap.internalUrl}/jellyfin`,
    link.sourceToken
  );
  const isCurrent = () =>
    readFile(linkPath(uuid), 'utf8').then(
      (value) => value === stored,
      () => false
    );
  return syncPlexLibrary(
    plan,
    client,
    link.plexToken,
    {
      log: () => {},
      error: (message: string) =>
        logger.warn({ uuid, message }, 'Plex sync item failed'),
    },
    virtual?.add,
    // Publication and the Plex-side writes need the link this run was
    // authorised by, including when another replica replaced or removed it.
    async (catalogFailed: boolean) => {
      if (!(await isCurrent())) return false;
      return virtual ? virtual.publish(catalogFailed) : true;
    },
    // Every replica builds its own virtual tree and runs its own Plex-side
    // refresh and group update, one replica at a time across the cluster.
    virtual
      ? (run: () => Promise<void>) =>
          serialise(
            DistributedLock.getInstance(),
            `plex-sync-${uuid}`,
            async () => {
              // Waiting for the lock can outlast the link, so check again
              // before the first Plex write.
              if (await isCurrent()) await run();
            },
            { ttl: 10 * 60_000, timeout: 10 * 60_000 }
          )
      : undefined
  );
}

export async function runPlexSync(uuid: string) {
  if (!(await plexStatus(uuid)).linked) {
    throw new APIError(ErrorCode.BAD_REQUEST, 400, 'Link Plex before syncing.');
  }
  // A virtual library lives in every replica's memory, so a manual run is
  // asked of the whole cluster. Download mode stays on a single owner.
  return TaskManager.requestRun(`${TASK}-${uuid}`);
}

export async function registerPlexSyncTasks() {
  const filename = appConfig.bootstrap.plexPlansFile;
  if (!filename) return;
  try {
    plans = Plans.parse(JSON.parse(await readFile(filename, 'utf8')));
  } catch (error) {
    throw new ConfigStartupError(
      `Could not load AIOSTREAMS_PLEX_PLANS_FILE (${filename}): ${
        error instanceof z.ZodError
          ? z.prettifyError(error)
          : error instanceof Error
            ? error.message
            : String(error)
      }`
    );
  }
  linksDirectory = `${filename}.links`;
  await mkdir(linksDirectory, { recursive: true, mode: 0o700 });
  for (const uuid of Object.keys(plans)) {
    TaskManager.register({
      id: `${TASK}-${uuid}`,
      label: 'Plex library sync',
      description: 'Exports AIOStreams media to the configured Plex server.',
      category: 'users',
      kind: 'scheduled',
      intervalMs: 60 * 60 * 1000,
      enabled: true,
      destructive: false,
      // The virtual tree lives in each replica's memory, so each must build it.
      // Download-mode exports write shared files and must not overlap.
      multiReplica: plans[uuid].mode === 'virtual' ? 'all' : 'single',
      run: async () => {
        if (!(await plexStatus(uuid)).linked)
          return { ok: true, message: 'Plex is unlinked.' };
        const failures = await syncLink(uuid);
        return {
          ok: failures === 0,
          message: `Plex sync finished with ${failures} failure(s).`,
        };
      },
    });
  }
}

export function startPlexVirtualLibraries() {
  for (const [uuid, plan] of Object.entries(plans)) {
    if (plan.mode === 'virtual')
      void TaskManager.runNow(`${TASK}-${uuid}`).catch(() => {});
  }
}

export async function canMountPlexLibrary(uuid: string) {
  return (
    plans[uuid]?.mode === 'virtual' &&
    (await access(linkPath(uuid)).then(
      () => true,
      () => false
    ))
  );
}
