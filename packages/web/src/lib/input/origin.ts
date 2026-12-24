import type { AnyRouter, ParsedLocation } from '@tanstack/react-router';

const ORIGIN = 'data-nav-origin';

const keyOf = (location: ParsedLocation) =>
  location.state.__TSR_key ?? location.href;

const indexOf = (location: ParsedLocation) => location.state.__TSR_index ?? 0;

const currentEntry = () =>
  document.querySelector('[data-nav-enter] [aria-current=page]');

/**
 * On a page with no entry of its own in the navigation, marks the entry the
 * links to it began from as `data-nav-origin`, which moving into the
 * navigation lands on.
 */
export function markOrigins(router: AnyRouter): () => void {
  const origins = new Map<string, Element>();
  const leave = router.subscribe(
    'onBeforeNavigate',
    ({ fromLocation, toLocation }) => {
      if (!fromLocation || indexOf(toLocation) < indexOf(fromLocation)) return;
      const origin = currentEntry() ?? origins.get(keyOf(fromLocation));
      if (origin) origins.set(keyOf(toLocation), origin);
    }
  );
  const arrive = router.subscribe('onRendered', ({ toLocation }) => {
    document.querySelector(`[${ORIGIN}]`)?.removeAttribute(ORIGIN);
    if (!currentEntry())
      origins.get(keyOf(toLocation))?.setAttribute(ORIGIN, '');
  });
  return () => {
    leave();
    arrive();
  };
}
