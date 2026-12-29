let mirrors = new Map<string, string>();

export function setCommunityMirrors(next: Record<string, string>): void {
  mirrors = new Map(Object.entries(next));
}

/** The community copy of a raw file URL that staff reviewed, if there is one. */
export function communityMirror(url: string): string | undefined {
  return mirrors.get(url);
}

export function communityMirrorCount(): number {
  return mirrors.size;
}
