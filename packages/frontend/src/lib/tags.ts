/** The template schema's limits on `metadata.tags`. */
export const MAX_TAGS = 5;
const MAX_TAG_LENGTH = 20;

/** Comma-separated user input to a bounded, deduplicated, lowercase tag list. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.split(',')) {
    const tag = raw.trim().toLowerCase().slice(0, MAX_TAG_LENGTH);
    if (tag) seen.add(tag);
    if (seen.size >= MAX_TAGS) break;
  }
  return [...seen];
}
