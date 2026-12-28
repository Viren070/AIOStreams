import { extensionForFormat } from './files.js';

/**
 * Heuristic: is a filename "probably obfuscated" (a random/hashy name a release
 * group used to hide the real title)? Faithful port of SABnzbd's (GPL)
 * `deobfuscate_filenames.py` `is_probably_obfuscated`. Used to decide whether to
 * replace an archive's single inner-file name with the release name (the inner
 * *path* (the open selector) is never changed; only the display name is).
 *
 * source: https://github.com/sabnzbd/sabnzbd/blob/master/sabnzbd/deobfuscate_filenames.py
 */
function isProbablyObfuscated(filename: string): boolean {
  const base = filename.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');

  // --- Certainly obfuscated ---
  if (/^[a-f0-9]{32}$/.test(base)) return true;
  if (/^[a-f0-9.]{40,}$/.test(base)) return true;
  if (/[a-f0-9]{30}/.test(base) && (base.match(/\[\w+\]/g)?.length ?? 0) >= 2)
    return true;
  if (/^abc\.xyz/.test(base)) return true;

  // --- Signals of a clear, non-obfuscated name ---
  const decimals = (base.match(/\p{Nd}/gu) ?? []).length;
  const upper = (base.match(/\p{Lu}/gu) ?? []).length;
  const lower = (base.match(/\p{Ll}/gu) ?? []).length;
  const spacesDots = (base.match(/[ ._]/g) ?? []).length;

  if (upper >= 2 && lower >= 2 && spacesDots >= 1) return false;
  if (spacesDots >= 3) return false;
  if (upper + lower >= 4 && decimals >= 4 && spacesDots >= 1) return false;
  if (
    base.length > 0 &&
    /\p{Lu}/u.test(base[0]) &&
    lower > 2 &&
    upper / lower <= 0.25
  )
    return false;

  return true;
}

/** Upper bound for any archive password; matches unrar's own MAXPASSWORD. */
const MAX_ARCHIVE_PASSWORD = 512;

/**
 * The filename component of an archive-inner path. `name` holds the filename
 * only (the full `path` is carried separately).
 */
export function baseName(p: string): string {
  const slash = p.lastIndexOf('/');
  return slash === -1 ? p : p.slice(slash + 1);
}

/** Strip a trailing media/archive extension from a release/job name. */
export function stripReleaseExt(name: string): string {
  return name.replace(
    /\.(mkv|mp4|avi|ts|m2ts|mov|wmv|flv|rar|7z|zip|nzb)$/i,
    ''
  );
}

/**
 * Strip a trailing `.nzb` from a job/display name. SABnzbd's `name` is the
 * clean job name (the `.nzb` filename is `nzb_name`), so a stored name should
 * never carry the extension; otherwise it shows on the dashboard and doubles
 * up to `.nzb.nzb` in the SABnzbd `nzb_name` field.
 */
export function stripNzbExt(name: string): string {
  return name.replace(/\.nzb$/i, '');
}

/**
 * Display name for an archive inner file. When an archive holds a SINGLE file
 * whose inner name is obfuscated (a random release-group name), show it as the
 * release name + the inner file's real extension instead. The inner `path` (the
 * open selector) is never changed. Obfuscated members often carry no extension
 * at all, in which case `format` (the detected container) supplies one.
 */
export function innerDisplayName(
  innerPath: string,
  innerCount: number,
  releaseName?: string,
  format?: string
): string {
  const base = baseName(innerPath);
  if (innerCount === 1 && releaseName && isProbablyObfuscated(base)) {
    const dot = base.lastIndexOf('.');
    const detected = extensionForFormat(format);
    const ext = dot > 0 ? base.slice(dot) : detected ? `.${detected}` : '';
    return `${releaseName}${ext}`;
  }
  return base;
}

/**
 * Best-effort release name from an NZB's own metadata, for when the SABnzbd
 * client supplied no name (Prowlarr's `addurl`/redirect path sends only the
 * URL — no `nzbname`, no upload filename). Prefer `<head><meta type="name">`,
 * but only when it looks like a real release name: some indexers stuff the raw
 * yEnc article subject (`[002/111] "<hash>.part001.rar" yEnc`) in there, which
 * is worse than the parsed first-file name. Falls back to the first file's
 * filename. Returns undefined when nothing usable is present.
 */
export function nzbReleaseName(
  meta: Record<string, string> | undefined,
  firstFile?: string
): string | undefined {
  const metaName = meta?.name?.trim();
  if (metaName && !looksLikeArticleSubject(metaName)) return metaName;
  return firstFile?.trim() || metaName || undefined;
}

/** A yEnc article subject masquerading as a name (`[n/m] "..." yEnc`). */
function looksLikeArticleSubject(s: string): boolean {
  return /yenc/i.test(s) || /\[\d+\/\d+\]/.test(s);
}

/**
 * Best-effort NZB password: the `<head><meta type="password">` value, else a
 * `{{password}}` (or `{password}`) token embedded in the release name (a common
 * indexer convention for protected archives). Values longer than
 * {@link MAX_ARCHIVE_PASSWORD} are dropped
 */
export function extractNzbPassword(
  meta: Record<string, string> | undefined,
  name?: string
): string | undefined {
  const fromMeta = meta?.password?.trim();
  const m = fromMeta
    ? undefined
    : (name?.match(/\{\{([^}]+)\}\}/) ?? name?.match(/\{([^}]+)\}/));
  const password = fromMeta || m?.[1]?.trim();
  if (!password || password.length > MAX_ARCHIVE_PASSWORD) return undefined;
  return password;
}
