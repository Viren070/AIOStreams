// Recovery needs word boundaries and literal digits, so it cannot use the
// full fuzzy-matching key. Ignore Latin accents only in title comparisons.
export function foldTitleAccents(value: string): string {
  if (!/[^\x00-\x7f]/.test(value)) return value;
  return value
    .normalize('NFD')
    .replace(/(\p{Script=Latin})[\u0300-\u036f]+/gu, '$1')
    .normalize('NFC');
}

export const aliasKey = (value = '') =>
  foldTitleAccents(value)
    .trim()
    .toLowerCase()
    .replace(/[ ._:-]+/g, ' ');

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Share the folded stem across aliases, keeping the original group and tail strict. */
export function releaseTitleMatcher(
  stem: string,
  prefix: string,
  suffix: string
) {
  const folded = foldTitleAccents(stem);
  return (title: string) => {
    const alias = foldTitleAccents(title).trim();
    if (alias.length < 4) return;
    const pattern = alias
      .split(/[ ._:-]+/)
      .map(escapeRegex)
      .join('[ ._:-]+');
    // Both prefix patterns capture bracketed and bare groups. Only the
    // anime suffix captures an episode number.
    const match = new RegExp(`^(${prefix})${pattern}(${suffix})$`, 'i').exec(
      folded
    );
    if (!match) return;
    const [, start, bracketed, bare, tail, episode] = match;
    if (!stem.startsWith(start) || !stem.endsWith(tail)) return;
    return { group: bracketed || bare, episode };
  };
}
