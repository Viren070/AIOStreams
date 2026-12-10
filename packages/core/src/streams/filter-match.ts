/**
 * How a list-valued filter quantifies over the tags a single stream carries.
 * `any` is the historical behaviour for audio tags, audio channels and visual
 * tags.
 */
export type MatchMode = 'any' | 'all';

/** Stand-in for a stream that carries no value for a list-valued field. */
const UNKNOWN = 'Unknown';

function withUnknownFallback(values: readonly string[] | undefined) {
  return values?.length ? values : [UNKNOWN];
}

/**
 * Decide whether an Excluded filter removes a stream.
 *
 * - `any`: removed if the stream has at least one excluded value.
 * - `all`: removed only if every value the stream has is excluded.
 *
 * A stream without values is treated as having the single value `Unknown`.
 *
 * @returns the detail to record as the removal reason (the first matching
 * value for `any`, all of the stream's values for `all`), or `undefined` if the
 * stream is kept.
 */
export function getExcludedMatch(
  values: readonly string[] | undefined,
  excluded: readonly string[] | undefined,
  mode: MatchMode = 'any'
): string | undefined {
  if (!excluded?.length) return undefined;
  const effective = withUnknownFallback(values);
  if (mode === 'all') {
    return effective.every((value) => excluded.includes(value))
      ? effective.join(', ')
      : undefined;
  }
  return excluded.find((value) => effective.includes(value));
}

/** Boolean form of {@link getExcludedMatch}. */
export function matchesExcluded(
  values: readonly string[] | undefined,
  excluded: readonly string[] | undefined,
  mode: MatchMode = 'any'
): boolean {
  return getExcludedMatch(values, excluded, mode) !== undefined;
}

/**
 * Decide whether a stream satisfies a Required filter.
 *
 * - `any`: kept if the stream has at least one required value.
 * - `all`: kept only if the stream has every required value.
 *
 * A stream without values is treated as having the single value `Unknown`. An
 * empty or missing required list keeps everything.
 */
export function satisfiesRequired(
  values: readonly string[] | undefined,
  required: readonly string[] | undefined,
  mode: MatchMode = 'any'
): boolean {
  if (!required?.length) return true;
  const effective = withUnknownFallback(values);
  return mode === 'all'
    ? required.every((value) => effective.includes(value))
    : required.some((value) => effective.includes(value));
}
