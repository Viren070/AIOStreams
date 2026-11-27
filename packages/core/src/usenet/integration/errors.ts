import { DebridError } from '../../debrid/base.js';
import { EngineError, engineNotRunning } from '../../engine/index.js';
import type { EngineRelease } from '../engine/index.js';

const ARCHIVE_REASONS: Record<string, string> = {
  archive_compressed: 'Archive is compressed: not streamable',
  archive_encrypted: 'Archive is encrypted: not streamable',
  archive_bad_password: 'Archive password is incorrect',
  archive_solid: 'Archive is solid: not streamable',
  archive_nested: 'Nested archive (disabled)',
  archive_unsupported: 'Archive type not supported',
  archive_no_video: 'No streamable media found in archive',
  archive_disabled: 'Archived results are disabled',
  archive_incomplete: 'Archive volumes missing or unreadable: not streamable',
};

/**
 * Classify why an imported NZB yielded no streamable files. Missing articles
 * (incomplete or removed on every provider) get a dedicated code + message so
 * the dashboard can distinguish "gone from usenet" from "present but not
 * streamable" (encrypted/compressed/solid archives, or simply no media).
 */
export function classifyNoStreamable(release: EngineRelease): {
  reason: string;
  code: string;
} {
  const total = release.files.length;
  const missing = release.files.filter(
    (f) => f.error === 'article_not_found'
  ).length;
  if (missing > 0) {
    return {
      reason:
        missing >= total
          ? 'Missing on all providers: incomplete or removed'
          : `Missing on providers: ${missing}/${total} files unavailable (incomplete or removed)`,
      code: 'missing_on_providers',
    };
  }
  // The archive parsed but its only candidates have fragment-map gaps
  // (truncated post / unreadable volumes): say that, not "no files".
  const hasInnerReason = (reason: string): boolean =>
    release.files.some((f) => f.inner.some((i) => i.reason === reason));
  if (hasInnerReason('archive_incomplete')) {
    return {
      reason: 'Archive incomplete: volumes missing from the post',
      code: 'incomplete_archive',
    };
  }
  // Encrypted RAR5/7z: a supplied password that didn't match ranks above a
  // missing password (more actionable for the user).
  if (hasInnerReason('archive_bad_password')) {
    return {
      reason: 'Archive password is incorrect',
      code: 'bad_password',
    };
  }
  if (hasInnerReason('archive_encrypted')) {
    return {
      reason: 'Archive is encrypted: password required',
      code: 'archive_encrypted',
    };
  }
  // Archive parsed cleanly but its contents can't be byte-range streamed.
  for (const reason of ['archive_compressed', 'archive_solid']) {
    if (hasInnerReason(reason))
      return { reason: ARCHIVE_REASONS[reason], code: reason };
  }
  if (
    release.files.some((f) =>
      f.inner.some((i) => i.streamable && !isMedia(i.category))
    ) &&
    !release.files.some((f) => f.inner.some((i) => isMedia(i.category)))
  ) {
    return { reason: ARCHIVE_REASONS.archive_no_video, code: 'archive_no_video' };
  }
  // Archives exist but none was opened, so there is no inner listing to
  // classify: their volumes never grouped into a set.
  const archives = release.files.filter((f) => f.category === 'archive');
  if (archives.length > 0 && !release.files.some((f) => f.inner.length > 0)) {
    return {
      reason: 'Archive volumes could not be ordered into a set',
      code: 'archive_ungrouped',
    };
  }
  return { reason: 'No streamable files in NZB', code: 'no_streamable_files' };
}

function isMedia(category: string): boolean {
  return category === 'video' || category === 'audio';
}

/**
 * When nearly every article the import asked for was gone on every provider,
 * the chosen video would die mid-playback; surface it as a definitive
 * `missing_on_providers` failure rather than letting playback start and stall.
 */
export function classifyAvailability(
  release: EngineRelease
): { reason: string; code: string } | undefined {
  if (!release.dead) return undefined;
  const [sampled, missing] = release.dead;
  return {
    reason: `Missing on providers: ${missing}/${sampled} sampled segments unavailable (incomplete or removed)`,
    code: 'missing_on_providers',
  };
}

/** Map an engine error onto a user-friendly reason + machine code. */
export function friendlyUsenetError(err: unknown): {
  reason: string;
  code: string;
} {
  if (err instanceof DebridError) {
    return { reason: err.message, code: err.code ?? 'inspect_failed' };
  }
  return {
    reason: err instanceof Error ? err.message : 'Inspection failed',
    code: 'inspect_failed',
  };
}

/** The engine program can't run, or has no providers to ask. */
export function noEngine(): DebridError {
  return new DebridError(engineNotRunning('usenet'), {
    statusCode: 503,
    statusText: 'Service Unavailable',
    code: 'SERVICE_UNAVAILABLE',
    headers: {},
    body: null,
    type: 'api_error',
  });
}

/** Map an engine/transport error onto a {@link DebridError}. */
export function toDebridError(err: unknown): DebridError {
  if (err instanceof DebridError) return err;
  const status = err instanceof EngineError ? err.status : 502;
  return new DebridError(
    err instanceof Error ? err.message : 'usenet inspection failed',
    {
      statusCode: status === 504 ? 504 : 502,
      statusText: status === 504 ? 'Gateway Timeout' : 'Bad Gateway',
      code: status === 504 ? 'TIMEOUT' : 'BAD_GATEWAY',
      headers: {},
      body: null,
      type: 'upstream_error',
      cause: err,
    }
  );
}
