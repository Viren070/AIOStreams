const POSTER_LINES = ['title', 'year', 'genre'] as const;
export type PosterLine = (typeof POSTER_LINES)[number];

const DEFAULT = 'title,year';

export function readPosterLines(raw = DEFAULT): PosterLine[] {
  return POSTER_LINES.filter((line) => raw.split(',').includes(line));
}

export function writePosterLines(value: PosterLine[]): string | undefined {
  const lines = POSTER_LINES.filter((line) => value.includes(line)).join(',');
  return lines === DEFAULT ? undefined : lines || 'none';
}

/** The existing secondary line, with at most two available, localised genres. */
export function posterCaption(
  lines: readonly PosterLine[],
  subtitle: string | undefined,
  itemType: string | undefined,
  genres: readonly string[] | null | undefined,
  genreName: (name: string) => string
): string {
  const names: string[] = [];
  if (
    lines.includes('genre') &&
    (itemType === 'Movie' || itemType === 'Series')
  ) {
    const seen = new Set<string>();
    for (const raw of genres ?? []) {
      const name = raw.trim();
      if (!name) continue;
      const label = genreName(name);
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(label);
      if (names.length === 2) break;
    }
  }
  return [lines.includes('year') && subtitle, names.join(', ')]
    .filter(Boolean)
    .join(' · ');
}
