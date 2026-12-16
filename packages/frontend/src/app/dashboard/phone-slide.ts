import type { AnyRouter, ParsedLocation } from '@tanstack/react-router';
import { PHONE_LAYOUT, WIDE_LAYOUT } from '@/components/shell/breakpoints';
import { slide } from '@/lib/slide';
import {
  DASHBOARD_PAGES,
  dashboardPageAt,
  type DashboardPageInfo,
} from './nav';
import { PAGE_LIST } from './shell';

/** On a phone, left to right: the page list, Overview, then a page. */
function placeOf(pathname: string): number | null {
  const path = pathname.replace(/\/+$/, '');
  if (path !== '/dashboard' && !path.startsWith('/dashboard/')) return null;
  if (path === PAGE_LIST) return 0;
  return dashboardPageAt(path) === 'overview' ? 1 : 2;
}

function slideOf(
  from: ParsedLocation,
  to: ParsedLocation
): { back: boolean; scoped?: boolean } | null {
  const a = placeOf(from.pathname);
  const b = placeOf(to.pathname);
  if (a === null || b === null) return null;
  if (a !== b) return matchMedia(PHONE_LAYOUT).matches ? { back: b < a } : null;
  if (from.pathname !== to.pathname || matchMedia(WIDE_LAYOUT).matches)
    return null;
  // Into or out of a view within the page, under its header.
  const page: DashboardPageInfo = DASHBOARD_PAGES[dashboardPageAt(to.pathname)];
  if (!page.drill) return null;
  const opened = (search: unknown) =>
    (search as Record<string, unknown>)[page.drill!] != null;
  const was = opened(from.search);
  return was === opened(to.search) ? null : { back: was, scoped: true };
}

/**
 * Without the sidebar, a move between the dashboard's page list, Overview and
 * a page slides, as does opening a view within a page.
 */
export function slideDashboardPages(router: AnyRouter) {
  let browserAnimated = false;
  // Runs before the router's own listener, which loads the page it goes to.
  window.addEventListener(
    'popstate',
    (event) => {
      browserAnimated = !!(event as { hasUAVisualTransition?: boolean })
        .hasUAVisualTransition;
    },
    { capture: true }
  );
  const start = router.startViewTransition;
  router.startViewTransition = (update) => {
    const animated = browserAnimated;
    browserAnimated = false;
    const previous = router.state.resolvedLocation;
    const move =
      !animated && previous ? slideOf(previous, router.latestLocation) : null;
    return move ? slide(update, move) : start(update);
  };
}
