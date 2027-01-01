function normalise(value: string) {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      // Keep fractional episodes distinct from integer episodes.
      .replace(/(\d)\.(\d+)(?=(?:v\d+)?(?![\p{L}\p{N}]))/gu, '$1decimal$2')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  );
}

// Match a whole leading title, optionally after release tags. An arbitrary
// suffix of a different show's name must not override strict title matching.
function titleForms(name: string) {
  const stripped = name.replace(
    /^(?:\s*\[[^\]]+\][ ._-]*|[\w-]+(?:Subs|Raws?)[ ._]+)+/i,
    ''
  );
  return stripped === name
    ? [normalise(name)]
    : [normalise(name), normalise(stripped)];
}

export function bareEpisodeAlias(
  aliases: (string | undefined)[],
  episode: number,
  filename?: string,
  folder?: string
): string | undefined {
  const path = filename?.split(/[\\/]/) ?? [];
  const leaf = path.pop();
  if (!leaf && !folder) return undefined;
  const parents = folder?.split(/[\\/]/).filter(Boolean) ?? [];
  // Debrid paths can include the selected filename. Only the nearest show
  // folder can qualify it, through neutral season directories.
  if (leaf && parents.at(-1) === leaf) parents.pop();
  const parent = [...parents, ...path].findLast(
    (part) => part && !/^(?:season[ ._-]*|s)\d+$/i.test(part)
  );
  const folders = parent ? titleForms(parent) : [];
  const names = leaf ? titleForms(leaf) : folders;
  const episodePattern = `(?:e\\s*)?0*${normalise(String(episode))}(?:v\\d+)?`;
  const number = new RegExp(`^${episodePattern}(?:\\s|$)`, 'u');
  // With a selected file, only its basename can supply the episode.
  const bareFile = !!leaf && names.some((name) => number.test(name));
  // A bare filename needs the complete entry title, not a sequel's prefix.
  const folderSuffix =
    bareFile &&
    new RegExp(
      `^(?: ${episodePattern})?(?: (?:480p|576p|720p|1080p|2160p|blu ?ray|bd(?:rip)?|web ?(?:dl|rip)|[xh]26[45]|hevc|av1|10 ?bit|aac|flac))*$`
    );
  let best: string | undefined;
  let longest = 0;
  for (const alias of aliases) {
    if (!alias) continue;
    const key = normalise(alias);
    if (key.length <= longest) continue;
    if (
      names.some(
        (name) =>
          name.startsWith(key + ' ') && number.test(name.slice(key.length + 1))
      ) ||
      (folderSuffix &&
        folders.some(
          (name) =>
            name.startsWith(key) && folderSuffix.test(name.slice(key.length))
        ))
    ) {
      best = alias;
      longest = key.length;
    }
  }
  return best;
}
