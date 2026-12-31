import type { AnyRouter, ParsedLocation } from '@tanstack/react-router';

const ORIGIN = 'data-nav-origin';

const keyOf = (location: ParsedLocation) =>
  location.state.__TSR_key ?? location.href;

const indexOf = (location: ParsedLocation) => location.state.__TSR_index ?? 0;

const pageOf = (location: ParsedLocation) => location.pathname.split('/')[1];

const currentEntry = () =>
  document.querySelector('[data-nav-enter] [aria-current=page]');

let fromPage = false;

export const openedFromPage = () => fromPage;

/**
 * On a page with no entry of its own in the navigation, marks the entry the
 * links to it began from as `data-nav-origin`, which moving into the
 * navigation lands on.
 */
export function markOrigins(router: AnyRouter): () => void {
  const origins = new Map<string, Element>();
  const fromPages = new Set<string>();
  const leave = router.subscribe(
    'onBeforeNavigate',
    ({ fromLocation, toLocation }) => {
      if (!fromLocation) return;
      const from = indexOf(fromLocation);
      const to = indexOf(toLocation);
      const samePage = pageOf(fromLocation) === pageOf(toLocation);
      if (
        to > from
          ? !samePage && !!document.activeElement?.closest('[data-page]')
          : to === from && samePage && fromPages.has(keyOf(fromLocation))
      )
        fromPages.add(keyOf(toLocation));
      if (to < from) return;
      const origin = currentEntry() ?? origins.get(keyOf(fromLocation));
      if (origin) origins.set(keyOf(toLocation), origin);
    }
  );
  const arrive = router.subscribe('onRendered', ({ toLocation }) => {
    fromPage = fromPages.has(keyOf(toLocation));
    document.querySelector(`[${ORIGIN}]`)?.removeAttribute(ORIGIN);
    if (!currentEntry())
      origins.get(keyOf(toLocation))?.setAttribute(ORIGIN, '');
  });
  return () => {
    leave();
    arrive();
  };
}
