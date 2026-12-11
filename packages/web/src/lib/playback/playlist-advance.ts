/** Bounded automatic playlist advancement. No completion or playlist writes. */
export const MAX_LOOKAHEAD = 8;
export const LOOKUP_TIMEOUT_MS = 20_000;
export const TOTAL_TIMEOUT_MS = 60_000;

type Item = { Id?: string | null };
type Reply<T> =
  | { kind: 'play'; value: T }
  | { kind: 'empty' }
  | { kind: 'choose' }
  | { kind: 'blocked' };
type Outcome<I, T> =
  | { kind: 'play'; item: I; value: T; skipped: number }
  | { kind: 'choose'; item: I; skipped: number }
  | { kind: 'exhausted' | 'blocked' | 'cancelled'; skipped: number };

const identity = (id?: string | null) => id?.replace(/-/g, '').toLowerCase();

/** Object refreshes are harmless, but an edit or a changed play order is not. */
export function samePlaylistOrder(
  before: readonly Item[],
  after: readonly Item[]
): boolean {
  return (
    before.length === after.length &&
    before.every((item, i) => identity(item.Id) === identity(after[i]?.Id))
  );
}

/** Take one traversal of the existing order, never the currently playing item. */
export function followingPlaylistItems<I extends Item>(
  ordered: readonly I[],
  at: number,
  present: boolean,
  repeat: boolean,
  currentId: string | null | undefined,
  eligible: (item: I) => boolean
): I[] {
  if (!Number.isInteger(at) || at < 0 || (present && at >= ordered.length))
    return [];
  const after = ordered.slice(present ? at + 1 : at);
  const before = repeat ? ordered.slice(0, at) : [];
  const seen = new Set<string | undefined>([
    identity(currentId),
    undefined,
    '',
  ]);
  return [...after, ...before].filter((item) => {
    const id = identity(item.Id);
    if (seen.has(id) || !eligible(item)) return false;
    seen.add(id);
    return true;
  });
}

class LookupTimeout extends Error {}

async function bounded<T>(
  run: (signal: AbortSignal) => Promise<T>,
  parent: AbortSignal,
  ms: number
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: () => void = () => {};
  try {
    const aborted = new Promise<never>((_, reject) => {
      cancel = () => {
        controller.abort();
        reject(new Error('Cancelled'));
      };
      parent.addEventListener('abort', cancel, { once: true });
      if (parent.aborted) cancel();
      else
        timer = setTimeout(() => {
          reject(new LookupTimeout());
          controller.abort();
        }, ms);
    });
    // Even an implementation that ignores abort cannot commit a stale result.
    const operation = Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new Error('Cancelled');
      return run(controller.signal);
    });
    return await Promise.race([aborted, operation]);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener('abort', cancel);
    controller.abort();
  }
}

/**
 * Skip only a successful, explicitly empty lookup. A transient exception gets
 * one retry for this title; auth/rate-limit/config/unknown failures stop.
 * At most MAX_LOOKAHEAD unique items and TOTAL_TIMEOUT_MS per automatic step.
 */
export async function findNextPlaylistSource<I extends Item, T>(
  candidates: readonly I[],
  resolve: (item: I, signal: AbortSignal) => Promise<Reply<T>>,
  signal: AbortSignal,
  options: {
    transient: (error: unknown) => boolean;
    currentId?: string | null;
    /** The live order, if the playlist can change while a lookup is pending. */
    latestCandidates?: () => readonly I[];
    lookupTimeoutMs?: number;
    totalTimeoutMs?: number;
  }
): Promise<Outcome<I, T>> {
  const deadline =
    performance.now() + (options.totalTimeoutMs ?? TOTAL_TIMEOUT_MS);
  const seen = new Set<string | undefined>([
    identity(options.currentId),
    undefined,
    '',
  ]);
  let skipped = 0,
    tried = 0;
  // A changed order invalidates the whole attempt, rather than playing an item
  // from the former order or starting another unbounded traversal.
  const interrupted = (): 'cancelled' | 'blocked' | undefined =>
    signal.aborted
      ? 'cancelled'
      : options.latestCandidates &&
          !samePlaylistOrder(candidates, options.latestCandidates())
        ? 'blocked'
        : undefined;
  for (const item of candidates) {
    const interruption = interrupted();
    if (interruption) return { kind: interruption, skipped };
    const id = identity(item.Id);
    if (seen.has(id)) continue;
    if (tried >= MAX_LOOKAHEAD) break;
    seen.add(id);
    tried++;
    let reply: Reply<T> | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const interruption = interrupted();
      if (interruption) return { kind: interruption, skipped };
      const remaining = deadline - performance.now();
      if (remaining <= 0) return { kind: 'blocked', skipped };
      try {
        reply = await bounded(
          (child) => resolve(item, child),
          signal,
          Math.min(remaining, options.lookupTimeoutMs ?? LOOKUP_TIMEOUT_MS)
        );
        break;
      } catch (error) {
        const interruption = interrupted();
        if (interruption) return { kind: interruption, skipped };
        if (
          attempt ||
          !(error instanceof LookupTimeout || options.transient(error))
        )
          return { kind: 'blocked', skipped };
      }
    }
    const afterLookup = interrupted();
    if (afterLookup) return { kind: afterLookup, skipped };
    if (reply?.kind === 'play')
      return { kind: 'play', item, value: reply.value, skipped };
    if (reply?.kind === 'choose') return { kind: 'choose', item, skipped };
    if (reply?.kind !== 'empty') return { kind: 'blocked', skipped };
    skipped++;
  }
  return { kind: interrupted() ?? 'exhausted', skipped };
}

/** Recognize only explicit empty/unsupported lists, not unknown API failures. */
export function emptyPlayableList(info: {
  MediaSources?:
    readonly { Type?: string | null; aiostreams?: { type?: string } }[] | null;
  ErrorCode?: string | null;
}): boolean {
  return (
    Array.isArray(info.MediaSources) &&
    (!info.ErrorCode || info.ErrorCode === 'NoCompatibleStream') &&
    info.MediaSources.every(
      (source) =>
        source.Type === 'Placeholder' && source.aiostreams?.type !== 'error'
    )
  );
}
