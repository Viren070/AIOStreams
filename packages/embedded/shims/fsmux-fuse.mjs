// Android has no FUSE for apps, so the library mount reports itself unavailable.
const reason = 'FUSE is not available in the embedded build';

export class FuseUnavailableError extends Error {}

export async function probeFuse() {
  return { ok: false, reason };
}

export async function mountSharedFilesystem() {
  throw new FuseUnavailableError(reason);
}
