import { makeRoom } from './lru.js';

// Keyed by `${regex}|${flags}`; flags never contain a `|`. A plain Map, not
// Cache: synchronous, and the RegExp is shared, not cloned.
const MAX_COMPILED_REGEXES = 1_000;
const compiledRegexes = new Map<string, RegExp>();

// parses regex and flags, also checks for existence of a custom flag - n - for negate
export function parseRegex(pattern: string): {
  regex: string;
  flags: string;
} {
  const regexFormatMatch = /^\/(.+)\/([gimuyn]*)$/.exec(pattern);
  return regexFormatMatch
    ? { regex: regexFormatMatch[1], flags: regexFormatMatch[2] }
    : { regex: pattern, flags: '' };
}

function compilableParts(pattern: string): { regex: string; flags: string } {
  let { regex, flags } = parseRegex(pattern);
  // the n flag is not to be used when compiling the regex
  if (flags.includes('n')) {
    flags = flags.replace('n', '');
  }
  return { regex, flags };
}

/**
 * Synchronous {@link compileRegex}. A `g` or `y` pattern gets its own copy,
 * since matching moves its `lastIndex`.
 */
export function compileRegexSync(pattern: string): RegExp {
  const { regex, flags } = compilableParts(pattern);
  const key = `${regex}|${flags}`;
  let compiled = compiledRegexes.get(key);
  if (compiled) {
    compiledRegexes.delete(key);
    compiledRegexes.set(key, compiled);
  } else {
    compiled = new RegExp(regex, flags || undefined);
    makeRoom(compiledRegexes, MAX_COMPILED_REGEXES);
    compiledRegexes.set(key, compiled);
  }
  return compiled.global || compiled.sticky ? new RegExp(compiled) : compiled;
}

export async function compileRegex(
  pattern: string,
  bypassCache: boolean = false
): Promise<RegExp> {
  if (bypassCache) {
    const { regex, flags } = compilableParts(pattern);
    return new RegExp(regex, flags);
  }
  return compileRegexSync(pattern);
}

/** Tests from the start of `value`, even with a `g` or `y` pattern. */
export function regexTest(regex: RegExp, value: string): boolean {
  regex.lastIndex = 0;
  return regex.test(value);
}

// Build the raw pattern string used to match a list of keywords against stream
// attributes. Exposed separately so synchronous callers (e.g. the SEL parser,
// which cannot await) can produce the exact same regex shape as the async
// `formRegexFromKeywords` helper used by the keyword UI filters.
export function buildKeywordRegexPattern(keywords: string[]): string {
  return `/(?:^|(?<![^ \\[(_\\-.]))(${keywords
    .map((filter) => filter.replace(/[-[\]{}()*+?.,\\^$]/g, '\\$&'))
    .map((filter) => filter.replace(/\s/g, '[\\s.\\-_]?'))
    .join('|')})(?=[ \\[(\\)\\]_.-]|$)/i`;
}

export async function formRegexFromKeywords(
  keywords: string[]
): Promise<RegExp> {
  return compileRegexSync(buildKeywordRegexPattern(keywords));
}

// Synchronous variant of `formRegexFromKeywords`, for synchronous contexts
// such as SEL function implementations. Produces the identical regex.
export function formRegexFromKeywordsSync(keywords: string[]): RegExp {
  return compileRegexSync(buildKeywordRegexPattern(keywords));
}
