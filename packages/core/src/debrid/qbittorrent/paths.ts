import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { appConfig } from '../../utils/index.js';
import type { TorrentFile, TorrentInfo } from '../../qbittorrent/api.js';

/** qBittorrent's name for a file it's still writing, when that option is on. */
const INCOMPLETE_SUFFIX = '.!qB';

function windowsStyle(p: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('\\\\');
}

/** `from=to` pairs, `;`-separated, longest `from` first. */
function mappings(text: string | undefined): [string, string][] {
  return (text ?? '')
    .split(';')
    .map((pair) => {
      const at = pair.indexOf('=');
      return at > 0
        ? ([pair.slice(0, at).trim(), pair.slice(at + 1).trim()] as [
            string,
            string,
          ])
        : undefined;
    })
    .filter((p): p is [string, string] => !!p && !!p[0] && !!p[1])
    .sort((a, b) => b[0].length - a[0].length);
}

export function mapPath(qbPath: string, pathMappings?: string): string {
  const unify = (p: string) =>
    windowsStyle(p) ? p.replace(/\\/g, '/').toLowerCase() : p;
  const subject = qbPath.replace(/\\/g, '/');
  for (const [from, to] of mappings(pathMappings)) {
    const base = from.replace(/\\/g, '/').replace(/\/+$/, '');
    const head = subject.slice(0, base.length);
    const next = subject.charAt(base.length);
    if (unify(head) === unify(base) && (next === '' || next === '/')) {
      return path.join(to, subject.slice(base.length));
    }
  }
  return path.normalize(qbPath);
}

let rootsFor: string | undefined;
let rootsReal: Promise<string[]> | undefined;

/** The folders the operator lets qBittorrent streams read, as real paths. */
export function allowedRoots(): Promise<string[]> {
  const roots = appConfig.services.qbittorrent.allowedRoots;
  const key = roots.join('\n');
  if (key !== rootsFor || !rootsReal) {
    rootsFor = key;
    rootsReal = Promise.all(
      roots.map((r) => realpath(r).catch(() => undefined))
    ).then((all) => all.filter((r): r is string => !!r));
  }
  return rootsReal;
}

function inside(child: string, root: string): boolean {
  const rel = path.relative(root, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * The path when it lies inside a root, symlinks resolved; one that doesn't
 * exist yet goes by the nearest folder above it that does.
 */
export async function confine(
  candidate: string,
  roots: string[]
): Promise<string | undefined> {
  const absolute = path.resolve(candidate);
  let existing = absolute;
  const rest: string[] = [];
  for (;;) {
    try {
      const real = await realpath(existing);
      const full = path.join(real, ...rest.reverse());
      return roots.some((root) => inside(full, root)) ? full : undefined;
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) return undefined;
      rest.push(path.basename(existing));
      existing = parent;
    }
  }
}

/** Where a torrent's file may be on this instance, inside the roots only. */
export async function filePaths(
  torrent: Pick<TorrentInfo, 'save_path' | 'download_path'>,
  file: Pick<TorrentFile, 'name' | 'progress'>,
  pathMappings: string | undefined,
  roots: string[]
): Promise<string[]> {
  const folders = [torrent.download_path, torrent.save_path].filter(Boolean);
  const names =
    file.progress < 1
      ? [file.name, file.name + INCOMPLETE_SUFFIX]
      : [file.name];
  const found: string[] = [];
  for (const folder of folders) {
    for (const name of names) {
      const sep = windowsStyle(folder) ? '\\' : '/';
      const qbPath = folder.replace(/[\\/]+$/, '') + sep + name;
      const local = await confine(mapPath(qbPath, pathMappings), roots);
      if (local && !found.includes(local)) found.push(local);
    }
  }
  return found;
}
