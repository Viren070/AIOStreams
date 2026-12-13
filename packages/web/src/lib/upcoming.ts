import type { BaseItemDto } from '@/lib/jellyfin/types';

type Items = readonly BaseItemDto[] | null | undefined;

/** An unplayed movie can leave Upcoming without ever appearing in Resume. */
export function isReleasedMovie(item: BaseItemDto, now = Date.now()) {
  return (
    item.Type === 'Movie' &&
    item.LocationType !== 'Virtual' &&
    item.PlayAccess !== 'None' &&
    !item.IsPlaceHolder &&
    Date.parse(item.PremiereDate ?? '') <= now
  );
}

/** A different episode can hide an Upcoming card without making it playable. */
export function releasedUpcoming(
  id: string,
  resume: Items,
  nextUp: Items,
  details?: BaseItemDto
) {
  return (
    resume?.find((item) => item.Id === id) ??
    nextUp?.find((item) => item.Id === id) ??
    (details?.Id === id && isReleasedMovie(details) ? details : undefined)
  );
}

/**
 * The server sets the window. A newer Resume or Next Up takes precedence
 * even while Upcoming is cached, whichever rows the user combines.
 */
export function homeUpcoming(upcoming: Items, resume: Items, nextUp: Items) {
  const seen = new Set<string>();
  const remember = (item: BaseItemDto) => {
    if (item.Id) seen.add(item.Id);
    if (item.SeriesId) seen.add(item.SeriesId);
  };
  resume?.forEach(remember);
  nextUp?.forEach(remember);

  const premiere = (item: BaseItemDto) => {
    const at = Date.parse(item.PremiereDate ?? '');
    return Number.isFinite(at) ? at : Number.MAX_SAFE_INTEGER;
  };
  return [...(upcoming ?? [])]
    .sort((a, b) => premiere(a) - premiere(b))
    .filter((item) => {
      if (
        !item.Id ||
        seen.has(item.Id) ||
        (item.SeriesId && seen.has(item.SeriesId))
      )
        return false;
      remember(item);
      return true;
    });
}
