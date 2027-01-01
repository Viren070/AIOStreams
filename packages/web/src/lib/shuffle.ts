function rank(seed: number, key: string): number {
  const text = `${seed}:${key}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Hashed rather than drawn, so a shuffle keeps its order as entries come and go. */
export function shuffled<T>(
  list: readonly T[],
  seed: number,
  keyOf: (item: T) => string
): T[] {
  const ranks = new Map(list.map((item) => [item, rank(seed, keyOf(item))]));
  return [...list].sort((a, b) => ranks.get(a)! - ranks.get(b)!);
}
