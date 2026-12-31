import { randomBytes } from 'crypto';
import { config as appConfig } from '../config/index.js';
import { Cache } from '../utils/cache.js';
import { getSimpleTextHash } from '../utils/crypto.js';
import { userScopeKey } from '../utils/user-scope.js';
import type { UserData } from '../db/schemas.js';
import type { MediaSourceRecord, MemoPointer, PlaybackMemo } from './types.js';
import { firstWriteOf } from './write-once.js';

/*
 * Long because a client holds credential-less stream URLs for the length of
 * playback, so they must stay resolvable; reuse of the sources themselves is
 * bounded separately by `isMemoFresh`.
 */
export const PLAYBACK_MEMO_TTL = 4 * 60 * 60;

/* ~20 KB per memo, so the cap is low; an eviction costs a re-resolve. */
const MEMO_CAP = 10_000;
/* The play session and its clients, notices and list markers, beside one pointer per version. */
const POINTER_SPARE = 6;

const memos = Cache.getInstance<string, PlaybackMemo>(
  'jellyfin-playback',
  MEMO_CAP
);
/* A stream URL names only its source, so a pointer must outlive its memo. */
const pointers = Cache.getInstance<string, MemoPointer>(
  'jellyfin-playback-ptr',
  () => MEMO_CAP * (appConfig.jellyfin.maxVersions + POINTER_SPARE)
);
/*
 * A run's versions past the version limit, kept only while a list is chosen
 * from and without pointers; naming one moves it into the memo.
 */
const more = Cache.getInstance<string, MediaSourceRecord[]>(
  'jellyfin-playback-more',
  MEMO_CAP
);
/* At least long enough to choose from a list on screen. */
const CHOOSING_SECONDS = 180;
const moreTtl = () =>
  Math.max(appConfig.jellyfin.streamCacheTtl, CHOOSING_SECONDS);

/**
 * Identity of the configuration a memo was resolved under, so saving a
 * configuration or switching variant misses rather than reusing its streams.
 */
export function memoScope(userData: UserData, updatedAt: string): string {
  return getSimpleTextHash(`${userScopeKey(userData)}|${updatedAt}`);
}

function itemKey(uuid: string, scope: string, itemId: string) {
  return `${uuid}|${scope}|${itemId}`;
}

/** Whether a memo's sources may be reused rather than resolved again. */
export function isMemoFresh(memo: PlaybackMemo): boolean {
  const ttl = appConfig.jellyfin.streamCacheTtl;
  if (ttl <= 0) return false;
  return Date.now() - memo.createdAt < ttl * 1000;
}

export function newPlaySessionId(): string {
  return randomBytes(16).toString('hex');
}

function pointerTo(memo: PlaybackMemo, profile?: string): MemoPointer {
  return {
    uuid: memo.uuid,
    encryptedPassword: memo.encryptedPassword,
    itemId: memo.itemId,
    profile: profile,
  };
}

/* Hashed: a token carries the configuration's credentials. */
function clientKey(token: string, itemId: string) {
  return `client:${getSimpleTextHash(token)}:${itemId}`;
}

export async function writePlaybackMemo(
  memo: PlaybackMemo,
  scope: string,
  profile?: string
): Promise<void> {
  const pointer = pointerTo(memo, profile);
  await Promise.all([
    memos.set(
      itemKey(memo.uuid, scope, memo.itemId),
      memo,
      PLAYBACK_MEMO_TTL,
      true
    ),
    pointers.set(
      `psid:${memo.psid}`,
      { ...pointer, scope },
      PLAYBACK_MEMO_TTL,
      true
    ),
    ...memo.sources.map((s) =>
      pointers.set(`msid:${s.msid}`, pointer, PLAYBACK_MEMO_TTL, true)
    ),
  ]).catch(() => undefined);
}

export async function writeMoreSources(
  psid: string,
  sources: MediaSourceRecord[]
): Promise<void> {
  await more.set(psid, sources, moreTtl(), true).catch(() => undefined);
}

/** Every version of the memo's run, or null when those past the limit aren't kept. */
export async function allSourcesOf(
  memo: PlaybackMemo
): Promise<MediaSourceRecord[] | null> {
  if (!memo.more) return memo.sources;
  const rest = await more.get(memo.psid).catch(() => undefined);
  if (!rest) return null;
  const seen = new Set(memo.sources.map((s) => s.msid));
  // Notices last.
  const at = (s: MediaSourceRecord) =>
    (s.notice ? 1e9 : 0) + (s.extension.index ?? 1e8);
  return [...memo.sources, ...rest.filter((s) => !seen.has(s.msid))].sort(
    (a, b) => at(a) - at(b)
  );
}

/**
 * Points an id at an item without claiming its streams were resolved; an empty
 * memo in the item's own slot would block the real resolution.
 */
export async function writeMemoPointer(
  id: string,
  pointer: MemoPointer
): Promise<void> {
  const key = `ptr:${id}:${pointer.encryptedPassword}:${pointer.profile ?? ''}`;
  if (!firstWriteOf(key)) return;
  await pointers
    .set(`msid:${id}`, pointer, PLAYBACK_MEMO_TTL, true)
    .catch(() => undefined);
}

export function resolveByItem(
  uuid: string,
  scope: string,
  itemId: string
): Promise<PlaybackMemo | undefined> {
  return memos
    .get(itemKey(uuid, scope, itemId), PLAYBACK_MEMO_TTL)
    .catch(() => undefined);
}

export function resolveByPlaySession(
  psid: string
): Promise<MemoPointer | undefined> {
  return pointers.get(`psid:${psid}`, PLAYBACK_MEMO_TTL).catch(() => undefined);
}

/**
 * A play session for a device whose profile chose the version offered first,
 * as the memo's own session is shared with devices offered another.
 */
export async function writeDeviceSession(
  memo: PlaybackMemo,
  msid: string,
  scope: string,
  profile?: string
): Promise<string> {
  const psid = getSimpleTextHash(`${memo.psid}|${msid}`).slice(0, 32);
  await pointers
    .set(
      `psid:${psid}`,
      { ...pointerTo(memo, profile), scope, msid },
      PLAYBACK_MEMO_TTL,
      true
    )
    .catch(() => undefined);
  return psid;
}

/**
 * The play session a signed-in client was given for an item, for a player that
 * fetches the stream with neither it nor the app's headers.
 */
export async function writeClientSession(
  token: string,
  memo: PlaybackMemo,
  scope: string,
  profile?: string,
  msid?: string
): Promise<void> {
  await pointers
    .set(
      clientKey(token, memo.itemId),
      { ...pointerTo(memo, profile), scope, msid },
      PLAYBACK_MEMO_TTL,
      true
    )
    .catch(() => undefined);
}

export function resolveByClient(
  token: string,
  itemId: string
): Promise<MemoPointer | undefined> {
  return pointers
    .get(clientKey(token, itemId), PLAYBACK_MEMO_TTL)
    .catch(() => undefined);
}

export function resolveByMediaSource(
  msid: string
): Promise<MemoPointer | undefined> {
  return pointers.get(`msid:${msid}`, PLAYBACK_MEMO_TTL).catch(() => undefined);
}
